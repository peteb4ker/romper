import type { SequenceId, SequenceOrder } from "@romper/shared/sequenceTypes";
import type { VoiceSliceSettings } from "@romper/shared/sliceTypes";

import type { PlayOptions, StopHandle } from "./kitTypes";

import { type Sequence, sequenceAt } from "./hooks/shared/sequences";
import {
  resolveTriggeredSlice,
  sliceRegion,
  type SliceView,
} from "./hooks/shared/sliceConstants";
import {
  NUM_VOICES,
  type SampleMode,
} from "./hooks/shared/stepPatternConstants";
import {
  slotForVelocity,
  swingDelay,
  velocityGain,
} from "./hooks/shared/stepStrength";
import { silenceAllVoices } from "./voiceChoke";

/**
 * How long before a step is heard the worker posts it. A main-thread stall
 * shorter than this can't move or drop a sound (#900).
 */
export const LOOKAHEAD_MS = 300;

/** From pressing Play to the first step: time to schedule it on the grid */
export const START_LEAD_MS = 50;

/**
 * How many bars a kit plays on while the next one's samples load. After
 * that the next kit starts with the samples it has.
 */
const MAX_BARS_HELD = 4;

/** What the engine plays: the sequence and the voices' settings as they are */
export interface EngineState {
  /** Whether a slot of this kit has loaded its sample, or can't */
  isSlotLoaded?: (kitName: string, voice: number, slot: number) => boolean;
  kitName?: string;
  onPlaySample: (
    voice: number,
    slot: number,
    volume?: number,
    options?: PlayOptions,
  ) => StopHandle | void;
  /** A slice step is being heard now */
  onSliceTriggered?: (voice: number, view: SliceView) => void;
  /** One bar per letter. A change waits for the next bar line. */
  order: SequenceOrder;
  sampleModes: Record<number, SampleMode>;
  samples: Record<number, string[]>;
  sequences: Record<SequenceId, Sequence>;
  slicerDivision: number;
  sliceSettings?: Record<number, VoiceSliceSettings>;
  /** One sixteenth, in ms */
  stepDuration: number;
  stereoSecondaries?: Set<number>;
  swing: number;
  /** Slots to play whatever the sample mode says, by voice */
  triedSlots?: Record<number, number | undefined>;
  voiceMutes: Record<number, boolean>;
  voiceVolumes: Record<number, number>;
}

/** Where a step falls in the play order */
export interface PlayingBar {
  kitName?: string;
  /** Which letter of the order; null in the last bar of an order that's
   * just been replaced */
  position: null | number;
  sequence: SequenceId;
}

export interface SequencerEngine {
  /**
   * Another kit is about to come on screen: play this one through `playSample`
   * until the next bar line. Does nothing if an earlier kit is still playing.
   */
  hold: (playSample: () => EngineState["onPlaySample"]) => void;
  /** Play from step 1, first heard at `at` (performance.now() ms) */
  start: (at: number) => void;
  /**
   * A step from the worker's clock, due at `at`. Returns a new step length
   * when another kit starts here with its own tempo.
   */
  step: (step: number, cycle: number, at: number) => number | undefined;
  /** Silence everything and forget the steps scheduled ahead */
  stop: () => void;
  /**
   * Take the latest state; steps scheduled ahead follow a change. Another
   * kit's state waits for a bar line, if the sequencer is playing.
   */
  update: (state: EngineState) => void;
}

/** What a voice plays on one step. Kept, so rescheduling doesn't re-roll. */
interface Hit {
  sequence: SequenceId;
  slot: number | undefined;
  sound?: StopHandle;
  velocity: number;
  view?: SliceView;
}

/** A step scheduled but not heard yet */
interface PendingStep {
  at: number;
  cycle: number;
  hits: (Hit | undefined)[];
  kitName?: string;
  step: number;
  timer?: ReturnType<typeof setTimeout>;
}

/** An order, and the cycle (bar) it starts at */
interface Plan {
  from: number;
  order: SequenceOrder;
}

/**
 * Plays the sequence outside React (#900): each step's sounds are scheduled
 * when the worker posts it, `LOOKAHEAD_MS` early, and React only hears about
 * the step once it sounds. See docs/developer/sequencer-beats.md.
 */
export function createSequencerEngine(
  initial: EngineState,
  /** A step is being heard now */
  onHeard: (step: number, bar: PlayingBar) => void,
): SequencerEngine {
  let state = initial;
  let running = false;
  let pending: PendingStep[] = [];
  let last: { cycle: number; step: number } | null = null;
  const rotation = new Map<number, number>();
  /** The order playing, and the one before it until its bar ends */
  let plan: Plan = { from: 0, order: initial.order };
  let previousPlan: null | Plan = null;
  /** The cycle last heard; -1 before the first step */
  let heardCycle = -1;
  /** The kit on screen, while the one before it plays to a bar line */
  let incoming: EngineState | null = null;
  let barsHeld = 0;

  const barAt = (cycle: number): PlayingBar => {
    if (cycle < plan.from && previousPlan) {
      const { from, order } = previousPlan;
      return { position: null, sequence: sequenceAt(order, cycle - from) };
    }
    const bar = Math.max(0, cycle - plan.from);
    return {
      position: bar % plan.order.length,
      sequence: sequenceAt(plan.order, bar),
    };
  };

  /** Follow the order on screen from the next bar line */
  const followOrder = (order: SequenceOrder): void => {
    if (order === plan.order) return;
    const from = running ? heardCycle + 1 : 0;
    // Changed twice in a bar: the first change was never heard
    if (plan.from < from) previousPlan = plan;
    plan = { from, order };
  };

  /** The slot a voice plays. The slot, not the file name: a voice can hold
   * two files with the same name (RE-45). */
  const chooseSlot = (voice: number, velocity: number): number | undefined => {
    const samples = state.samples[voice] ?? [];
    if (samples.length === 0) return undefined;
    const tried = state.triedSlots?.[voice];
    if (tried !== undefined && samples[tried]) return tried;
    let slot = 0;
    switch (state.sampleModes[voice]) {
      case "random":
        slot = Math.floor(Math.random() * samples.length); // NOSONAR - not cryptographic, used for musical randomization
        break;
      case "round-robin":
        slot = (rotation.get(voice) ?? 0) % samples.length;
        rotation.set(voice, (slot + 1) % samples.length);
        break;
      case "velocity":
        slot = slotForVelocity(velocity, samples.length);
        break;
      default:
    }
    return samples[slot] ? slot : undefined;
  };

  const velocityAt = (voiceIdx: number, step: number, cycle: number) =>
    dueVelocity(
      state,
      state.sequences[barAt(cycle).sequence].stepPattern,
      voiceIdx,
      step,
    );

  const makeHit = (
    voiceIdx: number,
    { cycle, step }: Pick<PendingStep, "cycle" | "step">,
    velocity: number,
    previous?: Hit,
  ): Hit => {
    const voice = voiceIdx + 1;
    // A velocity layer follows the step's strength; other choices stand
    const keep =
      previous &&
      state.sampleModes[voice] !== "velocity" &&
      !isOtherSlot(voiceIdx, previous);
    const { sequence } = barAt(cycle);
    let view = previous?.sequence === sequence ? previous.view : undefined;
    const slice = state.sliceSettings?.[voice];
    if (!slice?.enabled) {
      view = undefined;
    } else if (!view) {
      const { sliceSteps } = state.sequences[sequence];
      view = resolveTriggeredSlice(
        sliceSteps[voiceIdx]?.[step] ?? null,
        step,
        state.slicerDivision,
        slice,
      );
    }
    return {
      sequence,
      slot: keep ? previous.slot : chooseSlot(voice, velocity),
      velocity,
      view,
    };
  };

  const playHit = (voiceIdx: number, hit: Hit, at: number): void => {
    if (hit.slot === undefined) return;
    const voice = voiceIdx + 1;
    const options: PlayOptions = { startAt: at };
    const gain = velocityGain(hit.velocity);
    if (gain !== 1) options.gain = gain;
    if (hit.view) options.region = sliceRegion(hit.view, state.slicerDivision);
    hit.sound =
      state.onPlaySample(
        voice,
        hit.slot,
        state.voiceVolumes[voice] ?? 100,
        options,
      ) ?? undefined;
  };

  const heard = (entry: PendingStep): void => {
    pending = pending.filter((p) => p !== entry);
    heardCycle = entry.cycle;
    onHeard(entry.step, { ...barAt(entry.cycle), kitName: entry.kitName });
    entry.hits.forEach((hit, voiceIdx) => {
      if (hit?.view && hit.slot !== undefined) {
        state.onSliceTriggered?.(voiceIdx + 1, hit.view);
      }
    });
  };

  /** At a bar line, move on to the kit on screen once it can play */
  const startIncoming = (cycle: number): void => {
    if (!incoming) return;
    barsHeld += 1;
    if (barsHeld <= MAX_BARS_HELD && !canPlay(incoming)) return;
    state = incoming;
    incoming = null;
    rotation.clear();
    if (plan.from < cycle) previousPlan = plan;
    plan = { from: cycle, order: state.order };
  };

  const schedule = (step: number, cycle: number, at: number): void => {
    // The worker repeats its last step in some messages; play it once
    if (last?.step === step && last.cycle === cycle) return;
    last = { cycle, step };
    if (step === 0) startIncoming(cycle);
    const heardAt = at + swingDelay(step, state.swing, state.stepDuration);
    const late = performance.now() - heardAt;
    const entry: PendingStep = {
      at: heardAt,
      cycle,
      hits: [],
      kitName: state.kitName,
      step,
    };
    // Much too late to be in time: silent, rather than on top of the next
    const tooLate = late > state.stepDuration / 2;
    for (let voiceIdx = 0; voiceIdx < NUM_VOICES; voiceIdx++) {
      const velocity = velocityAt(voiceIdx, step, cycle);
      if (velocity === 0 || tooLate) continue;
      const hit = makeHit(voiceIdx, entry, velocity);
      entry.hits[voiceIdx] = hit;
      playHit(voiceIdx, hit, heardAt);
    }
    if (late >= 0) {
      heard(entry);
      return;
    }
    pending.push(entry);
    entry.timer = setTimeout(() => heard(entry), -late);
  };

  /** Whether a scheduled hit plays another slot than the one being tried */
  const isOtherSlot = (voiceIdx: number, hit: Hit | undefined): boolean => {
    const tried = state.triedSlots?.[voiceIdx + 1];
    return tried !== undefined && hit?.slot !== tried;
  };

  /** Reschedule one voice's sounds that haven't started, if they changed */
  const refreshVoice = (voiceIdx: number): void => {
    const now = performance.now();
    const ahead = pending.filter(
      (p) => p.at > now && p.kitName === state.kitName,
    );
    const due = ahead.map((p) => velocityAt(voiceIdx, p.step, p.cycle));
    const changed = ahead.some(
      (p, i) =>
        (p.hits[voiceIdx]?.velocity ?? 0) !== due[i] ||
        (due[i] > 0 &&
          (p.hits[voiceIdx]?.sequence !== barAt(p.cycle).sequence ||
            isOtherSlot(voiceIdx, p.hits[voiceIdx]))),
    );
    if (!changed) return;
    // All of them, in order: starting a sound chokes the ones after it
    for (const p of ahead) p.hits[voiceIdx]?.sound?.stop();
    ahead.forEach((p, i) => {
      const previous = p.hits[voiceIdx];
      p.hits[voiceIdx] = due[i]
        ? makeHit(voiceIdx, p, due[i], previous)
        : undefined;
      const hit = p.hits[voiceIdx];
      if (hit) playHit(voiceIdx, hit, p.at);
    });
  };

  const clearPending = (): void => {
    for (const p of pending) clearTimeout(p.timer);
    pending = [];
    last = null;
  };

  return {
    hold: (playSample) => {
      if (!running || incoming) return;
      state = { ...state, onPlaySample: playSample() };
    },
    start: (at) => {
      clearPending();
      plan = { from: 0, order: state.order };
      previousPlan = null;
      heardCycle = -1;
      running = true;
      schedule(0, 0, at);
    },
    step: (step, cycle, at) => {
      if (!running) return undefined;
      const { stepDuration } = state;
      schedule(step, cycle, at);
      return state.stepDuration === stepDuration
        ? undefined
        : state.stepDuration;
    },
    stop: () => {
      if (!running) return;
      running = false;
      if (incoming) {
        state = incoming;
        incoming = null;
        rotation.clear();
      }
      clearPending();
      silenceAllVoices();
    },
    update: (next) => {
      // Going back to the kit that's still playing waits too: its slots have
      // to load again
      if (running && (incoming || next.kitName !== state.kitName)) {
        if (incoming?.kitName !== next.kitName) barsHeld = 0;
        incoming = next;
        return;
      }
      if (next.kitName !== state.kitName) rotation.clear();
      state = next;
      followOrder(next.order);
      for (let v = 0; running && v < NUM_VOICES; v++) refreshVoice(v);
    },
  };
}

/**
 * Whether a voice should fire on this step: not a stereo-linked secondary,
 * not muted, and the step is on. Returns the step's velocity, or 0 when it
 * doesn't fire.
 */
export function dueVelocity(
  state: Pick<EngineState, "stereoSecondaries" | "voiceMutes">,
  stepPattern: number[][],
  voiceIdx: number,
  step: number,
): number {
  const voiceNumber = voiceIdx + 1;
  // Secondary voices that are stereo-linked play through their primary
  if (state.stereoSecondaries?.has(voiceNumber)) return 0;
  if (state.voiceMutes[voiceNumber]) return 0;
  return Math.max(0, stepPattern[voiceIdx]?.[step] ?? 0);
}

/** Whether every sample a kit's sequences can play has loaded, or can't */
function canPlay(kit: EngineState): boolean {
  const { isSlotLoaded, kitName } = kit;
  if (!isSlotLoaded || kitName === undefined) return true;
  const letters = new Set(kit.order) as Set<SequenceId>;
  return Array.from({ length: NUM_VOICES }, (_, voiceIdx) => voiceIdx).every(
    (voiceIdx) => {
      const voice = voiceIdx + 1;
      const plays = [...letters].some((id) =>
        kit.sequences[id].stepPattern[voiceIdx]?.some(
          (_, step) =>
            dueVelocity(kit, kit.sequences[id].stepPattern, voiceIdx, step) > 0,
        ),
      );
      if (!plays) return true;
      const samples = kit.samples[voice] ?? [];
      const firstOnly = (kit.sampleModes[voice] ?? "first") === "first";
      return samples.every(
        (sample, slot) =>
          !sample ||
          (firstOnly && slot > 0) ||
          isSlotLoaded(kitName, voice, slot),
      );
    },
  );
}

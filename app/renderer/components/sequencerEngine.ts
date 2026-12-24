import type { SliceStep, VoiceSliceSettings } from "@romper/shared/sliceTypes";

import type { PlayOptions, StopHandle } from "./kitTypes";

import {
  resolveTriggeredSlice,
  sliceRegion,
  type SliceView,
} from "./hooks/shared/sliceConstants";
import {
  NUM_VOICES,
  type SampleMode,
  shouldTrigger,
  type TriggerCondition,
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

/** What the engine plays: the sequence and the voices' settings as they are */
export interface EngineState {
  onPlaySample: (
    voice: number,
    slot: number,
    volume?: number,
    options?: PlayOptions,
  ) => StopHandle | void;
  /** A slice step is being heard now */
  onSliceTriggered?: (voice: number, view: SliceView) => void;
  sampleModes: Record<number, SampleMode>;
  samples: Record<number, string[]>;
  slicerDivision: number;
  sliceSettings?: Record<number, VoiceSliceSettings>;
  sliceSteps?: (null | SliceStep)[][];
  /** One sixteenth, in ms */
  stepDuration: number;
  stepPattern: null | number[][];
  stereoSecondaries?: Set<number>;
  swing: number;
  triggerConditions?: (null | string)[][];
  voiceMutes: Record<number, boolean>;
  voiceVolumes: Record<number, number>;
}

export interface SequencerEngine {
  /** Forget each voice's place in its round-robin (another kit) */
  resetRotation: () => void;
  /** Play from step 1, first heard at `at` (performance.now() ms) */
  start: (at: number) => void;
  /** A step from the worker's clock, due at `at` */
  step: (step: number, cycle: number, at: number) => void;
  /** Silence everything and forget the steps scheduled ahead */
  stop: () => void;
  /** Take the latest state; steps scheduled ahead follow a change */
  update: (state: EngineState) => void;
}

/** What a voice plays on one step. Kept, so rescheduling doesn't re-roll. */
interface Hit {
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
  step: number;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * Plays the sequence outside React (#900): each step's sounds are scheduled
 * when the worker posts it, `LOOKAHEAD_MS` early, and React only hears about
 * the step once it sounds. See docs/developer/sequencer-beats.md.
 */
export function createSequencerEngine(
  initial: EngineState,
  /** A step is being heard now */
  onHeard: (step: number, cycle: number) => void,
): SequencerEngine {
  let state = initial;
  let running = false;
  let pending: PendingStep[] = [];
  let last: { cycle: number; step: number } | null = null;
  const rotation = new Map<number, number>();

  /** The slot a voice plays. The slot, not the file name: a voice can hold
   * two files with the same name (RE-45). */
  const chooseSlot = (voice: number, velocity: number): number | undefined => {
    const samples = state.samples[voice] ?? [];
    if (samples.length === 0) return undefined;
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

  const makeHit = (
    voiceIdx: number,
    step: number,
    velocity: number,
    previous?: Hit,
  ): Hit => {
    const voice = voiceIdx + 1;
    // A velocity layer follows the step's strength; other choices stand
    const keep = previous && state.sampleModes[voice] !== "velocity";
    const slice = state.sliceSettings?.[voice];
    return {
      slot: keep ? previous.slot : chooseSlot(voice, velocity),
      velocity,
      view: slice?.enabled
        ? (previous?.view ??
          resolveTriggeredSlice(
            state.sliceSteps?.[voiceIdx]?.[step] ?? null,
            step,
            state.slicerDivision,
            slice,
          ))
        : undefined,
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
    onHeard(entry.step, entry.cycle);
    entry.hits.forEach((hit, voiceIdx) => {
      if (hit?.view && hit.slot !== undefined) {
        state.onSliceTriggered?.(voiceIdx + 1, hit.view);
      }
    });
  };

  const schedule = (step: number, cycle: number, at: number): void => {
    // The worker repeats its last step in some messages; play it once
    if (last?.step === step && last.cycle === cycle) return;
    last = { cycle, step };
    const heardAt = at + swingDelay(step, state.swing, state.stepDuration);
    const late = performance.now() - heardAt;
    const entry: PendingStep = { at: heardAt, cycle, hits: [], step };
    // Much too late to be in time: silent, rather than on top of the next
    const tooLate = late > state.stepDuration / 2;
    for (let voiceIdx = 0; voiceIdx < NUM_VOICES; voiceIdx++) {
      const velocity = dueVelocity(state, voiceIdx, step, cycle);
      if (velocity === 0 || tooLate) continue;
      const hit = makeHit(voiceIdx, step, velocity);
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

  /** Reschedule one voice's sounds that haven't started, if they changed */
  const refreshVoice = (voiceIdx: number): void => {
    const now = performance.now();
    const ahead = pending.filter((p) => p.at > now);
    const due = ahead.map((p) => dueVelocity(state, voiceIdx, p.step, p.cycle));
    const changed = ahead.some(
      (p, i) => (p.hits[voiceIdx]?.velocity ?? 0) !== due[i],
    );
    if (!changed) return;
    // All of them, in order: starting a sound chokes the ones after it
    for (const p of ahead) p.hits[voiceIdx]?.sound?.stop();
    ahead.forEach((p, i) => {
      const previous = p.hits[voiceIdx];
      p.hits[voiceIdx] = due[i]
        ? makeHit(voiceIdx, p.step, due[i], previous)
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
    resetRotation: () => rotation.clear(),
    start: (at) => {
      clearPending();
      running = true;
      schedule(0, 0, at);
    },
    step: (step, cycle, at) => {
      if (running) schedule(step, cycle, at);
    },
    stop: () => {
      if (!running) return;
      running = false;
      clearPending();
      silenceAllVoices();
    },
    update: (next) => {
      state = next;
      for (let v = 0; running && v < NUM_VOICES; v++) refreshVoice(v);
    },
  };
}

/**
 * Whether a voice should fire on this step: not a stereo-linked secondary,
 * not muted, step on, and its A:B condition met this cycle. Returns the
 * step's velocity, or 0 when it doesn't fire.
 */
export function dueVelocity(
  state: Pick<
    EngineState,
    "stepPattern" | "stereoSecondaries" | "triggerConditions" | "voiceMutes"
  >,
  voiceIdx: number,
  step: number,
  cycle: number,
): number {
  const voiceNumber = voiceIdx + 1;
  // Secondary voices that are stereo-linked play through their primary
  if (state.stereoSecondaries?.has(voiceNumber)) return 0;
  if (state.voiceMutes[voiceNumber]) return 0;
  const condition = (state.triggerConditions?.[voiceIdx]?.[step] ??
    null) as TriggerCondition;
  if (!shouldTrigger(condition, cycle)) return 0;
  return Math.max(0, state.stepPattern?.[voiceIdx]?.[step] ?? 0);
}

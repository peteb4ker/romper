import type { KitWithRelations } from "@romper/shared/db/schema";
import type { SequenceId, SequenceOrder } from "@romper/shared/sequenceTypes";

import {
  DEFAULT_SEQUENCE_ORDER,
  isSequenceOrder,
} from "@romper/shared/sequenceTypes";
import { DEFAULT_SLICER_DIVISION } from "@romper/shared/sliceTypes";
import { planKitStereo, stereoSampleOf } from "@romper/shared/stereoLinkRules";

import { loadEditedAudio } from "../utils/editedAudio";
import { groupDbSamplesByVoice } from "../utils/sampleGroupingUtils";
import { getSharedAudioContext } from "../utils/sharedAudioContext";
import { slotKey } from "../utils/slotKey";
import {
  defaultSettingsRecord,
  withVoiceSettings,
} from "./hooks/kit-management/useSlicerEditor";
import { type Sequence, sequenceOf } from "./hooks/shared/sequences";
import { ensureValidSliceSteps } from "./hooks/shared/sliceConstants";
import { ensureValidStepPattern } from "./hooks/shared/stepPatternConstants";
import {
  modesFromVoices,
  stereoLinksOf,
  volumesFromVoices,
} from "./kitVoiceSettings";
import { endBeat, showBeat, showKit } from "./led-matrix/ledDisplay";
import { bufferForVoice } from "./monoMixdown";
import { createClockWorker, startClock } from "./sequencerClock";
import {
  createSequencerEngine,
  dueVelocity,
  type EngineState,
  START_LEAD_MS,
} from "./sequencerEngine";
import { playWithoutSlot } from "./slotSound";

interface PreviewOptions {
  /** None of the kit's samples could be loaded, so nothing plays */
  onFailed: () => void;
}

type PreviewState = {
  kitName: string;
  stereoSecondaries: Set<number>;
} & Omit<EngineState, "onPlaySample">;

interface SlotSample {
  buffer: AudioBuffer;
  gainDb: number;
  isStereo: boolean;
}

const VOICES = [1, 2, 3, 4];

/** Whether the kit has a beat that would make a sound */
export function canPreviewKit(kit: KitWithRelations): boolean {
  if (!kit.step_pattern && !kit.step_pattern_b) return false;
  const state = previewState(kit);
  return VOICES.some((voice) => voiceSounds(state, voice));
}

/**
 * Plays a kit's saved beat without opening the kit, looping until the
 * function it returns is called. It sounds as it does in the sequencer, and
 * the beat shows on the LED matrix.
 */
export function startKitPreview(
  kit: KitWithRelations,
  { onFailed }: PreviewOptions,
): () => void {
  const state = previewState(kit);
  const { kitName, stepDuration } = state;
  const sounds = new Map<string, SlotSample>();
  const ctx = getSharedAudioContext();
  resume(ctx);

  const show = (sequence: SequenceId, step: number) =>
    showBeat({
      bpm: kit.bpm,
      kitName,
      playing: true,
      step,
      steps: soundingSteps(state, sequence),
    });
  const engine = createSequencerEngine(
    {
      ...state,
      onPlaySample: (voice, slot, volume, options) => {
        const sample = sounds.get(slotKey(voice, slot));
        if (!sample) return undefined;
        resume(ctx);
        return playWithoutSlot({ ...sample, ctx }, voice, volume, options);
      },
    },
    (step, { sequence }) => show(sequence, step),
  );
  const closeKit = showKit(kitName, kit.alias ?? "");
  // Started before the samples load, so it's ready for the first bar
  const { terminate, worker } = createClockWorker(({ at, cycle, step }) => {
    engine.step(step, cycle, at);
  });

  let stopped = false;
  void loadSounds(kit, state, ctx, sounds).then(() => {
    if (stopped) return;
    if (sounds.size === 0) {
      onFailed();
      return;
    }
    const at = performance.now() + START_LEAD_MS;
    engine.start(at);
    startClock(worker, at, stepDuration);
    show(state.order[0] as SequenceId, 0);
  });

  return () => {
    if (stopped) return;
    stopped = true;
    terminate();
    engine.stop();
    endBeat();
    closeKit();
  };
}

/**
 * Load the samples the beat can play. One that can't be loaded is left out:
 * its steps are silent, as in the kit editor.
 */
async function loadSounds(
  kit: KitWithRelations,
  state: PreviewState,
  ctx: AudioContext,
  sounds: Map<string, SlotSample>,
): Promise<void> {
  const samples = kit.samples ?? [];
  // The pairs the card write plays in stereo, as the kit editor does (#569)
  const { links } = planKitStereo(
    kit.voices ?? [],
    samples.map(stereoSampleOf),
  );
  const needed = samples.filter(
    ({ slot_number: slot, voice_number: voice }) =>
      voiceSounds(state, voice) &&
      (slot === 0 || state.sampleModes[voice] !== "first"),
  );
  await Promise.all(
    needed.map(async (sample) => {
      const { slot_number: slot, voice_number: voice } = sample;
      try {
        const buffer = await loadEditedAudio(
          {
            kitName: kit.name,
            sampleSource: sample.source_path,
            slotNumber: slot,
            voiceNumber: voice,
          },
          sample,
          ctx,
        );
        if (!buffer) return;
        const playsStereo = links.includes(voice);
        sounds.set(slotKey(voice, slot), {
          buffer: bufferForVoice(ctx, buffer, playsStereo),
          gainDb: sample.gain_db,
          isStereo: playsStereo && buffer.numberOfChannels >= 2,
        });
      } catch (err) {
        console.warn(
          `[kitPreview] Can't load sample: kit=${kit.name}, voice=${voice}, slot=${slot}:`,
          err,
        );
      }
    }),
  );
}

/** The kit's saved beat and voice settings, as the sequencer plays them */
function previewState(kit: KitWithRelations): PreviewState {
  const snapshot = {
    sliceSteps: ensureValidSliceSteps(kit.slice_steps),
    sliceStepsB: kit.slice_steps_b
      ? ensureValidSliceSteps(kit.slice_steps_b)
      : null,
    stepPattern: ensureValidStepPattern(kit.step_pattern),
    stepPatternB: kit.step_pattern_b
      ? ensureValidStepPattern(kit.step_pattern_b)
      : null,
  };
  const sequences: Record<SequenceId, Sequence> = {
    A: sequenceOf(snapshot, "A"),
    B: sequenceOf(snapshot, "B"),
  };
  const order: SequenceOrder = isSequenceOrder(kit.sequence_order)
    ? kit.sequence_order
    : DEFAULT_SEQUENCE_ORDER;
  return {
    kitName: kit.name,
    order,
    sampleModes: modesFromVoices(kit.voices),
    samples: groupDbSamplesByVoice(kit.samples ?? []),
    sequences,
    slicerDivision: kit.slicer_division ?? DEFAULT_SLICER_DIVISION,
    sliceSettings: withVoiceSettings(defaultSettingsRecord(), kit.voices),
    stepDuration: 60000 / (kit.bpm * 4),
    stereoSecondaries: stereoLinksOf(kit.voices).linkedSecondaries,
    swing: kit.swing,
    voiceMutes: {},
    voiceVolumes: volumesFromVoices(kit.voices),
  };
}

/** Suspended, or interrupted by the OS: silent until it's resumed */
function resume(ctx: AudioContext): void {
  if (ctx.state === "running") return;
  void ctx.resume().catch(() => {
    // Nothing more to do; the shared context logs its state changes
  });
}

/** A sequence's steps, without the voices that make no sound */
function soundingSteps(state: PreviewState, sequence: SequenceId): number[][] {
  return state.sequences[sequence].stepPattern.map((row, voiceIdx) =>
    voiceSounds(state, voiceIdx + 1) ? row : row.map(() => 0),
  );
}

/** Whether a voice has a sample to play and a step that plays it */
function voiceSounds(state: PreviewState, voice: number): boolean {
  if (!state.samples[voice]?.some(Boolean)) return false;
  return Array.from(state.order).some((sequence) => {
    const { stepPattern } = state.sequences[sequence as SequenceId];
    return stepPattern[voice - 1].some(
      (_, step) => dueVelocity(state, stepPattern, voice - 1, step) > 0,
    );
  });
}

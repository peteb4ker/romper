import type { Sample } from "@romper/shared/db/schema";

import React from "react";

import { ensureValidStepPattern } from "../hooks/shared/stepPatternConstants";
import { endBeat, type LedSample, showBeat, showSounds } from "./ledDisplay";

interface UseLedBeatParams {
  bpm: number;
  kitName: string;
  playing: boolean;
  /** The kit's sample rows, once loaded */
  samples?: Sample[];
  /** Voices that don't sound: muted, or not soloed */
  silentVoices: Record<number, boolean>;
  step: number;
  stepPattern: null | number[][];
  /** Each voice's level, 0 to 100 */
  volumes: Record<number, number>;
}

/** Shows the sequencer's beat on the LED matrix */
export function useLedBeat({
  bpm,
  kitName,
  playing,
  samples,
  silentVoices,
  step,
  stepPattern,
  volumes,
}: UseLedBeatParams): void {
  const steps = React.useMemo(
    () =>
      ensureValidStepPattern(stepPattern).map((row, voice) =>
        silentVoices[voice + 1] ? row.map(() => 0) : row,
      ),
    [silentVoices, stepPattern],
  );
  React.useEffect(() => {
    showBeat({ bpm, kitName, playing, step, steps });
  }, [bpm, kitName, playing, step, steps]);
  React.useEffect(() => endBeat, []);

  React.useEffect(() => {
    if (!samples) return;
    showSounds({
      kitName,
      voices: [1, 2, 3, 4].map((voice) => ({
        sample: firstSample(samples, voice),
        volume: volumes[voice] ?? 100,
      })),
    });
  }, [kitName, samples, volumes]);
}

function firstSample(samples: Sample[], voice: number): LedSample | null {
  const [first] = samples
    .filter((sample) => sample.voice_number === voice)
    .sort((a, b) => a.slot_number - b.slot_number);
  if (!first) return null;
  return {
    edit: first,
    gainDb: first.gain_db,
    slot: first.slot_number,
    source: first.source_path,
  };
}

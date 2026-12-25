import type { Sample } from "@romper/shared/db/schema";

import React from "react";

import { ensureValidStepPattern } from "../hooks/shared/stepPatternConstants";
import { useLatestRef } from "../hooks/shared/useLatestRef";
import { endBeat, showBeat, showSounds } from "./ledDisplay";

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
  stop: () => void;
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
  stop,
  volumes,
}: UseLedBeatParams): void {
  const stopRef = useLatestRef(stop);
  const steps = React.useMemo(
    () =>
      ensureValidStepPattern(stepPattern).map((row, voice) =>
        silentVoices[voice + 1] ? row.map(() => 0) : row,
      ),
    [silentVoices, stepPattern],
  );
  React.useEffect(() => {
    const stopNow = () => stopRef.current();
    showBeat({ bpm, kitName, playing, step, steps, stop: stopNow });
  }, [bpm, kitName, playing, step, steps, stopRef]);
  React.useEffect(() => endBeat, []);

  React.useEffect(() => {
    if (!samples) return;
    showSounds({
      kitName,
      voices: [1, 2, 3, 4].map((voice) => ({
        samples: samples
          .filter((sample) => sample.voice_number === voice)
          .sort((a, b) => a.slot_number - b.slot_number)
          .map((sample) => ({
            gainDb: sample.gain_db,
            slot: sample.slot_number,
            source: sample.source_path,
          })),
        volume: volumes[voice] ?? 100,
      })),
    });
  }, [kitName, samples, volumes]);
}

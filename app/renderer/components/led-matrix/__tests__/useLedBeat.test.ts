import type { Sample } from "@romper/shared/db/schema";

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { getLedDisplay, resetLedDisplay } from "../ledDisplay";
import { useLedBeat } from "../useLedBeat";

const row = (voice_number: number, slot_number: number) =>
  ({
    gain_db: slot_number,
    slot_number,
    source_path: `/${voice_number}-${slot_number}.wav`,
    voice_number,
  }) as Sample;

describe("[UC-37] useLedBeat", () => {
  beforeEach(() => resetLedDisplay());

  it("shows the beat without its silent voices, and its samples", () => {
    const pattern = Array.from({ length: 4 }, () => new Array(16).fill(100));
    const { unmount } = renderHook(() =>
      useLedBeat({
        bpm: 99,
        kitName: "A0",
        playing: true,
        samples: [row(1, 3), row(1, 0)],
        silentVoices: { 2: true },
        step: 7,
        stepPattern: pattern,
        volumes: { 1: 60 },
      }),
    );
    const { beat, sounds } = getLedDisplay();
    expect(beat).toMatchObject({ bpm: 99, playing: true, step: 7 });
    expect(beat?.steps.map((steps) => steps[0])).toEqual([100, 0, 100, 100]);
    expect(sounds?.voices[0]).toEqual({
      sample: { edit: row(1, 0), gainDb: 0, slot: 0, source: "/1-0.wav" },
      volume: 60,
    });
    expect(sounds?.voices[1]).toEqual({ sample: null, volume: 100 });

    unmount();
    expect(getLedDisplay().beat?.playing).toBe(false);
  });
});

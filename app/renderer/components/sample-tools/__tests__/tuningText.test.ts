import { NO_SAMPLE_EDIT } from "@romper/shared/sampleEdit";
import { describe, expect, it } from "vitest";

import {
  semitonesText,
  tuningLabel,
  tuningTitle,
  voiceTunedText,
} from "../tuningText";

describe("[UC-38] what tuning says", () => {
  it.each([
    [0, "0"],
    [4, "0"],
    [200, "+2"],
    [-150, "−1.5"],
    [-433, "−4.3"],
    [1200, "+12"],
  ])("shows %d cents as %s", (cents, text) => {
    expect(semitonesText(cents)).toBe(text);
  });

  it("labels a row with its key, else how far it moved, else nothing", () => {
    const tuned = { ...NO_SAMPLE_EDIT, tuneCents: -300, tuneKey: "C" as const };
    const byHand = { ...NO_SAMPLE_EDIT, tuneCents: 200 };
    expect([tuned, byHand, NO_SAMPLE_EDIT].map(tuningLabel)).toEqual([
      "C",
      "+2",
      null,
    ]);
    expect(tuningTitle(tuned)).toBe("Tuned to C");
    expect(tuningTitle(byHand)).toBe("Pitch changed by +2 semitones");
  });

  it.each([
    [4, 0, "Snare: 4 samples tuned to A."],
    [1, 1, "Snare: 1 sample tuned to A. 1 without a clear note left as it is."],
    [
      2,
      3,
      "Snare: 2 samples tuned to A. 3 without a clear note left as they are.",
    ],
    [0, 5, "No sample in Snare has a clear note, so nothing changed."],
  ])(
    "says what happened to a voice (%d tuned, %d left)",
    (tuned, left, text) => {
      expect(voiceTunedText("Snare", "A", tuned, left)).toBe(text);
    },
  );
});

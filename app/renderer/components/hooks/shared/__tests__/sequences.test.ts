import type { SequenceSnapshot } from "@romper/shared/undoTypes";

import { describe, expect, it } from "vitest";

import { sequenceAt, sequenceOf, toSnapshot, usesB } from "../sequences";

const kit: SequenceSnapshot = {
  sliceSteps: [[null]],
  sliceStepsB: null,
  stepPattern: [[84]],
  stepPatternB: null,
};

describe("[UC-31] sequences", () => {
  it("repeats an order, one letter per bar", () => {
    const bars = Array.from({ length: 6 }, (_, bar) => sequenceAt("AABB", bar));
    expect(bars.join("")).toBe("AABBAA");
  });

  it("shows A for B until B is used", () => {
    expect(sequenceOf(kit, "B")).toEqual(sequenceOf(kit, "A"));
    const used = { ...kit, stepPatternB: [[0]] };
    expect(sequenceOf(used, "B")).toEqual({
      sliceSteps: kit.sliceSteps,
      stepPattern: [[0]],
    });
  });

  it("puts a change on the sequence it's for, and only what changed", () => {
    expect(toSnapshot("A", { stepPattern: [[1]] })).toEqual({
      stepPattern: [[1]],
    });
    expect(toSnapshot("B", { sliceSteps: [], stepPattern: [[1]] })).toEqual({
      sliceStepsB: [],
      stepPatternB: [[1]],
    });
  });

  it("knows which orders play B", () => {
    expect(usesB("A")).toBe(false);
    expect(usesB("AAAB")).toBe(true);
  });
});

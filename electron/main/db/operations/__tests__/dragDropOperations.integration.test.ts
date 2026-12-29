import { beforeEach, describe, expect, it } from "vitest";

import { moveSample } from "../../../../../tests/integration/support/storeEdits.js";
import { useTestStore } from "../../../../../tests/integration/support/testStore.js";
import { getKitSamples } from "../../romperDbCoreORM";

// What a move refuses is in sampleMovement.test.ts
describe("[UC-21] moving a sample shifts the others to keep each voice gapless", () => {
  const store = useTestStore();

  beforeEach(() => {
    store.addKit("A0");
    ["a", "b", "c", "d", "e", "f"].forEach((filename, slot_number) =>
      store.addSample("A0", { filename, slot_number }),
    );
    ["x", "y", "z"].forEach((filename, slot_number) =>
      store.addSample("A0", { filename, slot_number, voice_number: 2 }),
    );
  });

  /** Voices 1 to 3, each as its samples' names in slot order */
  function voices(): string[] {
    const samples = getKitSamples(store.dbDir, "A0").data ?? [];
    return [1, 2, 3].map((voice) => {
      const inVoice = samples
        .filter((sample) => sample.voice_number === voice)
        .sort((a, b) => a.slot_number - b.slot_number);
      expect(inVoice.map((sample) => sample.slot_number)).toEqual(
        inVoice.map((_, slot) => slot),
      );
      return inVoice.map((sample) => sample.filename).join("");
    });
  }

  it.each<{
    from: [number, number];
    then: [string, string, string];
    to: [number, number];
    what: string;
  }>([
    { from: [1, 1], then: ["acdbef", "xyz", ""], to: [1, 3], what: "forward" },
    { from: [1, 3], then: ["adbcef", "xyz", ""], to: [1, 1], what: "back" },
    { from: [1, 5], then: ["fabcde", "xyz", ""], to: [1, 0], what: "to first" },
    { from: [1, 0], then: ["bcdefa", "xyz", ""], to: [1, 5], what: "to last" },
    { from: [1, 3], then: ["abcdef", "xyz", ""], to: [1, 3], what: "nowhere" },
    {
      from: [1, 2],
      then: ["abdef", "xcyz", ""],
      to: [2, 1],
      what: "into the middle of another voice",
    },
    {
      from: [1, 3],
      then: ["abcef", "xyzd", ""],
      to: [2, 3],
      what: "to the end of another voice",
    },
    {
      from: [2, 1],
      then: ["yabcdef", "xz", ""],
      to: [1, 0],
      what: "to the start of another voice",
    },
    {
      from: [1, 1],
      then: ["acdef", "xyz", "b"],
      to: [3, 0],
      what: "to an empty voice",
    },
  ])("$what: $from to $to", ({ from, then, to }) => {
    const result = moveSample(store.dbDir, "A0", ...from, ...to);

    expect(result.error).toBeUndefined();
    expect(voices()).toEqual(then);
  });

  it("stays gapless through several moves", () => {
    moveSample(store.dbDir, "A0", 1, 1, 1, 5);
    moveSample(store.dbDir, "A0", 1, 3, 1, 1);
    moveSample(store.dbDir, "A0", 1, 4, 2, 1);

    expect(voices()).toEqual(["aecdb", "xfyz", ""]);
  });
});

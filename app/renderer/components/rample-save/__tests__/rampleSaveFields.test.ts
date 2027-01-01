import { RAMPLE_KIT_SAVE_KEYS } from "@romper/shared/rampleSave";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  firmwareRelease,
  formatRampleValue,
  formatTakenOn,
  movedKnobs,
  RAMPLE_VOICE_FIELDS,
  voiceRows,
} from "../rampleSaveFields";
import { RAMPLE_SAVE_TEXT } from "../rampleSaveText";

describe("[Q-08] the stored settings section's fields (#800)", () => {
  it("covers every per-voice key of a kit file, once, by the device's key", () => {
    const perVoice = Object.entries(RAMPLE_KIT_SAVE_KEYS)
      .filter(([field]) => field !== "assignments" && field !== "muteGroup")
      .map(([, key]) => key)
      .sort();
    expect(RAMPLE_VOICE_FIELDS.map((info) => info.deviceKey).sort()).toEqual(
      perVoice,
    );
  });

  it("keeps every meaning inferred until a hardware check confirms it", () => {
    // Change a field to "confirmed" only with the check's result recorded in
    // docs/developer/rample-save-integration.md
    expect(
      RAMPLE_VOICE_FIELDS.filter((info) => info.meaning !== "inferred"),
    ).toEqual([]);
  });

  it("turns a kit's values into rows of four, leaving gaps where the file has none", () => {
    const rows = voiceRows({ level: [42, 127, 127], pitch: [1, 2, 3, 4] });
    const byKey = Object.fromEntries(
      rows.map((row) => [row.info.deviceKey, row.values]),
    );
    expect(byKey.level).toEqual([42, 127, 127, undefined]);
    expect(byKey.pitch).toEqual([1, 2, 3, 4]);
    expect(byKey.filter).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("finds the knobs away from rest: the middle, but 0 for start and 254 for length, and never run mode", () => {
    const moved = movedKnobs({
      length: [254, 200, 254],
      level: [127, 127, 90],
      loop: [0, 127, 0],
      start: [0, 0, 127],
    }).map((knobs) => knobs?.map(({ info, value }) => [info.deviceKey, value]));
    expect(moved).toEqual([
      [],
      [["length", 200]],
      [
        ["level", 90],
        ["start", 127],
      ],
      undefined,
    ]);
  });

  describe("the day a copy was taken", () => {
    afterEach(() => vi.useRealTimers());

    it("has the year only when it isn't this one", () => {
      vi.useFakeTimers({ now: new Date("2027-06-01T12:00:00") });
      expect(formatTakenOn("2027-03-09T12:00:00")).not.toContain("2027");
      expect(formatTakenOn("2026-10-09T12:00:00")).toContain("2026");
    });
  });

  it.each([
    [1, "1"],
    [false, "false"],
    [null, "null"],
    ["hi", '"hi"'],
    [[1, [true]], "[1, [true]]"],
    [
      {
        entries: [
          ["b", 1],
          ["a", 2],
        ],
      },
      "{b: 1, a: 2}",
    ],
    [{ opaque: { majorType: 2, size: 5 } }, RAMPLE_SAVE_TEXT.opaqueValue(2, 5)],
  ] as const)("shows %j as %s", (value, shown) => {
    expect(formatRampleValue(value as never)).toBe(shown);
  });

  it("names the firmware release a guess points to, or none", () => {
    const guess = {
      candidates: ["2.00"],
      evidence: [],
      inferred: true,
      label: "",
    } as const;
    expect(firmwareRelease({ ...guess, candidates: ["2.00"] })).toBe("2.00");
    expect(firmwareRelease({ ...guess, candidates: ["2.00", "3.00"] })).toBe(
      "2.00/3.00",
    );
    expect(firmwareRelease({ ...guess, candidates: [] })).toBeUndefined();
    expect(firmwareRelease(undefined)).toBeUndefined();
  });
});

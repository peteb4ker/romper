import { describe, expect, it } from "vitest";

import type { RomperDb } from "../../utils/dbUtilities.js";

import { moveSampleTx } from "../sampleMovement.js";

const kick = {
  filename: "kick.wav",
  gain_db: 0,
  id: 1,
  kit_name: "A0",
  slot_number: 0,
  source_path: "/samples/kick.wav",
  voice_number: 1,
  wav_bit_depth: 16,
  wav_channels: 1,
  wav_sample_rate: 44100,
};

/** A database whose every lookup finds `sample` */
function dbFinding(sample: typeof kick | undefined): RomperDb {
  return {
    select: () => ({ from: () => ({ where: () => ({ get: () => sample }) }) }),
  } as unknown as RomperDb;
}

// Real moves, in a real store, are in dragDropOperations.integration.test.ts
describe("[UC-21] moveSampleTx", () => {
  it.each([
    ["from below the first", -1, 0],
    ["from past the last", 12, 0],
    ["to below the first", 0, -1],
    ["to past the last", 0, 12],
  ])("refuses a move %s slot", (_label, fromSlot, toSlot) => {
    expect(() =>
      moveSampleTx(dbFinding(kick), "A0", 1, fromSlot, 2, toSlot),
    ).toThrow(/Invalid slot numbers.*Must be 0-11/);
  });

  it.each([
    ["from below the first", 0, 2],
    ["from past the last", 5, 2],
    ["to below the first", 1, 0],
    ["to past the last", 1, 5],
  ])("refuses a move %s voice", (_label, fromVoice, toVoice) => {
    expect(() =>
      moveSampleTx(dbFinding(kick), "A0", fromVoice, 0, toVoice, 0),
    ).toThrow(/Invalid voice numbers.*Must be 1-4/);
  });

  it("throws when the source slot is empty", () => {
    expect(() => moveSampleTx(dbFinding(undefined), "A0", 1, 0, 2, 0)).toThrow(
      "No sample found",
    );
  });

  it.each([
    ["first", 1, 0],
    ["last", 4, 11],
  ])(
    "changes nothing when the %s slot is moved onto itself",
    (_label, voice, slot) => {
      const sample = { ...kick, slot_number: slot, voice_number: voice };
      expect(
        moveSampleTx(dbFinding(sample), "A0", voice, slot, voice, slot),
      ).toEqual({ affectedSamples: [], movedSample: sample });
    },
  );
});

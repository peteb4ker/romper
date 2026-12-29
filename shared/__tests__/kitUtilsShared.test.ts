import { describe, expect, it } from "vitest";

import {
  compareKitSlots,
  getNextSlotInBank,
  inferVoiceTypeFromFilename,
  isValidKit,
} from "../kitUtilsShared";

describe("inferVoiceTypeFromFilename", () => {
  it.each([
    ["2 SNARE LOW 01.wav", "Snare"],
    ["1 KICK LOW 01.wav", "Kick"],
    ["3 RIDE HI 01.wav", "Ride"],
    ["2 FLOOR TOM HI 01.wav", "Tom"],
    ["3 RIM CLAP 01.wav", "Rim"],
    ["4 LASERSN 01.wav", "FX"],
    ["3 HH CLOSE 00.wav", "Closed HH"],
    ["3Bell01.wav", "Synth"],
    ["2Stab02.wav", "Synth"],
    ["4 RIDE CHOKE 01.wav", "Ride"],
    ["1Loop_158_00.wav", "Loop"],
    ["2Sn01.wav", "Snare"],
    ["3conga01.wav", "Conga"],
    ["1 DD CHORD 1.wav", "Synth"],
    ["2 AK SD.wav", "Snare"],
    ["3 Saw 1.wav", "Synth"],
    ["1 Lead 1.wav", "Synth"],
    ["3laser05.wav", "FX"],
  ])("takes '%s' for a %s", (filename, type) => {
    expect(inferVoiceTypeFromFilename(filename)).toBe(type);
  });
});

describe("compareKitSlots", () => {
  it("sorts by bank, then by number", () => {
    expect(
      ["B10", "A10", "B2", "A99", "A9", "B0"].sort(compareKitSlots),
    ).toEqual(["A9", "A10", "A99", "B0", "B2", "B10"]);
    expect(compareKitSlots("C42", "C42")).toBe(0);
  });
});

describe("getNextSlotInBank", () => {
  it.each([
    ["A", [], "A0"],
    ["A", ["A0", "A1", "A2"], "A3"],
    ["A", ["A0", "A2", "A3"], "A1"],
    ["B", ["A0", "A1", "B0"], "B1"],
  ])("finds the first free slot of bank %s after %j", (bank, kits, slot) => {
    expect(getNextSlotInBank(bank, kits)).toBe(slot);
  });

  it("returns null if all 100 slots are taken", () => {
    const allSlots = Array.from({ length: 100 }, (_, i) => `A${i}`);
    expect(getNextSlotInBank("A", allSlots)).toBeNull();
  });
});

describe("isValidKit", () => {
  it.each(["A1", "B99", "Z0"])("accepts %s", (name) => {
    expect(isValidKit(name)).toBe(true);
  });

  // Only A to Z capitals, as the card's rule has it (#573)
  it.each(["foo", "A100", "", "a5", "Ä1"])("[Q-04] refuses '%s'", (name) => {
    expect(isValidKit(name)).toBe(false);
  });
});

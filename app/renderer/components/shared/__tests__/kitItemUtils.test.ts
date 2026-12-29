import { describe, expect, it } from "vitest";

import { createMockKitWithRelations } from "../../../../../tests/factories/kit.factory";
import { createMockVoice } from "../../../../../tests/factories/voice.factory";
import { extractVoiceNames } from "../kitItemUtils";

/** A kit whose voices have these aliases, by voice number */
function kitWith(aliases: Record<number, null | string>) {
  return createMockKitWithRelations({
    voices: Object.entries(aliases).map(([voice, voice_alias]) =>
      createMockVoice({ voice_alias, voice_number: Number(voice) }),
    ),
  });
}

describe("extractVoiceNames", () => {
  it.each([undefined, null, createMockKitWithRelations({ voices: undefined })])(
    "gives nothing for a kit without voices to read",
    (kit) => {
      expect(extractVoiceNames(kit)).toBeUndefined();
    },
  );

  it.each([
    [{ 1: "Kick", 2: "Snare", 3: "Hi-Hat", 4: "Cymbal" }],
    [{ 2: "Snare", 4: "Cymbal" }],
    [{}],
  ])("gives the names by voice number: %j", (names) => {
    expect(extractVoiceNames(kitWith(names))).toEqual(names);
  });

  it("leaves out voices without a name", () => {
    expect(extractVoiceNames(kitWith({ 1: "Kick", 2: null }))).toEqual({
      1: "Kick",
    });
  });
});

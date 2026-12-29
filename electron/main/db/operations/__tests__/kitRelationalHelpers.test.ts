import { describe, expect, it } from "vitest";

import { createMockKit } from "../../../../../tests/factories/kit.factory.js";
import { createMockSample } from "../../../../../tests/factories/sample.factory.js";
import { createMockVoice } from "../../../../../tests/factories/voice.factory.js";
import {
  combineKitWithRelations,
  createKitLookups,
} from "../kitRelationalHelpers.js";

// Reading them from a real store is in kitCrudOperations.integration.test.ts
describe("combining kits with their related rows", () => {
  const bank = {
    artist: "Artist A",
    letter: "A",
    rtf_filename: null,
    scanned_at: null,
  };
  const samples = [
    createMockSample({ id: 1, kit_name: "A0" }),
    createMockSample({ id: 2, kit_name: "A0", slot_number: 1 }),
    createMockSample({ id: 3, kit_name: "B0" }),
  ];
  const voices = [
    createMockVoice({ id: 1, kit_name: "A0", voice_number: 1 }),
    createMockVoice({ id: 2, kit_name: "A0", voice_number: 2 }),
    createMockVoice({ id: 3, kit_name: "B0", voice_number: 1 }),
  ];
  const lookups = createKitLookups({ banks: [bank], samples, voices });

  it("gives a kit its own bank, samples and voices", () => {
    expect(
      combineKitWithRelations(createMockKit({ name: "A0" }), lookups),
    ).toMatchObject({
      bank,
      name: "A0",
      samples: samples.slice(0, 2),
      voices: voices.slice(0, 2),
    });
  });

  it.each([null, "Z"])("gives a kit in bank %s no bank", (bank_letter) => {
    expect(
      combineKitWithRelations(
        createMockKit({ bank_letter, name: "Z0" }),
        lookups,
      ),
    ).toMatchObject({ bank: null, samples: [], voices: [] });
  });
});

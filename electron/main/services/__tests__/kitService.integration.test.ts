import { beforeEach, describe, expect, it } from "vitest";

import { useTestStore } from "../../../../tests/integration/support/testStore.js";
import {
  getKit,
  getKitSamples,
  updateKit,
  updateVoiceAlias,
  updateVoiceSampleMode,
  updateVoiceStereoMode,
  updateVoiceVolume,
} from "../../db/romperDbCoreORM.js";
import { KitService } from "../kitService.js";
import { ScanService } from "../scanService.js";

// What each method refuses before it reaches the database is in
// kitService.test.ts. These run against a real one.
describe("KitService with a real database", () => {
  const store = useTestStore();
  let kitService: KitService;

  beforeEach(() => {
    kitService = new KitService();
  });

  const readKit = (name: string) => getKit(store.dbDir, name).data;
  const readSamples = (name: string) => getKitSamples(store.dbDir, name).data;

  describe("[UC-14] createKit", () => {
    it("adds an empty, editable kit with four voices", () => {
      expect(kitService.createKit(store.settings, "Z99").success).toBe(true);

      const kit = readKit("Z99");
      expect(kit).toMatchObject({
        alias: null,
        bank_letter: "Z",
        editable: true,
        locked: false,
        name: "Z99",
        step_pattern: null,
      });
      expect(kit?.voices?.map((voice) => voice.voice_number)).toEqual([
        1, 2, 3, 4,
      ]);
    });

    it("refuses a slot that has a kit", () => {
      store.addKit("B1");

      expect(kitService.createKit(store.settings, "B1")).toEqual({
        error: "Kit already exists.",
        success: false,
      });
    });

    it("[UC-16] takes a slot whose kit was deleted", () => {
      kitService.createKit(store.settings, "I1");
      kitService.deleteKit(store.settings, "I1");

      expect(kitService.createKit(store.settings, "I1").success).toBe(true);
      expect(readKit("I1")?.voices).toHaveLength(4);
    });
  });

  describe("[UC-16] deleteKit", () => {
    it("deletes the kit and every sample in it, and no other kit's", () => {
      for (const name of ["A1", "B1"]) {
        store.addKit(name);
        for (const voice_number of [1, 2, 3, 4]) {
          store.addSample(name, { slot_number: 0, voice_number });
          store.addSample(name, { slot_number: 1, voice_number });
        }
      }

      expect(kitService.deleteKit(store.settings, "A1").success).toBe(true);

      expect(readKit("A1")).toBeNull();
      expect(readSamples("A1")).toHaveLength(0);
      expect(readKit("B1")?.voices).toHaveLength(4);
      expect(readSamples("B1")).toHaveLength(8);
    });

    it("refuses a kit that isn't there", () => {
      expect(kitService.deleteKit(store.settings, "Z1")).toEqual({
        error: "Kit not found.",
        success: false,
      });
    });
  });

  describe("[UC-16] getKitDeleteSummary", () => {
    it("counts the kit's samples and voices", () => {
      store.addKit("E1");
      store.addSample("E1", { voice_number: 1 });
      store.addSample("E1", { voice_number: 2 });

      expect(kitService.getKitDeleteSummary(store.settings, "E1")).toEqual({
        data: { kitName: "E1", locked: false, sampleCount: 2, voiceCount: 4 },
        success: true,
      });
    });

    it("says a kit is locked, and counts none for an empty one", () => {
      store.addKit("G1", { locked: true });

      expect(
        kitService.getKitDeleteSummary(store.settings, "G1").data,
      ).toMatchObject({ locked: true, sampleCount: 0 });
    });

    it("fails for a kit that isn't there", () => {
      const result = kitService.getKitDeleteSummary(store.settings, "Z9");

      expect(result.success).toBe(false);
    });
  });

  describe("[UC-15] copyKit", () => {
    it("copies every sample and leaves the original as it was", () => {
      store.addKit("A1", { alias: "Source" });
      store.addSample("A1", { filename: "kick.wav" });
      store.addSample("A1", {
        filename: "snare.wav",
        slot_number: 1,
        wav_bitrate: 24,
        wav_sample_rate: 48000,
      });
      store.addSample("A1", { filename: "hat.wav", voice_number: 2 });
      const original = readSamples("A1") ?? [];

      const copied = kitService.copyKit(store.settings, "A1", "B5");

      // [Q-01] The copy comes back with it, samples and all, so the
      // renderer adds it without reading every kit (#452)
      expect(copied.data?.name).toBe("B5");
      expect(copied.data?.samples).toHaveLength(3);
      expect(readKit("B5")).toMatchObject({
        alias: "Source",
        bank_letter: "B",
      });
      expect(readSamples("B5")).toEqual(
        original.map((sample) => ({
          ...sample,
          id: expect.any(Number),
          kit_name: "B5",
        })),
      );
      expect(readSamples("A1")).toEqual(original);
    });

    it("copies a kit with no samples", () => {
      store.addKit("C1");

      expect(kitService.copyKit(store.settings, "C1", "D2").success).toBe(true);
      expect(readSamples("D2")).toHaveLength(0);
    });

    it.each([
      { error: "Source kit does not exist.", kits: [] },
      { error: "Destination kit already exists.", kits: ["A1", "B1"] },
    ])("refuses: $error", ({ error, kits }) => {
      for (const name of kits) store.addKit(name);

      expect(kitService.copyKit(store.settings, "A1", "B1")).toEqual({
        error,
        success: false,
      });
    });

    it("preserves bpm, both sequences, voice settings, and sample gain on copy", () => {
      const db = store.dbDir;
      const sequences = {
        bpm: 140,
        sequence_order: "AAAB",
        slice_steps_b: [[null]],
        step_pattern: [
          [1, 0, 1, 0],
          [0, 1, 0, 1],
        ],
        step_pattern_b: [[84, 0, 0, 127]],
      } as const satisfies Parameters<typeof store.addKit>[1];
      store.addKit("E1", { ...sequences, locked: true });
      store.addSample("E1", {
        gain_db: -6,
        wav_bit_depth: 24,
        wav_channels: 1,
      });
      // Voice 3 takes voice 4, which is empty (#541)
      for (const result of [
        updateVoiceAlias(db, "E1", 1, "Kicks"),
        updateVoiceVolume(db, "E1", 2, 55),
        updateVoiceSampleMode(db, "E1", 3, "random"),
        updateVoiceStereoMode(db, "E1", 3, true),
        // Read-only only now: those edits need an editable kit
        updateKit(db, "E1", { editable: false }),
      ]) {
        expect(result.success, result.error).toBe(true);
      }

      expect(kitService.copyKit(store.settings, "E1", "F2").success).toBe(true);

      const copy = readKit("F2");
      expect(copy).toMatchObject({
        ...sequences,
        // The duplicate can be edited, whatever the original
        editable: true,
        is_favorite: false,
        locked: false,
        // The copy isn't on the card yet, so the next write adds it
        modified_since_sync: true,
      });
      expect(copy?.voices).toMatchObject([
        { voice_alias: "Kicks", voice_number: 1 },
        { voice_number: 2, voice_volume: 55 },
        { sample_mode: "random", stereo_mode: true, voice_number: 3 },
        { voice_number: 4 },
      ]);
      expect(readSamples("F2")).toMatchObject([
        { gain_db: -6, wav_bit_depth: 24, wav_channels: 1 },
      ]);
    });

    it("keeps the copy's samples when a rescan finds no folder for it", async () => {
      store.addKit("A1");
      store.addSample("A1");
      kitService.copyKit(store.settings, "A1", "B5");

      const rescan = await new ScanService().rescanKit(store.settings, "B5");

      expect(rescan.success).toBe(false);
      expect(rescan.error).toContain("Kit directory not found");
      expect(readSamples("B5")).toHaveLength(1);
    });
  });
});

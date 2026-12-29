import path from "node:path";
import { describe, expect, it } from "vitest";

import { useTestStore } from "../../../../../tests/integration/support/testStore.js";
import {
  addKit,
  deleteKit,
  getKit,
  getKitDeleteSummary,
  getKits,
  updateKit,
} from "../kitCrudOperations.js";

describe("Kit CRUD operations", () => {
  const store = useTestStore();
  const read = (name: string) => getKit(store.dbDir, name).data;

  describe("[UC-14] addKit", () => {
    it("adds a kit with its defaults and four voices", () => {
      expect(
        addKit(store.dbDir, { bank_letter: "A", name: "A1" }).success,
      ).toBe(true);

      const kit = read("A1");
      expect(kit).toMatchObject({
        bank_letter: "A",
        bpm: 120,
        editable: false,
        is_favorite: false,
        locked: false,
        modified_since_sync: false,
        name: "A1",
        sequence_order: "A",
        slice_steps: null,
        slice_steps_b: null,
        slicer_division: 16,
        step_pattern: null,
        step_pattern_b: null,
      });
      expect(kit?.voices?.map((v) => v.voice_number)).toEqual([1, 2, 3, 4]);
    });

    it("stores every field it's given", () => {
      const kit = {
        alias: "My Kit",
        bank_letter: "B",
        bpm: 140,
        editable: true,
        is_favorite: true,
        locked: true,
        name: "B3",
        step_pattern: [[1, 0, 1, 0]],
      };

      addKit(store.dbDir, kit);

      expect(read("B3")).toMatchObject(kit);
    });

    it("refuses a name that's taken", () => {
      store.addKit("A0");

      const result = addKit(store.dbDir, { bank_letter: "A", name: "A0" });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/UNIQUE constraint failed/);
    });

    it("fails without a database", () => {
      const result = addKit(path.join(store.dir, "nonexistent"), {
        name: "A0",
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain("does not exist");
    });
  });

  it("getKit returns null for a kit that isn't there", () => {
    expect(getKit(store.dbDir, "Z9")).toEqual({ data: null, success: true });
  });

  it("[UC-07] getKits returns no kits from an empty store", () => {
    expect(getKits(store.dbDir)).toEqual({ data: [], success: true });
  });

  it("[UC-07] getKit and getKits give each kit its own voices, and its samples in order", () => {
    store.addKit("A0");
    store.addKit("B0");
    store.addSample("A0", { filename: "v2s0", voice_number: 2 });
    store.addSample("A0", { filename: "v1s1", slot_number: 1 });
    store.addSample("A0", { filename: "v1s0" });

    const kits = getKits(store.dbDir).data!;

    expect(kits.map((kit) => kit.name)).toEqual(["A0", "B0"]);
    expect(kits.map((kit) => kit.samples?.map((s) => s.filename))).toEqual([
      ["v1s0", "v1s1", "v2s0"],
      [],
    ]);
    for (const kit of kits) {
      expect(kit.voices?.map((v) => [v.kit_name, v.voice_number])).toEqual(
        [1, 2, 3, 4].map((voice) => [kit.name, voice]),
      );
      expect(read(kit.name)).toMatchObject({
        samples: kit.samples,
        voices: kit.voices,
      });
    }
  });

  describe("updateKit", () => {
    it.each<[string, Parameters<typeof updateKit>[2]]>([
      ["[UC-30] bpm", { bpm: 160 }],
      [
        "[UC-17] several fields at once",
        { alias: "New", bpm: 90, editable: false, is_favorite: true },
      ],
      [
        "[UC-31] sequence B and the play order",
        {
          sequence_order: "AAAB",
          slice_steps_b: [[null]],
          step_pattern_b: [[84, 0, 0, 127]],
        },
      ],
      [
        "[UC-30] a step pattern",
        {
          step_pattern: [
            [1, 0],
            [0, 1],
          ],
        },
      ],
      ["[UC-30] no step pattern", { step_pattern: null }],
      [
        "[UC-33] the slicer's division and steps",
        {
          slice_steps: [
            [null, { length: 24, locked: true, random: false, start: 96 }],
          ],
          slicer_division: 32,
        },
      ],
    ])("stores %s, and leaves the rest", (_what, updates) => {
      store.addKit("A0", { alias: "Old", step_pattern: [[127]] });
      store.addKit("B0");
      const before = read("A0");
      const other = read("B0");

      expect(updateKit(store.dbDir, "A0", updates).success).toBe(true);

      expect(read("A0")).toEqual({ ...before, ...updates });
      expect(read("B0")).toEqual(other);
    });

    it("fails for a kit that isn't there", () => {
      expect(updateKit(store.dbDir, "Z9", { bpm: 120 })).toEqual({
        error: "Kit 'Z9' not found",
        success: false,
      });
    });
  });

  // The counts and what goes with a kit are in kitService.integration.test.ts
  it("[UC-16] getKitDeleteSummary and deleteKit fail for a kit that isn't there", () => {
    for (const result of [
      getKitDeleteSummary(store.dbDir, "Z9"),
      deleteKit(store.dbDir, "Z9"),
    ]) {
      expect(result.success).toBe(false);
      expect(result.error).toContain("not found");
    }
  });
});

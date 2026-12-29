import * as schema from "@romper/shared/db/schema.js";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { markKitsAsSynced } from "../../../../../tests/integration/support/storeEdits.js";
import { useTestStore } from "../../../../../tests/integration/support/testStore.js";
import { withDb } from "../../utils/dbUtilities.js";
import { getKit } from "../kitCrudOperations.js";
import {
  updateVoiceAlias,
  updateVoiceSampleMode,
  updateVoiceSliceSettings,
  updateVoiceStereoMode,
  updateVoiceVolume,
} from "../voiceCrudOperations.js";

describe("Voice CRUD operations", () => {
  const store = useTestStore();

  beforeEach(() => {
    store.addKit("A0");
    store.addKit("B0");
  });

  const voices = (kitName = "A0") => getKit(store.dbDir, kitName).data!.voices!;

  /** Every way to change a voice, and what it stores */
  const EDITS: [string, (voice: number) => unknown, object][] = [
    [
      "[UC-27] a name",
      (voice) => updateVoiceAlias(store.dbDir, "A0", voice, "Kick"),
      { voice_alias: "Kick" },
    ],
    [
      "[UC-32] a volume",
      (voice) => updateVoiceVolume(store.dbDir, "A0", voice, 75),
      { voice_volume: 75 },
    ],
    [
      "[UC-32] a sample mode",
      (voice) => updateVoiceSampleMode(store.dbDir, "A0", voice, "random"),
      { sample_mode: "random" },
    ],
    [
      "[UC-33] slice settings",
      (voice) =>
        updateVoiceSliceSettings(store.dbDir, "A0", voice, {
          enabled: true,
          maxLength: 4,
          rollAmount: 25,
          varyLength: true,
        }),
      {
        slice_enabled: true,
        slice_max_length: 4,
        slice_roll_amount: 25,
        slice_vary_length: true,
      },
    ],
  ];

  it("a new kit's voices have the default settings", () => {
    expect(voices()[0]).toMatchObject({
      sample_mode: "first",
      slice_enabled: false,
      slice_max_length: 2,
      slice_roll_amount: 100,
      slice_vary_length: false,
      stereo_mode: false,
      voice_alias: null,
      voice_volume: 100,
    });
  });

  it.each(EDITS)("stores %s for that voice alone", (_what, edit, stored) => {
    const before = voices();

    expect(edit(2)).toEqual({ success: true });

    expect(voices()).toEqual(
      before.map((v) => (v.voice_number === 2 ? { ...v, ...stored } : v)),
    );
    expect(voices("B0").every((v) => v.voice_alias === null)).toBe(true);
  });

  // #510: a kit has one row per voice, and the database itself refuses a
  // second one
  describe("[Q-02] one row per voice", () => {
    it.each(EDITS)(
      "[Q-07] stores %s for a voice whose row was missing (#472)",
      (_what, edit, stored) => {
        withDb(store.dbDir, (db) =>
          db
            .delete(schema.voices)
            .where(eq(schema.voices.kit_name, "A0"))
            .run(),
        );

        // Twice: the second finds the row the first made
        expect(edit(2)).toEqual({ success: true });
        expect(edit(2)).toEqual({ success: true });

        expect(voices()).toHaveLength(1);
        expect(voices()[0]).toMatchObject({ ...stored, voice_number: 2 });
      },
    );

    it("refuses a second row for the same voice", () => {
      const result = withDb(store.dbDir, (db) =>
        db
          .insert(schema.voices)
          .values({ kit_name: "A0", voice_number: 1 })
          .run(),
      );

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/UNIQUE constraint failed/);
    });
  });

  it("[UC-28] links and unlinks a voice, marking the kit modified each time", () => {
    // Unlinking changes the next write too: stereo files go out as mono
    for (const linked of [true, false]) {
      markKitsAsSynced(store.dbDir, ["A0"]);

      expect(updateVoiceStereoMode(store.dbDir, "A0", 1, linked).success).toBe(
        true,
      );

      expect(voices()[0].stereo_mode).toBe(linked);
      expect(getKit(store.dbDir, "A0").data?.modified_since_sync).toBe(true);
    }
  });

  it("[UC-33] changes only the slice settings it's given", () => {
    const before = voices()[0];

    updateVoiceSliceSettings(store.dbDir, "A0", 1, { enabled: true });
    expect(voices()[0]).toEqual({ ...before, slice_enabled: true });

    expect(updateVoiceSliceSettings(store.dbDir, "A0", 1, {}).success).toBe(
      true,
    );
    expect(voices()[0]).toEqual({ ...before, slice_enabled: true });
  });
});

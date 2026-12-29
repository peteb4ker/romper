import { beforeEach, describe, expect, it } from "vitest";

import { deleteSamples } from "../../../../../tests/integration/support/storeEdits.js";
import { useTestStore } from "../../../../../tests/integration/support/testStore.js";
import { addSample, getKitSamples } from "../sampleCrudOperations.js";

describe("Sample CRUD operations", () => {
  const store = useTestStore();

  beforeEach(() => {
    store.addKit("A0");
  });

  const samplesOf = (kitName: string) =>
    getKitSamples(store.dbDir, kitName).data!;

  /** What a kit holds, as "voice/slot filename", in order */
  const contents = (kitName = "A0") =>
    samplesOf(kitName)
      .map((s) => `${s.voice_number}/${s.slot_number} ${s.filename}`)
      .sort();

  describe("[UC-19] addSample", () => {
    it("stores the sample with its WAV metadata, and returns its id", () => {
      const sample = {
        filename: "hq.wav",
        kit_name: "A0",
        slot_number: 3,
        source_path: "/samples/hq.wav",
        voice_number: 2,
        wav_bit_depth: 24,
        wav_bitrate: 2304000,
        wav_channels: 2,
        wav_sample_rate: 48000,
      };

      const result = addSample(store.dbDir, sample);

      expect(samplesOf("A0")).toMatchObject([
        { ...sample, id: result.data!.sampleId },
      ]);
    });

    it("refuses a second sample in a slot, but not in another voice's", () => {
      const sample = {
        filename: "other.wav",
        kit_name: "A0",
        slot_number: 0,
        source_path: "/samples/other.wav",
      };
      store.addSample("A0", { filename: "kick.wav" });

      expect(
        addSample(store.dbDir, { ...sample, voice_number: 1 }).success,
      ).toBe(false);
      expect(
        addSample(store.dbDir, { ...sample, voice_number: 2 }).success,
      ).toBe(true);
      expect(contents()).toEqual(["1/0 kick.wav", "2/0 other.wav"]);
    });
  });

  it("getKitSamples returns only that kit's samples", () => {
    store.addKit("B0");
    store.addKit("C0");
    store.addSample("A0", { filename: "kick.wav" });
    store.addSample("B0", { filename: "snare.wav" });

    expect(contents("A0")).toEqual(["1/0 kick.wav"]);
    expect(getKitSamples(store.dbDir, "C0")).toEqual({
      data: [],
      success: true,
    });
  });

  // Deleting renumbers what's left, so each voice stays gapless (Q-02)
  describe("[UC-23] [Q-02] deleteSamples", () => {
    beforeEach(() => {
      for (const voice_number of [1, 2]) {
        for (const slot_number of [0, 1, 2]) {
          const filename = `v${voice_number}s${slot_number}`;
          store.addSample("A0", { filename, slot_number, voice_number });
        }
      }
      store.addKit("B0");
      store.addSample("B0", { filename: "other kit" });
    });

    const voice2 = ["2/0 v2s0", "2/1 v2s1", "2/2 v2s2"];

    it.each([
      { deleted: 6, filter: undefined, left: [] },
      { deleted: 3, filter: { voiceNumber: 1 }, left: voice2 },
      {
        deleted: 1,
        filter: { slotNumber: 1, voiceNumber: 1 },
        left: ["1/0 v1s0", "1/1 v1s2", ...voice2],
      },
      {
        deleted: 2,
        filter: { slotNumber: 0 },
        left: ["1/0 v1s1", "1/1 v1s2", "2/0 v2s1", "2/1 v2s2"],
      },
      {
        deleted: 0,
        filter: { voiceNumber: 3 },
        left: ["1/0 v1s0", "1/1 v1s1", "1/2 v1s2", ...voice2],
      },
    ])("with the filter $filter", ({ deleted, filter, left }) => {
      const result = deleteSamples(store.dbDir, "A0", filter);

      expect(result.data?.deletedSamples).toHaveLength(deleted);
      expect(contents()).toEqual(left);
      expect(contents("B0")).toEqual(["1/0 other kit"]);
    });
  });
});

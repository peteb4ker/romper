import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

import { useTestStore } from "../../../../tests/integration/support/testStore.js";
import { writeWavFile } from "../../../../tests/utils/wavFiles.js";
import {
  getKitSamples,
  updateVoiceStereoMode,
} from "../../db/romperDbCoreORM.js";
import { SampleService } from "../sampleService.js";

// Real files and a real database. What each argument is checked for is in
// sampleValidator.test.ts, and which edits mark the kit modified is in
// modified-flag.integration.test.ts.
describe("SampleService with a real store", () => {
  const store = useTestStore();
  let service: SampleService;

  beforeEach(() => {
    service = new SampleService();
    store.addKit("A1");
  });

  /** Write a WAV file and put it in a slot. Returns the file's path. */
  function addFile(name: string, voice = 1, slot = 0): string {
    const file = writeWavFile(path.join(store.dir, "wavs", name));
    const result = service.addSampleToSlot(
      store.settings,
      "A1",
      voice,
      slot,
      file,
    );
    expect(result.error).toBeUndefined();
    return file;
  }

  /** What the kit holds, as "voice/slot filename", in order */
  const contents = () =>
    getKitSamples(store.dbDir, "A1")
      .data!.map((s) => `${s.voice_number}/${s.slot_number} ${s.filename}`)
      .sort();

  const remove = (voice: number, slot: number) =>
    service.deleteSampleFromSlot(store.settings, "A1", voice, slot);

  const move = (from: [number, number], to: [number, number]) =>
    service.moveSampleInKit(store.settings, "A1", ...from, ...to, "insert");

  describe("[UC-19] addSampleToSlot", () => {
    it("stores a reference to the file in the slot it's added to", () => {
      const kick = addFile("kick.wav", 1, 0);
      addFile("snare.wav", 1, 1);
      addFile("hat.wav", 2, 0);

      expect(contents()).toEqual([
        "1/0 kick.wav",
        "1/1 snare.wav",
        "2/0 hat.wav",
      ]);
      expect(getKitSamples(store.dbDir, "A1").data![0].source_path).toBe(kick);
    });

    it("refuses a file that isn't there, and stores nothing", () => {
      const result = service.addSampleToSlot(
        store.settings,
        "A1",
        1,
        0,
        "/nonexistent/file.wav",
      );

      expect(result).toEqual({
        error: "Sample file not found",
        success: false,
      });
      expect(contents()).toEqual([]);
    });
  });

  describe("[UC-23] deleteSampleFromSlot", () => {
    it("closes the gap in that voice and leaves the others alone", () => {
      ["s0.wav", "s1.wav", "s2.wav"].forEach((name, slot) =>
        addFile(name, 1, slot),
      );
      addFile("other.wav", 2, 0);

      const result = remove(1, 1);

      expect(result.data?.deletedSamples.map((s) => s.filename)).toEqual([
        "s1.wav",
      ]);
      expect(contents()).toEqual(["1/0 s0.wav", "1/1 s2.wav", "2/0 other.wav"]);
    });

    it("fails on an empty slot", () => {
      const result = remove(1, 0);

      expect(result.success).toBe(false);
      expect(result.error).toContain("No sample found");
    });
  });

  // Every way a move shifts the slots around it is in
  // dragDropOperations.integration.test.ts
  describe("[UC-21] moveSampleInKit", () => {
    it("moves a sample to another voice", () => {
      addFile("kick.wav");

      expect(move([1, 0], [2, 0]).data?.movedSample.filename).toBe("kick.wav");
      expect(contents()).toEqual(["2/0 kick.wav"]);
    });

    it("reorders a voice", () => {
      addFile("s0.wav", 1, 0);
      addFile("s1.wav", 1, 1);

      expect(move([1, 0], [1, 1]).success).toBe(true);
      expect(contents()).toEqual(["1/0 s1.wav", "1/1 s0.wav"]);
    });

    it("fails when the source slot is empty", () => {
      const result = move([1, 0], [2, 0]);

      expect(result.success).toBe(false);
      expect(result.error).toContain("No sample found");
    });
  });

  it("[UC-28] adds and moves nothing onto the right channel of a linked pair", () => {
    addFile("pad.wav");
    updateVoiceStereoMode(store.dbDir, "A1", 1, true);

    const file = writeWavFile(path.join(store.dir, "right.wav"));
    for (const result of [
      service.addSampleToSlot(store.settings, "A1", 2, 0, file),
      move([1, 0], [2, 0]),
    ]) {
      expect(result.success).toBe(false);
      expect(result.error).toContain("Voice 2 is linked to voice 1");
    }
    expect(contents()).toEqual(["1/0 pad.wav"]);
  });

  describe("[UC-29] getSampleAudioBuffer", () => {
    const load = (knownVersion?: string) =>
      service.getSampleAudioBuffer(store.settings, "A1", 1, 0, knownVersion);

    it("returns the file's bytes and names its version", async () => {
      const file = addFile("kick.wav");

      const { data } = await load();

      expect(data?.bytes?.byteLength).toBe(fs.statSync(file).size);
      expect(data?.version).toContain(file);
    });

    it("returns null for an empty slot", async () => {
      expect(await load()).toEqual({ data: null, success: true });
    });

    it("fails when the source file is gone", async () => {
      fs.unlinkSync(addFile("temporary.wav"));

      const result = await load();

      expect(result.success).toBe(false);
      expect(result.error).toContain("Failed to read sample audio");
    });

    describe("[Q-01] with the version the renderer holds (#478)", () => {
      it("sends no bytes while the file is unchanged", async () => {
        addFile("kick.wav");
        const version = (await load()).data?.version;

        expect(await load(version)).toEqual({
          data: { bytes: null, version },
          success: true,
        });
      });

      it("sends the file again when it's rewritten in place", async () => {
        const file = addFile("kick.wav");
        const first = await load();

        // Edited in another app: same path, other contents
        fs.appendFileSync(file, Buffer.alloc(64));
        const again = await load(first.data?.version);

        expect(again.data?.version).not.toBe(first.data?.version);
        expect(again.data?.bytes?.byteLength).toBe(fs.statSync(file).size);
      });

      it("sends the new file when another takes the slot", async () => {
        addFile("kick.wav", 1, 0);
        const snare = addFile("snare.wav", 1, 1);
        const first = await load();

        // Deleting the kick moves the snare up into slot 0
        remove(1, 0);
        const again = await load(first.data?.version);

        expect(again.data?.version).toContain(snare);
        expect(again.data?.bytes).toBeInstanceOf(ArrayBuffer);
      });
    });
  });
});

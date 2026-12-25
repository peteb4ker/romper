import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
}));

import {
  addKit,
  getKitSamples,
} from "../../electron/main/db/romperDbCoreORM.js";
import { sampleService } from "../../electron/main/services/sampleService.js";
import { syncService } from "../../electron/main/services/syncService.js";
import { createStoreDb } from "./support/storeDb.js";
import { createTempStore, removeTempStore } from "./support/tempStore.js";

const FIXTURES = path.resolve("tests/fixtures/formats");
const FILES = ["mono.wav", "stereo.aiff", "stereo.flac", "stereo.mp3"];

/** What the header of a plain 44-byte-header WAV says */
function wavHeader(file: string) {
  const bytes = fs.readFileSync(file);
  return {
    bits: bytes.readUInt16LE(34),
    channels: bytes.readUInt16LE(22),
    frames: bytes.readUInt32LE(40) / bytes.readUInt16LE(32),
    rate: bytes.readUInt32LE(24),
    riff: bytes.toString("latin1", 0, 4),
  };
}

describe("[UC-19] [UC-34] AIFF, FLAC and MP3 samples", () => {
  let tempDir: string;
  let dbDir: string;
  let sdCardPath: string;
  let settings: { localStorePath: string };
  let sources: string[];

  beforeEach(() => {
    tempDir = createTempStore("sync-sample-formats-");
    const localStorePath = path.join(tempDir, "store");
    dbDir = path.join(localStorePath, ".romperdb");
    sdCardPath = path.join(tempDir, "card");
    fs.mkdirSync(sdCardPath, { recursive: true });
    fs.mkdirSync(localStorePath, { recursive: true });
    createStoreDb(dbDir);
    settings = { localStorePath };
    addKit(dbDir, { bank_letter: "A", editable: true, name: "A0" });
    sources = FILES.map((name) => {
      const file = path.join(tempDir, name);
      fs.copyFileSync(path.join(FIXTURES, name), file);
      return file;
    });
    sources.forEach((source, slot) => {
      const added = sampleService.addSampleToSlot(
        settings,
        "A0",
        1,
        slot,
        source,
      );
      expect(added.error).toBeUndefined();
    });
  });

  afterEach(() => removeTempStore(tempDir));

  it("goes on the card as WAVs the Rample plays, and leaves the originals alone", async () => {
    const before = sources.map((source) => fs.readFileSync(source));

    const plan = await syncService.generateChangeSummary(settings, sdCardPath);
    expect(plan.error).toBeUndefined();
    const written = await syncService.startKitSync(settings, { sdCardPath });
    expect(written.error).toBeUndefined();

    const kit = path.join(sdCardPath, "A0");
    expect(fs.readdirSync(kit).sort()).toEqual([
      "1-01 mono.wav",
      "1-02 stereo.wav",
      "1-03 stereo.wav",
      "1-04 stereo.wav",
    ]);
    // The WAV is copied as it is; the others are converted
    for (const name of fs.readdirSync(kit).slice(1)) {
      expect(wavHeader(path.join(kit, name))).toEqual({
        bits: 16,
        channels: 1,
        frames: 8820,
        rate: 44100,
        riff: "RIFF",
      });
    }
    // The lossless ones are the same sound, to the byte
    expect(
      fs
        .readFileSync(path.join(kit, "1-02 stereo.wav"))
        .equals(fs.readFileSync(path.join(kit, "1-03 stereo.wav"))),
    ).toBe(true);
    sources.forEach((source, i) =>
      expect(fs.readFileSync(source).equals(before[i])).toBe(true),
    );
  });

  it("doesn't write them again when nothing has changed", async () => {
    await syncService.startKitSync(settings, { sdCardPath });
    const files = fs
      .readdirSync(path.join(sdCardPath, "A0"))
      .map((name) => path.join(sdCardPath, "A0", name));
    const past = new Date("2026-01-02T03:04:06Z");
    for (const file of files) fs.utimesSync(file, past, past);

    await syncService.startKitSync(settings, { sdCardPath });
    for (const file of files) expect(fs.statSync(file).mtime).toEqual(past);
  });

  it("plays each as a WAV at its own rate and channels", async () => {
    for (const [slot, channels] of [
      [1, 2],
      [2, 2],
      [3, 2],
    ]) {
      const audio = await sampleService.getSampleAudioBuffer(
        settings,
        "A0",
        1,
        slot,
      );
      expect(audio.error).toBeUndefined();
      const file = path.join(tempDir, `heard-${slot}.wav`);
      fs.writeFileSync(file, Buffer.from(audio.data!.bytes!));
      expect(wavHeader(file)).toMatchObject({
        channels,
        frames: 9600,
        rate: 48000,
      });
    }
  });

  it("stores each file's format", () => {
    const rows = getKitSamples(dbDir, "A0").data ?? [];
    expect(rows.map((r) => [r.filename, r.wav_format_tag, r.wav_bit_depth]))
      // prettier-ignore
      .toEqual([
        ["mono.wav", 1, 16],
        ["stereo.aiff", 0x41494646, 24],
        ["stereo.flac", 0xf1ac, 24],
        ["stereo.mp3", 0x55, null],
      ]);
  });

  it("refuses a file that only has the extension", () => {
    const fake = path.join(tempDir, "fake.mp3");
    fs.writeFileSync(fake, "not audio");
    const added = sampleService.addSampleToSlot(settings, "A0", 2, 0, fake);
    expect(added.success).toBe(false);
    expect(added.error).toContain("Not an MP3 file");
  });
});

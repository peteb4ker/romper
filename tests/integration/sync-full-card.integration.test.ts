import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
}));

import {
  addKit,
  addSample,
  updateBank,
  updateSampleGain,
} from "../../electron/main/db/romperDbCoreORM.js";
import { closeAllDbConnections } from "../../electron/main/db/utils/dbConnections.js";
import { syncService } from "../../electron/main/services/syncService.js";
import { encodeTestWav, sine } from "../validation/support/wav.js";
import { createStoreDb } from "./support/storeDb.js";

const WAV = Buffer.from(
  encodeTestWav([sine(220, 0.2, 44100)], {
    bitDepth: 16,
    encoding: "pcm",
    sampleRate: 44100,
  }),
);

/** Bytes in the files under a folder */
function sizeOf(folder: string): number {
  return fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .reduce(
      (sum, entry) =>
        sum + fs.statSync(path.join(entry.parentPath, entry.name)).size,
      0,
    );
}

// Samples get new file names when a kit is reordered, and old files used to
// go only once every new one was written: a card without room for both could
// never take the kit, however often you tried.
describe("[UC-34] [Q-04] Writing to a nearly full card", () => {
  let tempDir: string;
  let dbDir: string;
  let card: string;
  let settings: { localStorePath: string };
  const NEW_FILES = ["1-01 kick.wav", "1-02 snare.wav"];
  const OLD_FILES = ["1-01 snare.wav", "1-02 kick.wav"];
  const kitFolder = () => fs.readdirSync(path.join(card, "A0")).sort();

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sync-full-card-"));
    const store = path.join(tempDir, "store");
    dbDir = path.join(store, ".romperdb");
    card = path.join(tempDir, "mnt", "RAMPLE");
    fs.mkdirSync(path.join(store, "A0"), { recursive: true });
    fs.mkdirSync(path.join(card, "A0"), { recursive: true });
    createStoreDb(dbDir);
    settings = { localStorePath: store };
    addKit(dbDir, {
      alias: null,
      bank_letter: "A",
      editable: true,
      locked: false,
      modified_since_sync: true,
      name: "A0",
      step_pattern: null,
    });
    for (const [slot, filename] of ["kick.wav", "snare.wav"].entries()) {
      const file = path.join(store, "A0", filename);
      fs.writeFileSync(file, WAV);
      addSample(dbDir, {
        filename,
        kit_name: "A0",
        slot_number: slot,
        source_path: file,
        voice_number: 1,
      });
    }
    // The card has the kit as it was before the two were swapped
    for (const name of OLD_FILES) {
      fs.writeFileSync(path.join(card, "A0", name), WAV);
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    closeAllDbConnections();
    fs.rmSync(tempDir, { force: true, recursive: true });
  });

  /** Fail each copy to the card that wouldn't fit in `capacity` bytes */
  function limitCard(capacity: number, code = "ENOSPC") {
    const copyFile = fs.promises.copyFile.bind(fs.promises);
    vi.spyOn(fs.promises, "copyFile").mockImplementation(
      async (source, target, mode) => {
        const { size } = await fs.promises.stat(source);
        if (String(target).startsWith(card) && sizeOf(card) + size > capacity) {
          throw Object.assign(new Error(`${code}: write failed`), { code });
        }
        return copyFile(source, target, mode);
      },
    );
  }

  /** Write what the summary lists, as the panel does */
  async function write() {
    const summary = await syncService.generateChangeSummary(settings, card);
    const reviewedRemovals = summary.data?.removals ?? [];
    expect([...reviewedRemovals].sort()).toEqual(
      OLD_FILES.map((name) => path.join("A0", name)),
    );
    return syncService.startKitSync(settings, {
      confirmedTarget: true,
      reviewedRemovals,
      sdCardPath: card,
    });
  }

  it("makes room by removing the old files first", async () => {
    limitCard(WAV.length * 2);

    const result = await write();

    expect(result.data).toMatchObject({ cancelled: false, syncedFiles: 2 });
    expect(kitFolder()).toEqual(NEW_FILES);
  });

  it("makes room for a converted sample too", async () => {
    // A gain is baked in, so both are converted rather than copied
    for (const slot of [0, 1]) {
      expect(updateSampleGain(dbDir, "A0", 1, slot, -6).success).toBe(true);
    }
    const writeFile = fs.promises.writeFile.bind(fs.promises);
    vi.spyOn(fs.promises, "writeFile").mockImplementation(
      async (target, data, options) => {
        const { length } = data as Uint8Array;
        if (sizeOf(card) + length > WAV.length * 2) {
          throw Object.assign(new Error("ENOSPC: write failed"), {
            code: "ENOSPC",
          });
        }
        return writeFile(target, data, options);
      },
    );

    const result = await write();

    expect(result.data).toMatchObject({ cancelled: false, syncedFiles: 2 });
    expect(kitFolder()).toEqual(NEW_FILES);
  });

  it("fails when the card has no room even then", async () => {
    limitCard(WAV.length);

    const result = await write();

    expect(result.success).toBe(false);
    expect(result.error).toContain("Insufficient disk space");
    expect(kitFolder()).toEqual(["1-01 kick.wav"]);
  });

  it("removes nothing when a file fails for another reason", async () => {
    limitCard(0, "EIO");

    const result = await write();

    expect(result.success).toBe(false);
    expect(kitFolder()).toEqual(OLD_FILES);
  });

  it("stops when Cancel is pressed while it makes room", async () => {
    limitCard(WAV.length * 2);
    const rm = fs.promises.rm.bind(fs.promises);
    vi.spyOn(fs.promises, "rm").mockImplementation(async (target, options) => {
      if (OLD_FILES.includes(path.basename(String(target)))) {
        syncService.cancelSync();
      }
      return rm(target, options);
    });

    const result = await write();

    expect(result.data).toMatchObject({ cancelled: true, syncedFiles: 0 });
    expect(kitFolder()).toHaveLength(1);
  });

  it("makes room for a bank's name file too", async () => {
    updateBank(dbDir, "A", { artist: "Drums" });
    const writeFile = fs.promises.writeFile.bind(fs.promises);
    vi.spyOn(fs.promises, "writeFile").mockImplementation(
      async (target, data, options) => {
        if (
          String(target).endsWith(".rtf") &&
          kitFolder().includes(OLD_FILES[0])
        ) {
          throw Object.assign(new Error("ENOSPC: write failed"), {
            code: "ENOSPC",
          });
        }
        return writeFile(target, data, options);
      },
    );

    const result = await write();

    expect(result.success).toBe(true);
    expect(kitFolder()).toEqual(NEW_FILES);
    expect(fs.existsSync(path.join(card, "A - Drums.rtf"))).toBe(true);
  });
});

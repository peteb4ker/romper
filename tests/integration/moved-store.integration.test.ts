import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
}));

import {
  addSample,
  closeAllDbConnections,
  getKit,
  getKitSamples,
  updateKit,
  updateSampleSourceStatusTx,
  withDbTransaction,
} from "../../electron/main/db/romperDbCoreORM.js";
import { LocalStoreSetupService } from "../../electron/main/services/localStoreSetupService.js";
import {
  movedStoreService,
  repointMovedSamples,
} from "../../electron/main/services/movedStoreService.js";
import { scanService } from "../../electron/main/services/scanService.js";
import { encodeWav } from "../../electron/main/wavCodec.js";
import { createTempStore, removeTempStore } from "./support/tempStore.js";

const wav = (frames: number) =>
  encodeWav([new Float32Array(frames).fill(0.1)], 44100, 16);

describe("[UC-01] [Q-02] A library folder that was moved or renamed", () => {
  let tmp: string;
  let store: string;
  let moved: string;

  const db = (folder: string) => path.join(folder, ".romperdb");
  const rows = (folder: string) => {
    const result = getKitSamples(db(folder), "A0");
    return (result.data ?? []).map((row) => ({
      at: `${row.voice_number}.${row.slot_number}`,
      path: row.source_path,
      status: row.source_status,
    }));
  };
  const move = () => {
    closeAllDbConnections();
    fs.renameSync(store, moved);
  };

  beforeEach(() => {
    tmp = createTempStore("romper-moved-store-");
    store = path.join(tmp, "store");
    moved = path.join(tmp, "renamed");
    fs.mkdirSync(path.join(store, "A0"), { recursive: true });
    fs.writeFileSync(path.join(store, "A0", "1 KICK.wav"), wav(4410));
    fs.writeFileSync(path.join(store, "A0", "2 SNARE.wav"), wav(5000));
    const setup = new LocalStoreSetupService();
    expect(setup.createSetupDatabase(db(store)).success).toBe(true);
    expect(setup.importSetupKit(db(store), "A0").success).toBe(true);
    setup.markSetupComplete(store);
  });

  afterEach(() => removeTempStore(tmp));

  it("follows the samples, so nothing is missing and a scan adds nothing", async () => {
    move();
    await movedStoreService.follow(moved, db(moved));

    expect(rows(moved)).toEqual([
      {
        at: "1.0",
        path: path.join(moved, "A0", "1 KICK.wav"),
        status: "readable",
      },
      {
        at: "2.0",
        path: path.join(moved, "A0", "2 SNARE.wav"),
        status: "readable",
      },
    ]);
    // The samples are the same, so there's nothing to write to the card
    expect(getKit(db(moved), "A0").data?.modified_since_sync).toBe(false);
    const settings = { localStorePath: moved };
    const scan = await scanService.rescanKit(settings, "A0");
    expect(scan.data).toMatchObject({ addedSamples: 0, missingSamples: [] });
  });

  it("follows samples already marked missing, and checks them again", async () => {
    move();
    await scanService.checkKitSampleFiles({ localStorePath: moved }, "A0");
    expect(rows(moved).map((row) => row.status)).toEqual([
      "missing",
      "missing",
    ]);

    expect(await repointMovedSamples(moved, db(moved))).toBe(2);
    expect(rows(moved).map((row) => row.status)).toEqual([null, null]);
    await scanService.checkKitSampleFiles({ localStorePath: moved }, "A0");
    expect(rows(moved).map((row) => row.status)).toEqual([
      "readable",
      "readable",
    ]);
  });

  it("follows a library that came from Windows", async () => {
    const result = withDbTransaction(db(store), (tx) => {
      const [kick] = getKitSamples(db(store), "A0").data ?? [];
      updateSampleSourceStatusTx(tx, kick.id, {
        source_path: String.raw`C:\Users\me\Romper\A0\1 KICK.wav`,
      } as never);
    });
    expect(result.success).toBe(true);
    expect(await repointMovedSamples(store, db(store))).toBe(1);
    expect(rows(store)[0].path).toBe(path.join(store, "A0", "1 KICK.wav"));
  });

  it("leaves samples from other folders, files of another size, and a copied library", async () => {
    const outside = path.join(tmp, "Sounds", "3 HAT.wav");
    fs.mkdirSync(path.dirname(outside));
    fs.writeFileSync(outside, wav(3000));
    updateKit(db(store), "A0", { editable: true });
    const added = addSample(db(store), {
      filename: "3 HAT.wav",
      kit_name: "A0",
      slot_number: 0,
      source_path: outside,
      voice_number: 3,
    });
    expect(added.success).toBe(true);

    // The old folder is still there: its files are still the samples
    closeAllDbConnections();
    fs.cpSync(store, moved, { recursive: true });
    expect(await repointMovedSamples(moved, db(moved))).toBe(0);

    fs.rmSync(path.join(store, "A0"), { recursive: true });
    fs.rmSync(outside);
    fs.writeFileSync(path.join(moved, "A0", "1 KICK.wav"), wav(9999));
    expect(await repointMovedSamples(moved, db(moved))).toBe(1);
    expect(rows(moved).map((row) => row.path)).toEqual([
      path.join(store, "A0", "1 KICK.wav"),
      path.join(moved, "A0", "2 SNARE.wav"),
      outside,
    ]);
  });

  it("leaves a sample whose file a scan has already added again", async () => {
    move();
    const settings = { localStorePath: moved };
    await scanService.rescanKit(settings, "A0");
    expect(rows(moved)).toHaveLength(4);
    expect(await repointMovedSamples(moved, db(moved))).toBe(0);
    expect(rows(moved)).toHaveLength(4);
  });
});

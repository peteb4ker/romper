import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
}));

import {
  copyKit,
  getKit,
  updateKit,
} from "../../electron/main/db/romperDbCoreORM.js";
import { LocalStoreSetupService } from "../../electron/main/services/localStoreSetupService.js";
import { sampleService } from "../../electron/main/services/sampleService.js";
import { scanService } from "../../electron/main/services/scanService.js";
import {
  StoreCheckService,
  storeCheckSettings,
} from "../../electron/main/services/storeCheckService.js";
import { encodeWav } from "../../electron/main/wavCodec.js";
import { createTempStore, removeTempStore } from "./support/tempStore.js";

const wav = encodeWav([new Float32Array(4410).fill(0.1)], 44100, 16);

describe("[UC-13] [UC-23] A deleted sample stays deleted once its kit is locked", () => {
  let store: string;
  let dbDir: string;
  let settings: { localStorePath: string };
  const saved = { ...storeCheckSettings };

  const files = (kit = "A0") =>
    (getKit(dbDir, kit).data?.samples ?? []).map((s) => s.filename).sort();

  beforeEach(() => {
    store = createTempStore("romper-removed-files-");
    dbDir = path.join(store, ".romperdb");
    settings = { localStorePath: store };
    fs.mkdirSync(path.join(store, "A0"));
    for (const name of ["1 KICK A.wav", "1 KICK B.wav", "2 SNARE.wav"]) {
      fs.writeFileSync(path.join(store, "A0", name), wav);
    }
    const setup = new LocalStoreSetupService();
    expect(setup.createSetupDatabase(dbDir).success).toBe(true);
    expect(setup.importSetupKit(dbDir, "A0").success).toBe(true);
    setup.markSetupComplete(store);

    updateKit(dbDir, "A0", { editable: true });
    expect(
      sampleService.deleteSampleFromSlot(settings, "A0", 1, 0).success,
    ).toBe(true);
  });

  afterEach(() => {
    Object.assign(storeCheckSettings, saved);
    removeTempStore(store);
  });

  it("a scan leaves it out, and still adds a file that's new", async () => {
    updateKit(dbDir, "A0", { editable: false });
    fs.writeFileSync(path.join(store, "A0", "3 HAT.wav"), wav);

    const scan = await scanService.rescanKit(settings, "A0");

    expect(scan.data?.addedSamples).toBe(1);
    expect(files()).toEqual(["1 KICK B.wav", "2 SNARE.wav", "3 HAT.wav"]);
  });

  it("the store check doesn't report its file", async () => {
    updateKit(dbDir, "A0", { editable: false });
    Object.assign(storeCheckSettings, {
      pollMs: 1,
      quietMs: 0,
      startupQuietMs: 0,
    });
    const check = new StoreCheckService();
    check.start(store);
    await vi.waitFor(() =>
      expect(check.getStatus().lastCompletedAt).toBeTruthy(),
    );
    expect(check.getStatus().kits).toEqual([]);
    check.cancel();
  });

  it("a copy of the kit starts with no removed files", () => {
    expect(copyKit(dbDir, "A0", "A1").success).toBe(true);
    expect(getKit(dbDir, "A1").data?.removed_files).toBeNull();
  });
});

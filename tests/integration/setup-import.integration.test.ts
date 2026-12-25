import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  BrowserWindow: {
    getAllWindows: vi.fn(() => []),
  },
}));

import { getAllBanks, getKit } from "../../electron/main/db/romperDbCoreORM.js";
import { LocalStoreSetupService } from "../../electron/main/services/localStoreSetupService.js";
import { encodeTestWav, sine } from "../validation/support/wav.js";
import { createTempStore, removeTempStore } from "./support/tempStore.js";

// Setup imports each kit in main: samples (12 per voice, in card
// order), WAV metadata and voice names, in one transaction per kit. Only
// into the store this setup created, and only folders named like kits.

function writeWav(file: string, channels: 1 | 2, sampleRate = 44100) {
  const tone = sine(220, 0.05, sampleRate);
  fs.writeFileSync(
    file,
    encodeTestWav(channels === 1 ? [tone] : [tone, tone], {
      bitDepth: 16,
      encoding: "pcm",
      sampleRate,
    }),
  );
}

describe("[UC-01] [UC-02] Setup imports kits in main", () => {
  let store: string;
  let dbDir: string;
  let setup: LocalStoreSetupService;

  beforeEach(() => {
    store = createTempStore("setup-import-");
    dbDir = path.join(store, ".romperdb");
    setup = new LocalStoreSetupService();
    expect(setup.createSetupDatabase(dbDir).success).toBe(true);

    const kit = path.join(store, "A0");
    fs.mkdirSync(kit);
    // 13 kicks: one more than voice 1's 12 slots
    for (let i = 1; i <= 13; i++) {
      writeWav(path.join(kit, `1 KICK ${String(i).padStart(2, "0")}.wav`), 1);
    }
    writeWav(path.join(kit, "2 SNARE.wav"), 2, 48000);
    // Not samples: macOS metadata and a file with no voice prefix
    fs.writeFileSync(path.join(kit, "._1 KICK 01.wav"), "metadata");
    writeWav(path.join(kit, "loop.wav"), 1);
  });

  afterEach(() => {
    removeTempStore(store);
  });

  it("imports samples in card order, with WAV metadata and voice names", () => {
    const result = setup.importSetupKit(dbDir, "A0");

    expect(result.success).toBe(true);
    expect(result.data?.skippedFiles).toEqual([
      { filename: "1 KICK 13.wav", reason: "voice_full", voiceNumber: 1 },
    ]);

    const kit = getKit(dbDir, "A0").data;
    expect(kit?.editable).toBe(false);
    expect(kit?.modified_since_sync).toBe(false);

    const samples = kit?.samples ?? [];
    const voice1 = samples
      .filter((s) => s.voice_number === 1)
      .sort((a, b) => a.slot_number - b.slot_number);
    expect(voice1.map((s) => s.filename)).toEqual(
      Array.from(
        { length: 12 },
        (_, i) => `1 KICK ${String(i + 1).padStart(2, "0")}.wav`,
      ),
    );
    expect(voice1.map((s) => s.slot_number)).toEqual(
      Array.from({ length: 12 }, (_, i) => i),
    );
    expect(voice1[0].source_path).toBe(path.join(store, "A0", "1 KICK 01.wav"));

    const snare = samples.find((s) => s.voice_number === 2);
    expect(snare).toMatchObject({
      filename: "2 SNARE.wav",
      wav_bit_depth: 16,
      wav_channels: 2,
      wav_sample_rate: 48000,
    });
    expect(samples).toHaveLength(13);

    const names = Object.fromEntries(
      (kit?.voices ?? []).map((v) => [v.voice_number, v.voice_alias]),
    );
    expect(names[1]).toMatch(/kick/i);
    expect(names[2]).toMatch(/snare/i);
  });

  it("refuses a store this setup didn't create", () => {
    const other = new LocalStoreSetupService();
    const result = other.importSetupKit(dbDir, "A0");
    expect(result.success).toBe(false);
    expect(getKit(dbDir, "A0").data).toBeFalsy();
  });

  it.each(["../A0", "Drums", "a0", "A100"])(
    "refuses %s, which isn't a kit folder name",
    (name) => {
      const result = setup.importSetupKit(dbDir, name);
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Not a kit folder name/);
    },
  );

  it("reports a kit folder it can't read", () => {
    const result = setup.importSetupKit(dbDir, "B1");
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Can't read kit folder/);
  });
});

// #564: setup from a card copied only its kit folders, so its bank names
// never reached the store, and the first write removed them from the card.
// Setup now reads the card's bank name files into banks.artist.
describe("[UC-01] [UC-12] Setup imports the card's bank names (#564)", () => {
  let store: string;
  let card: string;
  let dbDir: string;
  let setup: LocalStoreSetupService;

  const bankNames = () =>
    Object.fromEntries(
      (getAllBanks(dbDir).data ?? [])
        .filter((bank) => bank.artist)
        .map((bank) => [bank.letter, [bank.artist, bank.rtf_filename]]),
    );

  beforeEach(() => {
    store = createTempStore("setup-banks-");
    card = createTempStore("setup-banks-card-");
    dbDir = path.join(store, ".romperdb");
    setup = new LocalStoreSetupService();
    expect(setup.createSetupDatabase(dbDir).success).toBe(true);
    fs.mkdirSync(path.join(store, "A0"));
    writeWav(path.join(store, "A0", "1 KICK.wav"), 1);
    expect(setup.importSetupKit(dbDir, "A0").success).toBe(true);
  });

  afterEach(() => {
    removeTempStore(store);
    removeTempStore(card);
  });

  it("names each bank from its file, flags no kit and copies no file", async () => {
    fs.writeFileSync(path.join(card, "A - ALWIS.rtf"), String.raw`{\rtf1}`);
    fs.writeFileSync(path.join(card, "c - Lower Case.rtf"), "");
    // Not bank name files: a folder, no letter, no " - ", another extension
    fs.mkdirSync(path.join(card, "D - Folder.rtf"));
    fs.writeFileSync(path.join(card, "AB - Two.rtf"), "");
    fs.writeFileSync(path.join(card, "E-Dash.rtf"), "");
    fs.writeFileSync(path.join(card, "F - Text.txt"), "");

    const result = await setup.importSetupBankNames(dbDir, card);

    expect(result).toEqual({ data: { importedBanks: 2 }, success: true });
    expect(bankNames()).toEqual({
      A: ["ALWIS", "A - ALWIS.rtf"],
      C: ["Lower Case", "C - Lower Case.rtf"],
    });
    // A scan, not an edit: the card already has these names
    expect(getKit(dbDir, "A0").data?.modified_since_sync).toBe(false);
    // The table owns the names; the store gets no copies of the files
    expect(fs.readdirSync(store).filter((f) => f.endsWith(".rtf"))).toEqual([]);
  });

  // #567: the factory archive's bank name files are extracted into the
  // store, and setup reads them once from there
  it("[UC-02] names the banks from the factory archive's files in the store", async () => {
    const archiveRtf = String.raw`{\rtf1\ansi ALWIS}`;
    fs.writeFileSync(path.join(store, "A - ALWIS.rtf"), archiveRtf);
    // A bank with no kits
    fs.writeFileSync(path.join(store, "D - RICHARD DEVINE.rtf"), archiveRtf);

    const result = await setup.importSetupBankNames(dbDir, store);

    expect(result).toEqual({ data: { importedBanks: 2 }, success: true });
    expect(bankNames()).toEqual({
      A: ["ALWIS", "A - ALWIS.rtf"],
      D: ["RICHARD DEVINE", "D - RICHARD DEVINE.rtf"],
    });
    expect(getKit(dbDir, "A0").data?.modified_since_sync).toBe(false);
    // The extracted files are left as they are
    expect(fs.readFileSync(path.join(store, "A - ALWIS.rtf"), "utf8")).toBe(
      archiveRtf,
    );
  });

  it("keeps the first file by name when a card has two for one letter", async () => {
    fs.writeFileSync(path.join(card, "B - Second.rtf"), "");
    fs.writeFileSync(path.join(card, "B - First.rtf"), "");

    expect((await setup.importSetupBankNames(dbDir, card)).success).toBe(true);
    expect(bankNames()).toEqual({ B: ["First", "B - First.rtf"] });
  });

  it("imports nothing from a card without bank name files", async () => {
    expect(await setup.importSetupBankNames(dbDir, card)).toEqual({
      data: { importedBanks: 0 },
      success: true,
    });
    expect(bankNames()).toEqual({});
  });

  it("refuses a store this setup didn't create", async () => {
    fs.writeFileSync(path.join(card, "A - ALWIS.rtf"), "");
    const result = await new LocalStoreSetupService().importSetupBankNames(
      dbDir,
      card,
    );
    expect(result.success).toBe(false);
    expect(bankNames()).toEqual({});
  });

  it("[Q-01] makes no database when setup was cleaned up while the card was listed (#724)", async () => {
    fs.writeFileSync(path.join(card, "A - ALWIS.rtf"), "");
    const original = fs.promises.readdir;
    let listCard: () => void = () => undefined;
    const listed = new Promise<void>((resolve) => {
      listCard = resolve;
    });
    vi.spyOn(fs.promises, "readdir").mockImplementationOnce((async (
      ...args: Parameters<typeof original>
    ) => {
      await listed;
      return original(...args);
    }) as typeof original);

    const importing = setup.importSetupBankNames(dbDir, card);
    // The app quits while the card is slow to answer
    expect(setup.cleanupFailedSetup(store).removed).toBe(true);
    listCard();
    const result = await importing;

    vi.restoreAllMocks();
    expect(result).toEqual({
      error: "Setup can only import bank names into the store it is creating",
      success: false,
    });
    expect(fs.existsSync(dbDir)).toBe(false);
  });

  it("reports a card folder it can't read", async () => {
    // There, but not a folder. A card that isn't there was taken out: see
    // setup-hung-card.integration.test.ts.
    const notAFolder = path.join(card, "notes.txt");
    fs.writeFileSync(notAFolder, "not a card");

    const result = await setup.importSetupBankNames(dbDir, notAFolder);

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Can't read the bank names/);
  });
});

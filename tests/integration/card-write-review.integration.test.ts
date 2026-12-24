import {
  CARD_CHANGED_MESSAGE,
  describeReplacesCardSample,
  SAMPLE_ON_CARD_MESSAGE,
} from "@romper/shared/cardMessages.js";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
}));

import {
  addKit,
  addSample,
  getKit,
} from "../../electron/main/db/romperDbCoreORM.js";
import { syncProgressManager } from "../../electron/main/services/syncProgressManager.js";
import { syncService } from "../../electron/main/services/syncService.js";
import { encodeTestWav, sine } from "../validation/support/wav.js";
import { createStoreDb } from "./support/storeDb.js";
import { createTempStore, removeTempStore } from "./support/tempStore.js";

/** A tone the Rample plays as it is, so the write copies its bytes */
const tone = (hz: number) =>
  encodeTestWav([sine(hz, 0.1, 44100)], {
    bitDepth: 16,
    encoding: "pcm",
    sampleRate: 44100,
  });

// Q-03: the write changes only what the user pointed it at and agreed to
describe("[UC-34] [Q-03] What a write may change on the card", () => {
  let tempDir: string;
  let dbDir: string;
  let card: string;
  let settings: { localStorePath: string };

  beforeEach(() => {
    tempDir = createTempStore("card-write-review-");
    const store = path.join(tempDir, "store");
    dbDir = path.join(store, ".romperdb");
    card = path.join(tempDir, "card");
    fs.mkdirSync(store, { recursive: true });
    fs.mkdirSync(path.join(card, "_save"), { recursive: true });
    createStoreDb(dbDir);
    settings = { localStorePath: store };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    removeTempStore(tempDir);
  });

  function put(file: string, bytes: Uint8Array): string {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
    return file;
  }

  /** A kit whose voice 1 layers play these files, in this order */
  function kitWith(name: string, files: string[], gainDb = 0) {
    addKit(dbDir, {
      alias: null,
      bank_letter: name[0],
      editable: true,
      locked: false,
      modified_since_sync: true,
      name,
      step_pattern: null,
    });
    for (const [slot, file] of files.entries()) {
      expect(
        addSample(dbDir, {
          filename: path.basename(file),
          gain_db: gainDb,
          kit_name: name,
          slot_number: slot,
          source_path: file,
          voice_number: 1,
        }).success,
      ).toBe(true);
    }
  }

  const summarize = async () =>
    (await syncService.generateChangeSummary(settings, card)).data!;

  /** Every file on the card, with its bytes */
  const cardFiles = () =>
    Object.fromEntries(
      fs
        .readdirSync(card, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => {
          const file = path.join(entry.parentPath, entry.name);
          return [
            path.relative(card, file).split(path.sep).join("/"),
            fs.readFileSync(file).toString("base64"),
          ];
        }),
    );

  describe("only what the summary showed is removed (#884)", () => {
    beforeEach(() => {
      kitWith("A0", [put(path.join(tempDir, "lib", "kick.wav"), tone(110))]);
      put(path.join(card, "Z9", "1-01 old.wav"), tone(220));
    });

    it("writes nothing to another card than the one reviewed", async () => {
      const { removals } = await summarize();
      expect(removals).toEqual(["Z9"]);

      // Another card is put in while the summary is open
      fs.rmSync(card, { recursive: true });
      put(path.join(card, "Q7", "1-01 mine.wav"), tone(330));
      const before = cardFiles();

      const result = await syncService.startKitSync(settings, {
        reviewedRemovals: removals,
        sdCardPath: card,
      });

      expect(result).toEqual({ error: CARD_CHANGED_MESSAGE, success: false });
      expect(cardFiles()).toEqual(before);
      expect(getKit(dbDir, "A0").data?.modified_since_sync).toBe(true);
    });

    it("treats a write that says nothing about removals as not reviewed", async () => {
      const result = await syncService.startKitSync(settings, {
        sdCardPath: card,
      });

      expect(result.error).toBe(CARD_CHANGED_MESSAGE);
      expect(Object.keys(cardFiles())).toEqual(["Z9/1-01 old.wav"]);
    });

    it("leaves a kit that turned up during the write", async () => {
      const emit =
        syncProgressManager.emitFileCompletionProgress.bind(
          syncProgressManager,
        );
      vi.spyOn(
        syncProgressManager,
        "emitFileCompletionProgress",
      ).mockImplementation((file) => {
        emit(file);
        put(path.join(card, "Q7", "1-01 new.wav"), tone(330));
      });

      const result = await syncService.startKitSync(settings, {
        reviewedRemovals: ["Z9"],
        sdCardPath: card,
      });

      expect(result.success).toBe(true);
      expect(Object.keys(cardFiles()).sort()).toEqual([
        "A0/1-01 kick.wav",
        "Q7/1-01 new.wav",
      ]);
    });

    it("removes a temporary file an interrupted write left, without asking", async () => {
      put(path.join(card, "A0", "romper-0123abcd.tmp"), tone(110));

      const result = await syncService.startKitSync(settings, {
        reviewedRemovals: ["Z9"],
        sdCardPath: card,
      });

      expect(result.success).toBe(true);
      expect(Object.keys(cardFiles())).toEqual(["A0/1-01 kick.wav"]);
    });
  });

  describe("files on the card that samples play are safe (#885)", () => {
    /** Agree to everything the summary shows, and write */
    async function writeReviewed() {
      const summary = await summarize();
      const result = await syncService.startKitSync(settings, {
        reviewedRemovals: summary.removals,
        sdCardPath: card,
        skipInvalidFiles: true,
      });
      expect(result.success).toBe(true);
      return summary;
    }

    it("keeps the folder a sample was added from, and lists the sample", async () => {
      const original = put(path.join(card, "Z9", "snare.wav"), tone(220));
      put(path.join(card, "Y8", "1-01 old.wav"), tone(330));
      kitWith("A5", [
        put(path.join(tempDir, "lib", "kick.wav"), tone(110)),
        original,
      ]);

      const summary = await writeReviewed();

      expect(summary.removals).toEqual(["Y8"]);
      expect(summary.fileCount).toBe(1);
      expect(summary.validationErrors).toEqual([
        {
          error: SAMPLE_ON_CARD_MESSAGE,
          filename: "snare.wav",
          kitName: "A5",
          sourcePath: original,
          type: "other",
        },
      ]);
      expect(Object.keys(cardFiles()).sort()).toEqual([
        "A5/1-01 kick.wav",
        "Z9/snare.wav",
      ]);
      expect(getKit(dbDir, "A5").data?.modified_since_sync).toBe(true);
    });

    it("doesn't overwrite a kit's own card files when its layers are reordered", async () => {
      const first = put(path.join(card, "A5", "1-01 tom.wav"), tone(110));
      const second = put(path.join(card, "A5", "1-02 tom.wav"), tone(220));
      kitWith("A5", [second, first]);
      const before = cardFiles();

      const summary = await writeReviewed();

      expect(summary.validationErrors).toHaveLength(2);
      expect(summary.removals).toEqual([]);
      expect(cardFiles()).toEqual(before);
    });

    it("doesn't overwrite a card file another kit's sample plays", async () => {
      const used = put(path.join(card, "A5", "1-01 tom.wav"), tone(110));
      kitWith("A5", [put(path.join(tempDir, "lib", "tom.wav"), tone(220))]);
      kitWith("B0", [used]);
      const before = cardFiles();

      const summary = await writeReviewed();

      expect(
        summary.validationErrors.map(({ error, kitName }) => [kitName, error]),
      ).toEqual([
        ["A5", describeReplacesCardSample("B0")],
        ["B0", SAMPLE_ON_CARD_MESSAGE],
      ]);
      expect(cardFiles()).toEqual(before);
    });

    it.skipIf(process.platform === "win32")(
      "finds a file on the card through a link",
      async () => {
        put(path.join(card, "Z9", "snare.wav"), tone(220));
        fs.symlinkSync(card, path.join(tempDir, "link"));
        kitWith("A5", [path.join(tempDir, "link", "Z9", "snare.wav")]);

        const summary = await writeReviewed();

        expect(summary.removals).toEqual([]);
        expect(Object.keys(cardFiles())).toEqual(["Z9/snare.wav"]);
      },
    );
  });

  describe("a folder that isn't a Rample card (#897)", () => {
    beforeEach(() => {
      kitWith("A0", [put(path.join(tempDir, "lib", "kick.wav"), tone(110))]);
      fs.rmdirSync(path.join(card, "_save"));
      put(path.join(card, "Holiday", "photo.jpg"), new Uint8Array([1]));
      // Named like a kit, but it holds no samples
      put(path.join(card, "B2", "invoice.pdf"), new Uint8Array([2]));
    });

    it("writes only once the user has confirmed it, and then doesn't ask again", async () => {
      const before = cardFiles();
      const summary = await summarize();
      expect(summary.targetNeedsConfirmation).toBe(true);
      expect(summary.removals).toEqual(["B2"]);
      const options = {
        reviewedRemovals: summary.removals,
        sdCardPath: card,
      };

      const refused = await syncService.startKitSync(settings, options);
      expect(refused.error).toBe(CARD_CHANGED_MESSAGE);
      expect(cardFiles()).toEqual(before);

      const written = await syncService.startKitSync(settings, {
        ...options,
        confirmedTarget: true,
      });
      expect(written.success).toBe(true);
      expect((await summarize()).targetNeedsConfirmation).toBe(false);
    });

    it("says in the summary why it won't write to a folder", async () => {
      const { data } = await syncService.generateChangeSummary(
        settings,
        settings.localStorePath,
      );

      expect(data?.targetProblem).toContain("overlaps the local store");
      expect(data?.removals).toEqual([]);
    });
  });
});

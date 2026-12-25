import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import fs from "fs-extra";
import path from "node:path";

import { CARD_REMOVED_MESSAGE } from "../../shared/cardMessages";
import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";
import { openStoreDb } from "../utils/e2e-store-db";
import { type CardFormat, VirtualCard } from "../utils/virtual-card";

const FORMATS: CardFormat[] = ["MS-DOS FAT32", "ExFAT"];

/** The fixture library's files, by where the write puts them on the card */
const LIBRARY = {
  "A0/1-01 kick.wav": "A0/1_kick.wav",
  "A0/2-01 snare.wav": "A0/2_snare.wav",
  "B1/1-01 kick.wav": "B1/1_kick.wav",
  "B1/2-01 snare.wav": "B1/2_snare.wav",
};
const KIT_FILES = Object.keys(LIBRARY);
const SAVE_FILE = "_save/A0.rpl";

type HeldGlobal = {
  __heldCopy: { halfWritten: boolean; release: () => void };
} & typeof globalThis;

/**
 * Stop the write halfway through its second file, with that file open on
 * the card, until `__heldCopy.release` is called. Then it writes the rest,
 * and gets whatever error macOS gives.
 */
async function holdSecondFileHalfway(app: ElectronApplication) {
  await app.evaluate(() => {
    const fsp = process.getBuiltinModule("node:fs").promises;
    const copyFile = fsp.copyFile.bind(fsp);
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const held = { halfWritten: false, release };
    (globalThis as HeldGlobal).__heldCopy = held;
    let copies = 0;
    fsp.copyFile = (async (...args: Parameters<typeof copyFile>) => {
      if (++copies !== 2) return copyFile(...args);
      const data = await fsp.readFile(args[0]);
      const half = Math.floor(data.length / 2);
      const file = await fsp.open(args[1], "w");
      try {
        await file.write(data, 0, half);
        await file.sync();
        held.halfWritten = true;
        await released;
        await file.write(data, half);
      } finally {
        await file.close();
      }
    }) as typeof fsp.copyFile;
  });
}

/**
 * Writes to a card's own file system: a disk image formatted as an SD card
 * is, mounted by macOS's own driver. The other write specs use a temp
 * folder, which never fills up, can't be pulled out, and keeps names as
 * they were written.
 */
test.describe("[UC-34] [Q-04] Write to a virtual SD card", () => {
  test.skip(process.platform !== "darwin", "The virtual card needs macOS");

  test.use({
    expectedMessages: {
      "one test pulls the card out before the write starts": {
        pattern:
          /\[RampleSave\] Before the write: Couldn't read the card's _save folder: ENOENT/,
        sources: ["main-stderr"],
      },
      "some tests fill the card or pull it out, so the write fails": {
        pattern:
          /^Sync failed, attempting cleanup|The write to the SD card didn't finish\. The write panel says why/,
        sources: ["main-stderr", "renderer-console", "ui"],
      },
    },
  });

  let app: ElectronApplication | undefined;
  let window: Page;
  let testEnv: E2ETestEnvironment | undefined;
  let card: undefined | VirtualCard;

  const dialog = () => window.locator('[data-testid="sync-dialog"]');
  const onCard = (file: string) => path.join(card!.path, file);
  const inLibrary = (file: string) => path.join(testEnv!.localStorePath, file);

  /** Extract the library and put in a card the Rample has saved to */
  async function insertCard(format: CardFormat) {
    testEnv = await extractE2EFixture();
    card = await VirtualCard.create(format);
    await fs.outputFile(onCard(SAVE_FILE), "rample");
  }

  async function launch() {
    app = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv({ ...testEnv!.environment, ROMPER_SDCARD_PATH: card!.path }),
      timeout: 30_000,
    });
    window = await app.firstWindow();
    await window.waitForSelector('[data-testid="kit-grid"]', {
      timeout: 15_000,
    });
  }

  async function openWritePanel() {
    await window.locator('[data-testid="sync-to-sd-card"]').click();
    await expect(window.locator('[data-testid="total-samples"]')).toHaveText(
      "4",
      { timeout: 15_000 },
    );
  }

  async function writeToTheEnd() {
    // Retry stands in for the write button after a failed write
    await window
      .locator('[data-testid="confirm-sync"], [data-testid="retry-sync"]')
      .click();
    await expect(dialog().getByText("Write Complete")).toBeVisible({
      timeout: 30_000,
    });
  }

  /** The kit files on the card are the library's, byte for byte */
  async function expectLibraryOnCard() {
    for (const [file, source] of Object.entries(LIBRARY)) {
      expect(await fs.readFile(onCard(file))).toEqual(
        await fs.readFile(inLibrary(source)),
      );
    }
    expect(await fs.readFile(onCard(SAVE_FILE), "utf8")).toBe("rample");
  }

  test.beforeEach(() => {
    test.setTimeout(120_000);
  });

  test.afterEach(async () => {
    await app?.close();
    app = undefined;
    await card?.destroy();
    card = undefined;
    if (testEnv) await cleanupE2EFixture(testEnv);
    testEnv = undefined;
  });

  for (const format of FORMATS) {
    test(`${format}: the card gets the library and nothing else, and a second write finds nothing to remove`, async () => {
      await insertCard(format);
      // macOS lists accented names on a card decomposed (#881)
      const accented = "Ébène.wav";
      await fs.move(inLibrary("B1/1_kick.wav"), inLibrary(`B1/${accented}`));
      const db = openStoreDb(testEnv!.localStorePath);
      db.prepare(
        "UPDATE samples SET filename = ?, source_path = ? WHERE kit_name = 'B1' AND voice_number = 1",
      ).run(accented, inLibrary(`B1/${accented}`));
      db.close();
      await launch();

      await openWritePanel();
      await writeToTheEnd();

      // No `._` files either, which macOS makes on a card (#653)
      const written = (await card!.list()).map((f) => f.normalize("NFC"));
      expect(written.sort()).toEqual(
        [
          "A0/1-01 kick.wav",
          "A0/2-01 snare.wav",
          `B1/1-01 ${accented}`,
          "B1/2-01 snare.wav",
          SAVE_FILE,
        ].sort(),
      );
      expect(await fs.readFile(onCard(`B1/1-01 ${accented}`))).toEqual(
        await fs.readFile(inLibrary(`B1/${accented}`)),
      );

      await window.locator('[data-testid="cancel-sync"]').click();
      await expect(dialog()).toHaveCount(0);
      await openWritePanel();
      await expect(window.locator('[data-testid="card-removals"]')).toHaveCount(
        0,
      );
    });

    test(`${format}: a full card makes room by removing the old kit first`, async () => {
      await insertCard(format);
      const { size } = await fs.stat(inLibrary("A0/1_kick.wav"));
      await fs.outputFile(onCard("Z9/1-01 old.wav"), Buffer.alloc(size * 8));
      await card!.fillLeaving(size);
      expect(await card!.free()).toBeLessThan(size);
      await launch();

      await openWritePanel();
      await writeToTheEnd();

      expect(await card!.list()).toEqual(
        [...KIT_FILES, SAVE_FILE, VirtualCard.BALLAST].sort(),
      );
      await expectLibraryOnCard();
    });

    test(`${format}: a card with no room says so and keeps the kit it had`, async () => {
      await insertCard(format);
      await fs.outputFile(onCard("A0/1-01 kick.wav"), "the old kick");
      await card!.fillLeaving(0);
      await launch();

      await openWritePanel();
      await window.locator('[data-testid="confirm-sync"]').click();

      await expect(dialog()).toContainText("Write Failed");
      await expect(dialog()).toContainText("Insufficient disk space");
      expect(await card!.list()).toEqual(
        ["A0/1-01 kick.wav", SAVE_FILE, VirtualCard.BALLAST].sort(),
      );
      expect(await fs.readFile(onCard("A0/1-01 kick.wav"), "utf8")).toBe(
        "the old kick",
      );
    });

    test(`${format}: a card pulled out mid-file keeps whole files only, and the next write finishes it`, async () => {
      await insertCard(format);
      await fs.outputFile(onCard("A0/2-01 snare.wav"), "the old snare");
      await launch();
      await openWritePanel();
      await holdSecondFileHalfway(app!);
      await window.locator('[data-testid="confirm-sync"]').click();
      await expect
        .poll(() =>
          app!.evaluate(
            () => (globalThis as HeldGlobal).__heldCopy.halfWritten,
          ),
        )
        .toBe(true);

      await card!.pullOut();
      await app!.evaluate(() =>
        (globalThis as HeldGlobal).__heldCopy.release(),
      );

      await expect(dialog()).toContainText("Write Failed");
      await expect(dialog()).toContainText(CARD_REMOVED_MESSAGE);

      await card!.insert();
      // The half-written file never got the sample's name
      expect(await fs.readFile(onCard("A0/1-01 kick.wav"))).toEqual(
        await fs.readFile(inLibrary("A0/1_kick.wav")),
      );
      expect(await fs.readFile(onCard("A0/2-01 snare.wav"), "utf8")).toBe(
        "the old snare",
      );

      await writeToTheEnd();
      expect(await card!.list()).toEqual([...KIT_FILES, SAVE_FILE].sort());
      await expectLibraryOnCard();
    });

    test(`${format}: a card pulled out before the write says so`, async () => {
      await insertCard(format);
      await launch();
      await openWritePanel();

      await card!.pullOut();
      await window.locator('[data-testid="confirm-sync"]').click();

      await expect(dialog()).toContainText("Write Failed");
      await expect(dialog()).toContainText(CARD_REMOVED_MESSAGE);
      // Nothing was written to a folder standing where the card was
      expect(await fs.pathExists(card!.path)).toBe(false);
    });
  }
});

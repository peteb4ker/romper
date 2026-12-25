import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";

import { CARD_REMOVED_SETUP_MESSAGE } from "../../shared/cardMessages";
import { appEnv } from "../utils/e2e-app-env";
import { approveLocalStorePrompts } from "../utils/e2e-dialogs";
import { expect, test } from "../utils/e2e-error-guard";
import { VirtualCard } from "../utils/virtual-card";
import { encodeTestWav, sine } from "../validation/support/wav";

const FILES = ["A0/1 KICK.wav", "A0/2 SNARE.wav", "B1/1 HAT.wav"];

type HeldGlobal = {
  __heldRead: { halfRead: boolean; release: () => void };
} & typeof globalThis;

/**
 * Stop setup halfway through its second file, with that file open on the
 * card, until `__heldRead.release` is called. Then it reads the rest, and
 * gets whatever error macOS gives.
 */
async function holdSecondFileHalfway(app: ElectronApplication) {
  await app.evaluate(() => {
    const fsp = process.getBuiltinModule("node:fs").promises;
    const copyFile = fsp.copyFile.bind(fsp);
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const held = { halfRead: false, release };
    (globalThis as HeldGlobal).__heldRead = held;
    let copies = 0;
    fsp.copyFile = (async (...args: Parameters<typeof copyFile>) => {
      if (++copies !== 2) return copyFile(...args);
      const { size } = await fsp.stat(args[0]);
      const data = Buffer.alloc(size);
      const half = Math.floor(size / 2);
      const file = await fsp.open(args[0], "r");
      try {
        await file.read(data, 0, half, 0);
        await fsp.writeFile(args[1], data.subarray(0, half));
        held.halfRead = true;
        await released;
        await file.read(data, half, size - half, half);
        await fsp.writeFile(args[1], data);
      } finally {
        await file.close();
      }
    }) as typeof fsp.copyFile;
  });
}

/**
 * First-time setup from a card's own file system, pulled out part way: see
 * virtual-card.e2e.test.ts for writes to one.
 */
test.describe("[UC-01] Set up from a virtual SD card", () => {
  test.skip(process.platform !== "darwin", "The virtual card needs macOS");

  test.use({
    expectedMessages: {
      "each launch starts with no local store, so setup opens": {
        pattern: /No local store configured/,
        sources: ["main-stdout"],
      },
      "the tests pull the card out, so setup stops": {
        pattern: /The SD card was taken out, so setup stopped/,
        sources: ["ui", "renderer-console"],
      },
    },
  });

  let app: ElectronApplication | undefined;
  let window: Page;
  let card: undefined | VirtualCard;
  let dir: string;
  let store: string;

  const error = () => window.locator('[data-testid="wizard-error"]');
  const setUp = () =>
    window.locator('[data-testid="wizard-initialize-btn"]').click();

  test.beforeEach(async () => {
    test.setTimeout(120_000);
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "romper-e2e-card-setup-"));
    store = path.join(dir, "store");
    card = await VirtualCard.create();
    for (const [i, file] of FILES.entries()) {
      await fs.outputFile(
        path.join(card.path, file),
        encodeTestWav([sine(220 * (i + 1), 0.5, 44100)], {
          bitDepth: 16,
          encoding: "pcm",
          sampleRate: 44100,
        }),
      );
    }
    app = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(
        {
          ROMPER_SDCARD_PATH: card.path,
          ROMPER_USER_DATA_DIR: path.join(dir, "user-data"),
        },
        { omit: ["ROMPER_LOCAL_PATH"] },
      ),
      timeout: 30_000,
    });
    await approveLocalStorePrompts(app);
    window = await app.firstWindow();
    await window.locator('[data-testid="wizard-source-sdcard"]').click();
    await window.locator("#local-store-path-input").fill(store);
    await expect(
      window.locator('[data-testid="wizard-initialize-btn"]'),
    ).toBeEnabled();
  });

  test.afterEach(async () => {
    await app?.close();
    app = undefined;
    await card?.destroy();
    card = undefined;
    await fs.remove(dir);
  });

  /** Put the card back in, set up in the same folder, and check the kits */
  async function setUpAgain() {
    await card!.insert();
    await setUp();
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toHaveCount(0, { timeout: 30_000 });
    await expect(window.locator('[data-testid="kit-item-A0"]')).toBeVisible();
    for (const file of FILES) {
      expect(await fs.readFile(path.join(store, file))).toEqual(
        await fs.readFile(path.join(card!.path, file)),
      );
    }
  }

  test("a card pulled out mid-file says so, leaves nothing behind, and can be set up again", async () => {
    await holdSecondFileHalfway(app!);
    await setUp();
    await expect
      .poll(() =>
        app!.evaluate(() => (globalThis as HeldGlobal).__heldRead.halfRead),
      )
      .toBe(true);

    await card!.pullOut();
    await app!.evaluate(() => (globalThis as HeldGlobal).__heldRead.release());

    await expect(error()).toContainText(CARD_REMOVED_SETUP_MESSAGE);
    await expect(error()).not.toContainText("Couldn't copy kit");
    expect(await fs.readdir(store)).toEqual([]);
    await setUpAgain();
  });

  test("a card pulled out before setup starts says so, and can be set up again", async () => {
    await card!.pullOut();
    await setUp();

    await expect(error()).toContainText(CARD_REMOVED_SETUP_MESSAGE);
    await setUpAgain();
  });
});

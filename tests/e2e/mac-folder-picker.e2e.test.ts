import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";
import {
  answerMacPicker,
  cantDriveMacPicker,
} from "../utils/mac-folder-picker";
import { VirtualCard } from "../utils/virtual-card";
import { encodeTestWav, sine } from "../validation/support/wav";

const CARD_PICKER = "Choose Your Rample's SD Card";
const LIBRARY_PICKER = "Choose a Library Folder";

/**
 * The real macOS folder pickers, choosing a mounted card. Every other spec
 * answers the picker inside main or skips it, which once hid two pickers
 * opening for one click.
 */
test.describe("the macOS folder picker", () => {
  test.skip(cantDriveMacPicker, "Drives the real macOS picker, on CI only");

  test.use({
    expectedMessages: {
      "the setup test starts with no local store, so setup opens": {
        pattern: /No local store configured/,
        sources: ["main-stdout"],
      },
    },
  });

  let app: ElectronApplication | undefined;
  let window: Page;
  let card: undefined | VirtualCard;
  let testEnv: E2ETestEnvironment | undefined;
  let dir: string;

  test.beforeEach(async () => {
    test.setTimeout(150_000);
    // The real path, as the picker returns it: /var is a link on macOS
    dir = await fs.realpath(
      await fs.mkdtemp(path.join(os.tmpdir(), "romper-e2e-picker-")),
    );
    card = await VirtualCard.create();
  });

  test.afterEach(async () => {
    await app?.close();
    app = undefined;
    await card?.destroy();
    card = undefined;
    if (testEnv) await cleanupE2EFixture(testEnv);
    testEnv = undefined;
    await fs.remove(dir);
  });

  /** Launch with no card set, so Romper has to ask for one */
  async function launch(env: Record<string, string> = {}) {
    app = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(
        { ROMPER_USER_DATA_DIR: path.join(dir, "user-data"), ...env },
        {
          omit: ["ROMPER_LOCAL_PATH", "ROMPER_SDCARD_PATH", "ROMPER_TEST_MODE"],
        },
      ),
      timeout: 30_000,
    });
    window = await app.firstWindow();
  }

  /** Answer the picker the app opens; null cancels it */
  async function pick(title: string, folder: null | string) {
    const pid = app?.process().pid;
    if (!pid) throw new Error("The app isn't running");
    await answerMacPicker(pid, title, folder);
  }

  test("[UC-01] setup asks for the card once, and copies it into the library folder picked", async () => {
    for (const kit of ["A0", "B1"]) {
      await fs.outputFile(
        path.join(card!.path, kit, "1 KICK.wav"),
        encodeTestWav([sine(220, 0.05, 44100)], {
          bitDepth: 16,
          encoding: "pcm",
          sampleRate: 44100,
        }),
      );
    }
    await launch();
    const option = window.locator('[data-testid="wizard-source-sdcard"]');
    const detail = window.locator(
      '[data-testid="wizard-source-sdcard-detail"]',
    );
    const setUp = window.locator('[data-testid="wizard-initialize-btn"]');
    await expect(option).toBeVisible({ timeout: 15_000 });

    // Cancelled: no card is chosen
    await option.click();
    await pick(CARD_PICKER, null);
    await expect(setUp).toBeDisabled();

    await option.click();
    await pick(CARD_PICKER, card!.path);
    await expect(detail).toHaveText(`2 kits on ${card!.name}`);

    await window.locator('[data-testid="wizard-target-browse-btn"]').click();
    await pick(LIBRARY_PICKER, dir);
    const store = path.join(dir, "romper");
    await expect(window.locator("#local-store-path-input")).toHaveValue(store);

    await setUp.click();
    await expect(window.locator('[data-testid="kit-item-B1"]')).toBeVisible({
      timeout: 20_000,
    });
    expect(await fs.readFile(path.join(store, "A0", "1 KICK.wav"))).toEqual(
      await fs.readFile(path.join(card!.path, "A0", "1 KICK.wav")),
    );
  });

  test("[UC-34] the write panel writes to the card picked", async () => {
    testEnv = await extractE2EFixture();
    await launch({ ROMPER_LOCAL_PATH: testEnv.localStorePath });
    await window
      .locator('[data-testid="sync-to-sd-card"]')
      .click({ timeout: 15_000 });
    await window.locator('[data-testid="select-sd-card"]').click();
    await pick(CARD_PICKER, card!.path);
    await expect(window.locator('[data-testid="sd-card-path"]')).toHaveText(
      card!.path,
    );

    await window.locator('[data-testid="confirm-sync"]').click();
    await expect(window.getByText("Write Complete")).toBeVisible({
      timeout: 30_000,
    });
    expect(await card!.list()).toEqual([
      "A0/1-01 kick.wav",
      "A0/2-01 snare.wav",
      "B1/1-01 kick.wav",
      "B1/2-01 snare.wav",
    ]);
  });
});

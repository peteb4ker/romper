import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";

import { appEnv } from "../utils/e2e-app-env";
import { approveLocalStorePrompts } from "../utils/e2e-dialogs";
import { expect, test } from "../utils/e2e-error-guard";
import { encodeTestWav, sine } from "../validation/support/wav";

/**
 * The setup screen as a person uses it. The other setup specs set
 * ROMPER_SDCARD_PATH, which skips the card picker, and fill the folder in at
 * once. Here main's pickers open (answered in main, since Playwright can't
 * reach native dialogs) and the path is typed key by key. Both once hid bugs
 * for over a year: two pickers opened at once for a card, and the path field
 * went away after the first key.
 */
test.describe("[UC-01] [UC-03] the setup screen", () => {
  test.use({
    expectedMessages: {
      "a test picks a folder with no kits as the card": {
        pattern: /No kit folders found in/,
        sources: ["ui"],
      },
      "each test starts with no local store, so setup opens": {
        pattern: /No local store configured/,
        sources: ["main-stdout"],
      },
    },
  });

  let app: ElectronApplication;
  let window: Page;
  let dir: string;

  test.beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "romper-e2e-screen-"));
    app = await electron.launch({
      args: [
        "dist/electron/main/index.js",
        ...(process.env.CI ? ["--no-sandbox", "--disable-setuid-sandbox"] : []),
      ],
      env: appEnv(
        { ROMPER_USER_DATA_DIR: path.join(dir, "user-data") },
        { omit: ["ROMPER_LOCAL_PATH", "ROMPER_SDCARD_PATH"] },
      ),
      timeout: 30000,
    });
    await approveLocalStorePrompts(app);
    window = await app.firstWindow();
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toBeVisible({ timeout: 15000 });
  });

  test.afterEach(async () => {
    await app?.close();
    await fs.remove(dir).catch(() => {});
  });

  /** Answers main's folder pickers in turn; null cancels one */
  async function answerPickers(answers: (null | string)[]) {
    await app.evaluate(({ dialog }, queue) => {
      const opened: string[] = [];
      (globalThis as unknown as { __pickers: string[] }).__pickers = opened;
      dialog.showOpenDialog = (async (options: { title?: string }) => {
        opened.push(options.title ?? "");
        const folder = queue.shift();
        return { canceled: !folder, filePaths: folder ? [folder] : [] };
      }) as unknown as typeof dialog.showOpenDialog;
    }, answers);
  }

  const pickersOpened = () =>
    app.evaluate(
      () => (globalThis as unknown as { __pickers: string[] }).__pickers,
    );

  async function makeCard(name: string, kits: string[]) {
    const card = path.join(dir, name);
    await fs.ensureDir(card);
    for (const kit of kits) {
      await fs.outputFile(
        path.join(card, kit, "1 KICK.wav"),
        encodeTestWav([sine(220, 0.05, 44100)], {
          bitDepth: 16,
          encoding: "pcm",
          sampleRate: 44100,
        }),
      );
    }
    return card;
  }

  const cardOption = () =>
    window.locator('[data-testid="wizard-source-sdcard"]');
  const cardDetail = () =>
    window.locator('[data-testid="wizard-source-sdcard-detail"]');

  test("a card is asked for once, and a wrong folder can be put right", async () => {
    const photos = await makeCard("PHOTOS", []);
    const card = await makeCard("RAMPLE", ["A0", "B1"]);
    await answerPickers([photos, null, card, dir]);

    await cardOption().click();
    await expect(cardDetail()).toHaveText("No kits on PHOTOS");
    await expect(window.locator('[data-testid="wizard-error"]')).toContainText(
      "No kit folders found",
    );
    const setUp = window.locator('[data-testid="wizard-initialize-btn"]');
    await expect(setUp).toBeDisabled();

    // Cancelling the picker changes nothing
    await cardOption().click();
    await expect.poll(async () => (await pickersOpened()).length).toBe(2);
    await expect(cardDetail()).toHaveText("No kits on PHOTOS");

    await cardOption().click();
    await expect(cardDetail()).toHaveText("2 kits on RAMPLE");
    await expect(window.locator('[data-testid="wizard-error"]')).toHaveCount(0);

    // The library goes in a romper folder inside the one picked
    await window.locator('[data-testid="wizard-target-browse-btn"]').click();
    await expect(window.locator("#local-store-path-input")).toHaveValue(
      path.join(dir, "romper"),
    );
    expect(await pickersOpened()).toEqual([
      "Choose Your Rample's SD Card",
      "Choose Your Rample's SD Card",
      "Choose Your Rample's SD Card",
      "Choose a Library Folder",
    ]);

    await setUp.click();
    await expect(window.locator('[data-testid="kit-item-B1"]')).toBeVisible({
      timeout: 15000,
    });
  });

  test("a folder can be typed, and changed with the kits already chosen", async () => {
    await window.locator('[data-testid="wizard-source-blank"]').click();
    const input = window.locator("#local-store-path-input");
    await expect(input).toHaveValue(/romper$/);

    const typed = path.join(dir, "typed");
    await input.fill("");
    await input.pressSequentially(typed);
    await expect(input).toHaveValue(typed);

    await window.locator('[data-testid="wizard-initialize-btn"]').click();
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toHaveCount(0, { timeout: 15000 });
    expect(await fs.pathExists(path.join(typed, ".romperdb"))).toBe(true);
  });

  test("Stop goes back to the screen, and the same choices work again", async () => {
    const kits = [..."ABCDEFGHIJ"].flatMap((bank) =>
      Array.from({ length: 10 }, (_, n) => `${bank}${n}`),
    );
    const card = await makeCard("RAMPLE", kits);
    const store = path.join(dir, "store");
    await answerPickers([card]);
    await cardOption().click();
    await expect(cardDetail()).toHaveText("100 kits on RAMPLE");
    await window.locator("#local-store-path-input").fill(store);

    // Answered in the page: Electron can close the prompt before
    // Playwright's own dialog.accept() reaches it
    await window.evaluate(() => {
      globalThis.confirm = () => true;
    });
    const setUp = window.locator('[data-testid="wizard-initialize-btn"]');
    await setUp.click();
    await window.locator('[data-testid="wizard-cancel-btn"]').click();

    await expect(window.locator('[data-testid="wizard-quit-btn"]')).toBeVisible(
      { timeout: 15000 },
    );
    await expect(cardDetail()).toHaveText("100 kits on RAMPLE");
    expect(
      (await fs.readdir(store).catch(() => [])).filter((n) => kits.includes(n)),
    ).toEqual([]);

    await setUp.click();
    await expect(window.locator('[data-testid="kit-item-A0"]')).toBeVisible({
      timeout: 30000,
    });
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toHaveCount(0);
  });

  test("a long summary scrolls, with its button in view", async () => {
    const letters = [..."ABCDEFGHIJ"];
    const card = path.join(dir, "STEREO");
    const tone = sine(220, 0.02, 44100);
    const stereo = encodeTestWav([tone, tone], {
      bitDepth: 16,
      encoding: "pcm",
      sampleRate: 44100,
    });
    for (const letter of letters) {
      for (const n of [0, 1, 2, 3, 4]) {
        await fs.outputFile(
          path.join(card, `${letter}${n}`, "1 PAD.wav"),
          stereo,
        );
      }
    }
    await answerPickers([card]);
    await cardOption().click();
    await expect(cardDetail()).toHaveText("50 kits on STEREO");
    await window
      .locator("#local-store-path-input")
      .fill(path.join(dir, "store"));
    await window.locator('[data-testid="wizard-initialize-btn"]').click();

    const pairs = window.getByText("50 stereo pairs were linked.");
    await expect(pairs).toBeVisible({ timeout: 30000 });
    await pairs.click();
    const done = window.locator('[data-testid="post-init-continue-btn"]');
    await expect(done).toBeInViewport({ ratio: 1 });
    await done.click();
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toHaveCount(0);
  });
});

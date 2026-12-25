import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";

import { appEnv } from "../utils/e2e-app-env";
import { chooseFolderInOpenDialog } from "../utils/e2e-dialogs";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

/**
 * Open an Existing Library in the setup wizard: point Romper at a folder that
 * already holds a local store, or at one inside or around it, and the library
 * opens. A folder with no library near it is refused with a message. Playwright can't click the native folder picker, so main's
 * `dialog.showOpenDialog` answers with the folder.
 */
test.describe("[UC-04] Choose an existing local store", () => {
  test.use({
    expectedMessages: {
      "each test starts with no local store, so the wizard opens": {
        pattern: /No local store configured/,
        sources: ["main-stdout"],
      },
      "one test picks a folder that isn't a library, and setup says so": {
        pattern: /There's no Romper library in this folder/,
        sources: ["ui"],
      },
    },
  });

  let electronApp: ElectronApplication | undefined;
  let window: Page;
  let testEnv: E2ETestEnvironment;
  let userData: string;

  test.beforeEach(async () => {
    testEnv = await extractE2EFixture();
    userData = await fs.mkdtemp(path.join(os.tmpdir(), "romper-e2e-user-"));

    // No saved store and no override, so the wizard opens as on a new machine
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js", `--user-data-dir=${userData}`],
      env: appEnv(
        {
          ROMPER_SDCARD_PATH: testEnv.environment.ROMPER_SDCARD_PATH,
          ROMPER_USER_DATA_DIR: userData,
        },
        { omit: ["ROMPER_LOCAL_PATH"] },
      ),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toBeVisible({ timeout: 15000 });
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await cleanupE2EFixture(testEnv);
    await fs.remove(userData).catch(() => {});
  });

  async function browseForExistingStore(folder: string) {
    await chooseFolderInOpenDialog(electronApp!, folder);
    await window.locator('[data-testid="choose-existing-store-btn"]').click();
  }

  /** The library in the settings file, if one was saved */
  const savedStore = async () =>
    (
      await fs
        .readJson(path.join(userData, "romper-settings.json"))
        .catch(() => ({}))
    ).localStorePath;

  test("opens the library in a folder that holds a store", async () => {
    await browseForExistingStore(testEnv.localStorePath);

    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toHaveCount(0);
    await expect(window.locator('[data-testid="kit-item-A0"]')).toBeVisible({
      timeout: 15000,
    });

    // Saved, so the next launch opens the same store
    await expect.poll(savedStore).toBe(testEnv.localStorePath);
  });

  test("opens the library when its .romperdb folder is chosen", async () => {
    await browseForExistingStore(
      path.join(testEnv.localStorePath, ".romperdb"),
    );

    await expect(window.locator('[data-testid="kit-item-A0"]')).toBeVisible({
      timeout: 15000,
    });
    await expect.poll(savedStore).toBe(testEnv.localStorePath);
  });

  test("refuses a folder with no library and says why", async () => {
    const empty = path.join(userData, "elsewhere", "empty");
    await fs.ensureDir(empty);
    await browseForExistingStore(empty);

    await expect(
      window.getByText("There's no Romper library in this folder."),
    ).toBeVisible();
    // Still choosing: nothing was opened or saved
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toBeVisible();
    await expect(window.locator('[data-testid="kit-item-A0"]')).toHaveCount(0);
    expect(await savedStore()).toBeUndefined();
  });
});

import * as fs from "node:fs";
import * as path from "node:path";
import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "playwright";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

test.describe("[UC-34] [Q-03] The write panel checks the card", () => {
  test.use({
    expectedMessages: {
      "the card changes while its summary is open, so main refuses the write": {
        pattern:
          /The write to the SD card didn't finish\. The write panel says why/,
      },
    },
  });

  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  test.beforeEach(async () => {
    testEnv = await extractE2EFixture();
    // A folder of the user's own, with no sign of a Rample card
    fs.rmSync(testEnv.tempSdcardPath, { force: true, recursive: true });
    fs.mkdirSync(testEnv.tempSdcardPath, { recursive: true });
    fs.writeFileSync(path.join(testEnv.tempSdcardPath, "notes.txt"), "mine");
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
    await window.waitForSelector('[data-testid="kits-view"]', {
      timeout: 10000,
    });
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await cleanupE2EFixture(testEnv);
  });

  test("asks about a folder that isn't a card (#897), and shows what changed on it before removing anything (#884)", async () => {
    const card = testEnv.tempSdcardPath;
    const start = window.locator('[data-testid="confirm-sync"]');
    const confirm = window.locator('label[for="confirmTarget"]');
    const removals = window.locator('[data-testid="card-removals"]');

    await window.locator('[data-testid="sync-to-sd-card"]').click();
    await expect(confirm).toBeVisible();
    await expect(start).toBeDisabled();
    await confirm.click();
    await expect(start).toBeEnabled();

    // Another card is put in while the summary is open
    fs.mkdirSync(path.join(card, "Z9"));
    fs.writeFileSync(path.join(card, "Z9", "1-01 mine.wav"), "mine");
    await start.click();

    await expect(removals).toContainText("Z9");
    await expect(window.locator('[data-testid="sync-dialog"]')).toContainText(
      "The card has changed since this summary was made",
    );
    expect(fs.readdirSync(card).sort()).toEqual(["Z9", "notes.txt"]);

    // Once it's been shown, the write goes ahead
    await start.click();
    await expect(window.locator("text=Write Complete")).toBeVisible({
      timeout: 20000,
    });
    expect(fs.existsSync(path.join(card, "Z9"))).toBe(false);
    expect(fs.readFileSync(path.join(card, "notes.txt"), "utf8")).toBe("mine");
  });
});

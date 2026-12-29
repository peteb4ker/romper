import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  _electron as electron,
  type ElectronApplication,
  type Locator,
  type Page,
} from "playwright";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";
import { openSequencer } from "../utils/e2e-sequencer";
import { openStoreDb } from "../utils/e2e-store-db";

// The step grid's width used to set the whole editor's: in a window narrower
// than that, or zoomed in, the right-hand side was out of reach.
test.describe("[UC-30] The kit editor in a narrow window", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;
  // Its own, because the zoom is kept there and would carry over to the
  // tests after these
  let userDataDir: string;

  test.beforeEach(async () => {
    testEnv = await extractE2EFixture();
    userDataDir = await fs.mkdtemp(path.join(os.tmpdir(), "romper-narrow-"));
    const db = openStoreDb(testEnv.localStorePath);
    try {
      db.prepare(
        "UPDATE kits SET alias = ?, editable = 1, modified_since_sync = 1 WHERE name = 'A0'",
      ).run("A very long kit name ".repeat(6).trim());
      db.prepare(
        "UPDATE samples SET filename = '1 Hat 1.wav' WHERE kit_name = 'A0' AND filename = '1_kick.wav'",
      ).run();
    } finally {
      db.close();
    }
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv({
        ...testEnv.environment,
        ROMPER_USER_DATA_DIR: userDataDir,
      }),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await cleanupE2EFixture(testEnv);
    if (userDataDir) {
      await fs.rm(userDataDir, { force: true, recursive: true });
    }
  });

  /** Resize the window and wait until the page has `width` CSS pixels */
  async function resize(contentWidth: number, zoom: number) {
    await electronApp.evaluate(
      ({ BrowserWindow }, [width, factor]) => {
        const [win] = BrowserWindow.getAllWindows();
        win.setContentSize(width, 800);
        win.webContents.setZoomFactor(factor);
      },
      [contentWidth, zoom],
    );
    await expect
      .poll(() => window.evaluate(() => innerWidth))
      .toBe(Math.floor(contentWidth / zoom));
  }

  /** Whether all of an element's width is inside the window */
  const isWhole = (element: Locator) =>
    element.evaluate((el) => {
      const { left, right } = el.getBoundingClientRect();
      return left >= 0 && right <= innerWidth;
    });

  for (const [name, width, zoom] of [
    ["900 px wide", 900, 1],
    ["zoomed to 150%", 1280, 1.5],
  ] as const) {
    test(`everything can be reached ${name}`, async () => {
      await window.getByTestId("kit-item-A0").click();
      await window.waitForSelector('[data-testid="kit-editor"]');
      await openSequencer(window);
      await resize(width, zoom);

      // The header, long kit name and all, and the four voices fit
      const header = window.getByTestId("kit-header");
      for (const button of await header.getByRole("button").all()) {
        expect(await isWhole(button)).toBe(true);
      }
      expect(await isWhole(window.getByTestId("voice-panel-4"))).toBe(true);
      const hide = window.getByTestId("kit-step-sequencer-handle");
      expect(await isWhole(hide)).toBe(true);

      // No button covers another: each can be clicked, renaming included
      const voices = window.getByTestId("voice-panels-row");
      for (const button of await voices.getByRole("button").all()) {
        await button.click({ timeout: 5000, trial: true });
      }
      await window.getByTitle("Edit voice name").first().click();
      for (const title of ["Save", "Cancel"]) {
        await voices.getByTitle(title).click({ timeout: 5000, trial: true });
      }
      await voices.getByTitle("Cancel").click();

      // The step grid scrolls to its last control
      const level = window.getByLabel("Volume for voice 1");
      expect(await isWhole(level)).toBe(false);
      await level.scrollIntoViewIfNeeded();
      expect(await isWhole(level)).toBe(true);
    });
  }

  // The name is drawn in two parts so that a long one loses its middle
  test("[UC-13] a sample's name keeps the space where its two parts meet", async () => {
    await window.locator('[data-testid="kit-item-A0"]').click();
    const name = window.getByTitle("1 Hat 1.wav", { exact: true });
    await expect(name).toBeVisible();
    const parts = await name.locator("span").allInnerTexts();
    expect(parts.join("")).toBe("1 Hat 1");
  });
});

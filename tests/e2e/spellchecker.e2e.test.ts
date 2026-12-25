import { type ElectronApplication } from "@playwright/test";
import { _electron as electron } from "playwright";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

// PRIVACY.md lists the only times Romper goes online. On Windows and Linux,
// Chromium downloads a dictionary from Google for each spellchecker language.
test.describe("[Q-03] Spellchecker", () => {
  let electronApp: ElectronApplication;
  let testEnv: E2ETestEnvironment;

  test.beforeEach(async () => {
    testEnv = await extractE2EFixture();
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
      timeout: 30000,
    });
    const window = await electronApp.firstWindow();
    await window.waitForSelector('[data-testid="kits-view"]', {
      timeout: 10000,
    });
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await cleanupE2EFixture(testEnv);
  });

  test("has no language to download a dictionary for", async () => {
    test.skip(process.platform === "darwin", "macOS uses its own spellchecker");
    const languages = await electronApp.evaluate(({ session }) =>
      session.defaultSession.getSpellCheckerLanguages(),
    );
    expect(languages).toEqual([]);
  });
});

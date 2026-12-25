import { type ElectronApplication, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { _electron as electron } from "playwright";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

const { version } = JSON.parse(readFileSync("package.json", "utf8")) as {
  version: string;
};

// RE-72: the About dialog showed "Version: dev" in every build
test.describe("[UC-37] About", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  test.beforeEach(async () => {
    testEnv = await extractE2EFixture();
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

  // package.json's version, which a packaged app also reports through
  // app.getVersion() (an unpackaged launch like this one reports Electron's)
  test("shows the app's version", async () => {
    await window.getByRole("button", { name: "About Romper" }).click();

    await expect(window.getByText(/^Version:/)).toHaveText(
      `Version: ${version}`,
    );
  });

  test("opens from a kit, and its lights stop the kit's beat", async () => {
    await window.locator('[data-testid="kit-item-A0"]').click();
    await window.locator('[data-testid="kit-step-sequencer-handle"]').click();
    await window.getByRole("button", { name: "Play sequencer" }).click();
    const stop = window.getByRole("button", { name: "Stop sequencer" });
    await expect(stop).toBeVisible();

    await window.getByRole("button", { name: "About Romper" }).click();
    await window.locator('[data-testid="about-pads"]').click();
    await window.keyboard.press("Escape");

    await expect(window.getByTestId("about-dialog")).toBeHidden();
    await expect(stop).toBeHidden();
  });
});

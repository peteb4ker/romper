import { type ElectronApplication, type Page } from "@playwright/test";
import { _electron as electron } from "playwright";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

const CONTROLS = [
  "a[href]",
  "button",
  "select",
  "input",
  "textarea",
  'label:has([type="checkbox"])',
  '[role="button"]',
  '[role="slider"]',
  '[role="gridcell"][tabindex]',
  '[role="row"][tabindex]',
  '[draggable="true"]',
].join(",");

/** Controls on screen that show the plain arrow, as if they did nothing */
function plainArrows(window: Page): Promise<string[]> {
  return window.evaluate(
    (controls) =>
      [...document.querySelectorAll<HTMLElement>(controls)]
        .filter(
          (el) =>
            el.getClientRects().length > 0 &&
            ["auto", "default"].includes(getComputedStyle(el).cursor),
        )
        .map((el) => el.outerHTML.slice(0, 160)),
    CONTROLS,
  );
}

test.describe("Cursors", () => {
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

  test("no control shows the plain arrow", async () => {
    await expect(window.locator('[data-testid="kit-item-A0"]')).toBeVisible();
    expect(await plainArrows(window), "kit browser").toEqual([]);

    await window.getByRole("button", { name: "Settings" }).click();
    await expect(
      window.locator('[data-testid="preferences-dialog"]'),
    ).toBeVisible();
    expect(await plainArrows(window), "settings").toEqual([]);
    await window.getByRole("button", { name: "Done" }).click();

    await window.getByRole("button", { name: "About Romper" }).click();
    await expect(window.locator('[data-testid="about-lights"]')).toBeVisible();
    expect(await plainArrows(window), "about").toEqual([]);
    await window.keyboard.press("Escape");

    await window.locator('[data-testid="kit-item-A0"]').click();
    await window.locator('[data-testid="kit-step-sequencer-handle"]').click();
    await expect(window.locator('[data-testid="seq-step-0-0"]')).toBeVisible();
    expect(await plainArrows(window), "kit editor").toEqual([]);
  });

  test("the cursor says what each kind of control does", async () => {
    await expect(window.locator("body")).toHaveCSS("cursor", "default");
    await expect(window.getByPlaceholder(/search/i)).toHaveCSS(
      "cursor",
      "text",
    );

    await window.locator('[data-testid="kit-item-A0"]').click();
    await window.locator('[data-testid="kit-step-sequencer-handle"]').click();
    const step = window.locator('[data-testid="seq-step-0-0"]');
    await expect(step).toHaveCSS("cursor", "pointer");
    await expect(window.locator('[data-testid="bpm-input"]')).toHaveCSS(
      "cursor",
      "ns-resize",
    );
  });
});

import { type ElectronApplication, type Page } from "@playwright/test";

import { kitsWindow, launchApp } from "../utils/e2e-app";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

interface OpenedMenus {
  openedMenus: string[][];
}

// The menu is the system's, which Playwright can't see, so the test records
// each one instead of opening it
test.describe("[Q-06] Text field menu", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  test.beforeEach(async () => {
    testEnv = await extractE2EFixture();
    electronApp = await launchApp(testEnv.environment);
    window = await kitsWindow(electronApp);
    await electronApp.evaluate(({ Menu }) => {
      const opened: string[][] = [];
      (globalThis as unknown as OpenedMenus).openedMenus = opened;
      Menu.prototype.popup = function () {
        opened.push(
          this.items
            .filter((item) => item.type !== "separator" && item.enabled)
            .map((item) => String(item.role).toLowerCase()),
        );
      };
    });
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await cleanupE2EFixture(testEnv);
  });

  const openedMenus = () =>
    electronApp.evaluate(
      () => (globalThis as unknown as OpenedMenus).openedMenus,
    );

  test("opens on a text field, and nowhere else", async () => {
    await window
      .locator('[data-testid="kit-item-A0"]')
      .click({ button: "right" });
    const search = window.getByPlaceholder(/^Search kits/);
    await search.fill("kick");
    await search.selectText();
    await search.click({ button: "right" });

    await expect.poll(openedMenus).toHaveLength(1);
    const [items] = await openedMenus();
    expect(items).toEqual(expect.arrayContaining(["cut", "copy", "selectall"]));
  });
});

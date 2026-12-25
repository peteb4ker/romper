import { type ElectronApplication, type Page } from "@playwright/test";
import { _electron as electron } from "playwright";

import { appEnv } from "../utils/e2e-app-env";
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
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
    await window.waitForSelector('[data-testid="kits-view"]', {
      timeout: 10000,
    });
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

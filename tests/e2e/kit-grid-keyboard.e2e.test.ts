import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "playwright";

import type { ElectronAPI } from "../../shared/electronApi";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

// RE-39: the grid treated index 0 as "nothing focused", so the arrow keys
// and Enter did nothing from the first kit, where focus starts; and Up and
// Down used a flat index while the rows are grouped by bank. The fixture
// has A0 and B1, each in its own bank, so they sit in rows one above the
// other.
test.describe("[UC-07] Kit grid keyboard navigation", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  const card = (kit: string) =>
    window.locator(`[data-testid="kit-item-${kit}"]`);
  // The open kit's name (the header also names the previous and next kits)
  const openKit = () => window.locator('[data-testid="kit-header-name"]');

  const expectFocused = async (kit: string) => {
    await expect(card(kit)).toHaveAttribute("aria-selected", "true");
    await expect(card(kit)).toBeFocused();
  };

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
    await expect(card("A0")).toBeVisible();
    await expect(card("B1")).toBeVisible();
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await cleanupE2EFixture(testEnv);
  });

  test("Enter opens the first kit, which has focus by default", async () => {
    await expect(card("A0")).toHaveAttribute("aria-selected", "true");
    await window.locator('[data-testid="kit-grid"]').focus();

    await window.keyboard.press("Enter");

    await expect(window.locator('[data-testid="kit-editor"]')).toBeVisible();
    await expect(openKit()).toHaveText("A0");
  });

  test("arrow keys move from the first kit across bank rows", async () => {
    await window.locator('[data-testid="kit-grid"]').focus();

    await window.keyboard.press("ArrowDown");
    await expectFocused("B1");
    await expect(card("A0")).toHaveAttribute("aria-selected", "false");

    await window.keyboard.press("ArrowUp");
    await expectFocused("A0");

    await window.keyboard.press("ArrowRight");
    await expectFocused("B1");

    await window.keyboard.press("ArrowLeft");
    await expectFocused("A0");

    // Down, then Enter, opens the kit moved to
    await window.keyboard.press("ArrowDown");
    await window.keyboard.press("Enter");
    await expect(window.locator('[data-testid="kit-editor"]')).toBeVisible();
    await expect(openKit()).toHaveText("B1");
  });

  test("a bank letter focuses the bank's first kit, ready for the arrows", async () => {
    await window.keyboard.press("b");
    await expectFocused("B1");

    await window.keyboard.press("ArrowUp");
    await expectFocused("A0");

    await window.keyboard.press("Enter");
    await expect(window.locator('[data-testid="kit-editor"]')).toBeVisible();
    await expect(openKit()).toHaveText("A0");
  });

  test("[UC-10] focus stays on the kit through a scroll to another bank and a star", async () => {
    // Enough kits in each bank that the grid scrolls from one to the next
    await window.evaluate(async () => {
      const { electronAPI } = globalThis as unknown as {
        electronAPI: ElectronAPI;
      };
      for (const bank of ["A", "B", "C"]) {
        for (let n = 2; n < 24; n++) await electronAPI.createKit(bank + n);
      }
    });
    await window.reload();
    await expect(card("A2")).toBeVisible();
    await window.keyboard.press("c");
    await expectFocused("C2");

    // Up through the banks: each press leaves the row it was on. Focus used
    // to jump back to a bank's first kit when the grid scrolled into it.
    const seen = ["C2"];
    while (seen.at(-1) !== "A0" && seen.length < 60) {
      await window.keyboard.press("ArrowUp");
      const kit = await window.evaluate(() =>
        document.activeElement?.getAttribute("data-kit"),
      );
      expect(seen).not.toContain(kit);
      seen.push(kit ?? "");
    }
    await expectFocused("A0");

    await window.keyboard.press("ArrowRight");
    await expectFocused("A2");
    await window.keyboard.press(";");
    await expect(card("A2").getByTitle("Remove from favorites")).toBeVisible();
    await expectFocused("A2");
  });

  test("[Q-06][UC-10] Space on a card's bookmark button bookmarks the kit and leaves the browser showing (#889)", async () => {
    await card("A0").focus();
    await window.keyboard.press("Tab");
    const bookmark = card("A0").getByTitle("Add to favorites");
    await expect(bookmark).toBeFocused();

    await window.keyboard.press("Space");

    await expect(card("A0").getByTitle("Remove from favorites")).toBeVisible();
    await expect(window.locator('[data-testid="kits-view"]')).toBeVisible();
    await expect(window.locator('[data-testid="kit-editor"]')).toHaveCount(0);
  });
});

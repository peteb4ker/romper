import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "playwright";

import type { E2ETestEnvironment } from "../utils/e2e-fixture-extractor";

import {
  BEAT_KITS,
  createBeatStore,
  removeBeatStore,
} from "../utils/beat-store";
import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import { openSequencer } from "../utils/e2e-sequencer";

// The list is taller than the sequencer's drawer, which clips what
// overflows it, so its title and first shortcuts were cut off.
test.describe("[UC-30] Sequencer shortcut list", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  test.beforeEach(async () => {
    testEnv = await createBeatStore();
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
    await window.getByTestId(`kit-item-${BEAT_KITS[0]}`).click();
    await window.waitForSelector('[data-testid="kit-editor"]');
    await openSequencer(window);
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await removeBeatStore(testEnv);
  });

  test("[UC-30] shows its top, and closes on Escape without leaving the kit", async () => {
    await window.getByTestId("sequencer-keys-button").click();
    const list = window.getByTestId("sequencer-keys-overlay");
    await expect(list).toBeFocused();

    // Visible in the window and not clipped by any element around it
    await expect(list).toBeInViewport({ ratio: 1 });
    await expect(list.getByText("Sequencer shortcuts")).toBeInViewport({
      ratio: 1,
    });

    await window.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(window.getByTestId("kit-editor")).toBeVisible();
  });
});

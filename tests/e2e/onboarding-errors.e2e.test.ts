import { _electron as electron } from "@playwright/test";
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";

import { appEnv } from "../utils/e2e-app-env";
import { approveLocalStorePrompts } from "../utils/e2e-dialogs";
import { expect, test } from "../utils/e2e-error-guard";

/**
 * Onboarding Error Recovery E2E Tests
 *
 * Tests high-severity error scenarios in the wizard/onboarding flow:
 * 1. SD card with no valid kit folders
 * 2. An empty library opens on the kit browser
 * 3. A target that already holds a library is refused and left intact, and
 *    another can be chosen
 */
test.describe("Onboarding Error Recovery E2E Tests", () => {
  // These tests make setup fail on purpose, and the wizard shows and logs it
  test.use({
    expectedMessages: {
      "each test starts with no local store, so the wizard opens": {
        pattern: /No local store configured/,
        sources: ["main-stdout"],
      },
      "the test points setup at an SD card with no kit folders": {
        pattern: /No kit folders found in .*romper-e2e-invalid-sdcard-/,
        sources: ["ui", "renderer-console"],
      },
      "the test sets up in a folder that already holds a store (RE-10)": {
        pattern: /This folder already holds a Romper library/,
        sources: ["ui", "renderer-console"],
      },
    },
  });

  // Each test manages its own Electron app lifecycle since environment varies per scenario
  let tempDirs: string[] = [];

  test.afterEach(async () => {
    // Clean up all temp directories created during the test
    for (const dir of tempDirs) {
      await fs.remove(dir).catch(() => {});
    }
    tempDirs = [];
  });

  /**
   * Helper to create a unique temp directory and track it for cleanup.
   */
  async function createTempDir(prefix: string): Promise<string> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  /**
   * Helper to launch Electron with its own empty settings, so no store is
   * configured and the setup wizard opens.
   */
  async function launchWizardApp(env: Record<string, string>) {
    const userData = await createTempDir("romper-e2e-userdata-");
    const electronApp = await electron.launch({
      args: [
        "dist/electron/main/index.js",
        ...(process.env.CI ? ["--no-sandbox", "--disable-setuid-sandbox"] : []),
      ],
      env: appEnv({
        ROMPER_USER_DATA_DIR: userData,
        ...env,
      }),
      timeout: 30000,
    });

    // Tests type the target path, which main asks the user to approve (RE-03)
    await approveLocalStorePrompts(electronApp);

    const window = await electronApp.firstWindow();

    window.on("console", (msg) => {
      if (msg.type() === "error") {
        console.error(`[renderer error] ${msg.text()}`);
      }
    });

    await window.waitForLoadState("domcontentloaded");

    // Wait for wizard to appear and be interactive
    await window.waitForSelector('[data-testid="local-store-wizard"]', {
      state: "visible",
      timeout: 10000,
    });
    await window.waitForSelector('[data-testid="wizard-source-blank"]', {
      state: "visible",
      timeout: 5000,
    });

    return { electronApp, window };
  }

  test("[UC-01] should show error when SD card has no valid kit folders", async () => {
    // Create an SD card directory with files that are NOT valid kit folders
    const fakeSdCard = await createTempDir("romper-e2e-invalid-sdcard-");
    await fs.writeFile(
      path.join(fakeSdCard, "readme.txt"),
      "This is not a kit folder",
    );
    await fs.ensureDir(path.join(fakeSdCard, "photos"));
    await fs.ensureDir(path.join(fakeSdCard, ".hidden"));

    const { electronApp, window } = await launchWizardApp({
      ROMPER_SDCARD_PATH: fakeSdCard,
    });

    try {
      // Click the SD card source button
      const sdCardButton = window.locator(
        '[data-testid="wizard-source-sdcard"]',
      );
      await sdCardButton.click();

      // Wait for the error message to appear
      const errorElement = window.locator('[data-testid="wizard-error"]');
      await errorElement.waitFor({ state: "visible", timeout: 10000 });

      // Verify the error message mentions missing kit folders
      const errorText = await errorElement.textContent();
      expect(errorText).toBeTruthy();
      expect(errorText!.toLowerCase()).toContain("no kit folders");
      console.log(
        `[E2E Onboarding Error] SD card error message: "${errorText}"`,
      );

      // It says so before Set Up, which waits for a card with kits
      await expect(
        window.locator('[data-testid="wizard-initialize-btn"]'),
      ).toBeDisabled();

      // Another choice clears it, and setup can go ahead
      await window.locator('[data-testid="wizard-source-blank"]').click();
      await expect(errorElement).toHaveCount(0);
      await expect(
        window.locator('[data-testid="wizard-initialize-btn"]'),
      ).toBeEnabled();
    } finally {
      await electronApp.close();
    }
  });

  test("[UC-03] an empty library opens on the kit browser, ready for a kit", async () => {
    const { electronApp, window } = await launchWizardApp({});
    try {
      const targetPath = await createTempDir("romper-e2e-blank-");
      await window.locator('[data-testid="wizard-source-blank"]').click();
      await window.fill("#local-store-path-input", targetPath);
      await window.locator('[data-testid="wizard-initialize-btn"]').click();

      await expect(
        window.locator('[data-testid="local-store-wizard"]'),
      ).toHaveCount(0, { timeout: 15000 });
      await expect(window.getByText("Add Kit")).toBeVisible();
      expect(
        await fs.pathExists(
          path.join(targetPath, ".romperdb", "romper.sqlite"),
        ),
      ).toBe(true);
    } finally {
      await electronApp.close();
    }
  });

  test("[UC-01] [UC-02] [UC-03] should refuse a target that already has a local store (RE-10)", async () => {
    const targetPath = await createTempDir("romper-e2e-existing-store-");
    const dbFile = path.join(targetPath, ".romperdb", "romper.sqlite");
    await fs.outputFile(dbFile, "existing user data");

    const { electronApp, window } = await launchWizardApp({});

    try {
      await window.locator('[data-testid="wizard-source-blank"]').click();
      await window.waitForSelector("#local-store-path-input", {
        state: "visible",
        timeout: 5000,
      });
      await window.fill("#local-store-path-input", targetPath);

      const initButton = window.locator(
        '[data-testid="wizard-initialize-btn"]',
      );
      await initButton.waitFor({ state: "visible", timeout: 5000 });
      await initButton.click();

      const errorElement = window.locator('[data-testid="wizard-error"]');
      await errorElement.waitFor({ state: "visible", timeout: 10000 });
      await expect(errorElement).toContainText(
        "already holds a Romper library",
      );
      await expect(errorElement).toContainText("Open an Existing Library");

      // The existing store is untouched and nothing was moved aside
      expect(await fs.readFile(dbFile, "utf-8")).toBe("existing user data");
      const entries = await fs.readdir(targetPath);
      expect(entries).toEqual([".romperdb"]);

      // The folder can still be changed, and the refusal goes with it
      const another = path.join(targetPath, "another");
      await window.fill("#local-store-path-input", another);
      await expect(errorElement).toHaveCount(0);
      await initButton.click();
      await expect(
        window.locator('[data-testid="local-store-wizard"]'),
      ).toHaveCount(0, { timeout: 15000 });
      expect(await fs.pathExists(path.join(another, ".romperdb"))).toBe(true);
    } finally {
      await electronApp.close();
    }
  });
});

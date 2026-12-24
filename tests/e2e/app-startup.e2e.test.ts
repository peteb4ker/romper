import { type ElectronApplication } from "@playwright/test";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { _electron as electron } from "playwright";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

const MAIN = "dist/electron/main/index.js";

test.describe("[Q-02] [Q-03] App startup", () => {
  let electronApp: ElectronApplication;
  let testEnv: E2ETestEnvironment;

  test.beforeEach(async () => {
    testEnv = await extractE2EFixture();
    electronApp = await electron.launch({
      args: [MAIN],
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

  test("a second copy quits and tells the first (#898)", async () => {
    await electronApp.evaluate(({ app }) => {
      const seen = globalThis as { secondInstances?: number };
      seen.secondInstances = 0;
      app.on("second-instance", () => {
        seen.secondInstances = (seen.secondInstances ?? 0) + 1;
      });
    });

    // In Node, the electron package is the path of its executable
    const executable = createRequire(import.meta.url)("electron") as string;
    const second = spawn(executable, [MAIN], {
      env: appEnv(testEnv.environment),
      stdio: "ignore",
    });
    const exitCode = await new Promise((resolve, reject) => {
      second.once("error", reject);
      second.once("exit", resolve);
    });

    expect(exitCode).toBe(0);
    await expect
      .poll(() =>
        electronApp.evaluate(
          () =>
            (globalThis as { secondInstances?: number }).secondInstances ?? 0,
        ),
      )
      .toBe(1);
    expect(electronApp.windows()).toHaveLength(1);
  });

  test("the page can't get the microphone or notifications (#907)", async () => {
    const window = await electronApp.firstWindow();
    const states = await window.evaluate(async () =>
      Promise.all(
        ["microphone", "camera", "geolocation", "notifications"].map(
          async (name) =>
            (
              await navigator.permissions.query({
                name: name as PermissionName,
              })
            ).state,
        ),
      ),
    );
    expect(states).toEqual(["denied", "denied", "denied", "denied"]);
  });
});

import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "playwright";

import type { E2ETestEnvironment } from "../utils/e2e-fixture-extractor";

import { createBeatStore, removeBeatStore } from "../utils/beat-store";
import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";

type ProbeWindow = { __starts: number[] } & typeof globalThis;

test.describe("[UC-30] Previewing a kit from the kit browser", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  const button = (kit: string) =>
    window.getByTestId(`kit-item-${kit}`).getByTestId("preview-kit-button");
  const starts = () =>
    window.evaluate(() => (globalThis as ProbeWindow).__starts);

  test.beforeEach(async () => {
    testEnv = await createBeatStore();
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
    await window.waitForSelector('[data-testid="kits-view"]', {
      timeout: 10000,
    });
    // When each sound is due, on the audio clock
    await window.evaluate(() => {
      const starts: number[] = [];
      (globalThis as ProbeWindow).__starts = starts;
      const proto = AudioBufferSourceNode.prototype;
      const { start } = proto;
      proto.start = function (this: AudioBufferSourceNode, ...args) {
        starts.push(Math.max(args[0] ?? 0, this.context.currentTime));
        return start.apply(this, args);
      } as typeof proto.start;
    });
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await removeBeatStore(testEnv);
  });

  test("plays a kit's beat in time, switches kits, and stops", async () => {
    await button("B1").click();
    await expect(button("B1")).toHaveAttribute("title", "Stop preview");
    // More than a bar: B1 has 15 hits in each
    await expect
      .poll(async () => (await starts()).length, { timeout: 10000 })
      .toBeGreaterThan(24);
    const sixteenth = 60 / 128 / 4;
    const all = await starts();
    for (const at of all) {
      const steps = (at - all[0]) / sixteenth;
      expect(Math.abs(steps - Math.round(steps))).toBeLessThan(0.1);
    }
    await expect(window.getByTestId("kit-grid")).toBeVisible();

    await button("B2").click();
    await expect(button("B1")).toHaveAttribute("title", "Preview kit");
    await expect(button("B2")).toHaveAttribute("title", "Stop preview");

    await window.keyboard.press("Escape");
    await expect(button("B2")).toHaveAttribute("title", "Preview kit");
    const stoppedAt = (await starts()).length;
    await window.waitForTimeout(600);
    expect((await starts()).length).toBe(stoppedAt);
  });

  test("opening a kit stops the preview", async () => {
    await button("A0").click();
    await expect.poll(async () => (await starts()).length).toBeGreaterThan(2);
    await window.getByTestId("kit-item-B1").click();
    await window.waitForSelector('[data-testid="kit-editor"]');
    const openedAt = (await starts()).length;
    await window.waitForTimeout(600);
    expect((await starts()).length).toBe(openedAt);
  });
});

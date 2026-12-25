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
import { openStoreDb } from "../utils/e2e-store-db";

type ProbeWindow = { __sounds: Sound[] } & typeof globalThis;

/** When a sound starts and, once told to, stops, in seconds */
interface Sound {
  start: number;
  stop: null | number;
}

// What an earlier action in the kit editor leaves behind must not change
// what the sequencer plays, shows or saves later.
test.describe("The sequencer after earlier actions", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  test.beforeEach(async () => {
    testEnv = await createBeatStore();
    const db = openStoreDb(testEnv.localStorePath);
    try {
      // The kick on every step, always its first sample, at one tempo
      const row = new Array(16).fill(84);
      const off = new Array(16).fill(0);
      db.prepare(
        "UPDATE kits SET bpm = 120, swing = 50, sequence_order = 'A', step_pattern = ?",
      ).run(JSON.stringify([row, off, off, off]));
      db.exec("UPDATE voices SET sample_mode = 'first'");
    } finally {
      db.close();
    }
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
    await openKit();
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await removeBeatStore(testEnv);
  });

  async function openKit() {
    await window.getByTestId(`kit-item-${BEAT_KITS[0]}`).click();
    await window.waitForSelector('[data-testid="kit-editor"]');
    await openSequencer(window);
  }

  const saved = () => {
    const db = openStoreDb(testEnv.localStorePath, { readOnly: true });
    try {
      const kit = db
        .prepare("SELECT slice_steps, step_pattern FROM kits WHERE name = ?")
        .get(BEAT_KITS[0]) as Record<string, null | string>;
      return {
        kickSlices: (JSON.parse(kit.slice_steps ?? "null")?.[0] ??
          []) as unknown[],
        pattern: kit.step_pattern,
      };
    } finally {
      db.close();
    }
  };

  test("[UC-29] [UC-30] a stopped preview doesn't silence the sequencer", async () => {
    await window.evaluate(() => {
      const sounds: Sound[] = [];
      (globalThis as ProbeWindow).__sounds = sounds;
      const bySource = new WeakMap<AudioBufferSourceNode, Sound>();
      const proto = AudioBufferSourceNode.prototype;
      const { start, stop } = proto;
      proto.start = function (this: AudioBufferSourceNode, ...args) {
        const at = args[0] ?? this.context.currentTime;
        const sound = { start: at, stop: null };
        bySource.set(this, sound);
        sounds.push(sound);
        return start.apply(this, args);
      } as typeof proto.start;
      proto.stop = function (this: AudioBufferSourceNode, when?: number) {
        const sound = bySource.get(this);
        if (sound) sound.stop = when ?? this.context.currentTime;
        return stop.call(this, when);
      } as typeof proto.stop;
    });
    const sounds = () =>
      window.evaluate(() => (globalThis as ProbeWindow).__sounds);

    const preview = window
      .getByRole("row", { name: /^Sample 1_Kick Boom/ })
      .getByRole("button")
      .first();
    await preview.click();
    await expect.poll(async () => (await sounds()).length).toBe(1);
    await preview.click();
    await expect.poll(async () => (await sounds())[0].stop).not.toBeNull();

    await window.getByTestId("play-step-sequencer").click();
    await expect
      .poll(async () => (await sounds()).length, { timeout: 10_000 })
      .toBeGreaterThan(6);
    const hits = (await sounds()).slice(1, 5);
    for (const hit of hits) {
      expect((hit.stop ?? Infinity) - hit.start).toBeGreaterThan(0.05);
    }
  });

  test("[UC-33] [Q-02] a slice changed just before leaving the kit isn't lost", async () => {
    await window.getByTestId("slice-toggle-0").click();
    const first = window.getByTestId("seq-step-0-0");
    await first.hover();
    await window.mouse.wheel(0, -100);
    await expect.poll(() => saved().kickSlices[0]).toBeTruthy();
    const slice = saved().kickSlices[0];
    await window.getByRole("button", { exact: true, name: "Back" }).click();

    await openKit();
    await window.getByTestId("seq-step-0-4").hover();
    await window.mouse.wheel(0, -100);
    await expect.poll(() => saved().kickSlices[4]).toBeTruthy();
    expect(saved().kickSlices[0]).toEqual(slice);
  });

  test("[Q-06] Tab skips the controls of a closed sequencer", async () => {
    const before = saved().pattern;
    const handle = window.getByTestId("kit-step-sequencer-handle");
    await handle.click();
    await expect(handle).toHaveAccessibleName(/^Show step sequencer/);
    await handle.focus();
    const drawer = window.getByTestId("kit-step-sequencer-drawer");
    for (let i = 0; i < 25; i++) {
      await window.keyboard.press("Tab");
      await expect(drawer.locator(":focus")).toHaveCount(0);
    }
    expect(saved().pattern).toBe(before);
  });
});

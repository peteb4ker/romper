import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "playwright";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";
import { openSequencer } from "../utils/e2e-sequencer";
import { openStoreDb } from "../utils/e2e-store-db";

/** One sixteenth at 120 BPM, in seconds */
const STEP = 0.125;

type ProbeWindow = { __starts: number[] } & typeof globalThis;

/** The steps saved for a voice (0-based), read from the store */
function savedRow(env: E2ETestEnvironment, kit: string, voice: number) {
  const db = openStoreDb(env.localStorePath, { readOnly: true });
  try {
    const row = db
      .prepare("SELECT step_pattern FROM kits WHERE name = ?")
      .get(kit) as { step_pattern: null | string };
    const pattern = JSON.parse(row.step_pattern ?? "null") as null | number[][];
    return pattern?.[voice] ?? new Array<number>(16).fill(0);
  } finally {
    db.close();
  }
}

test.describe("[UC-30] Making and keeping a beat", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  const pad = (voice: number, step: number) =>
    window.getByTestId(`seq-step-${voice}-${step}`);

  /** Drag across the pads with the mouse, as a person does */
  async function drag(voice: number, from: number, to: number) {
    const a = (await pad(voice, from).boundingBox())!;
    const b = (await pad(voice, to).boundingBox())!;
    await window.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await window.mouse.down();
    await window.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {
      steps: 6,
    });
    await window.mouse.up();
  }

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
    // Fixture kits A0 and B1 each have a kick on voice 1
    await window.getByTestId("kit-item-A0").click();
    await window.waitForSelector('[data-testid="kit-editor"]');
    await openSequencer(window);
    await window.getByTestId("beat-menu-button").click();
    await window.getByTestId("clear-beat").click();
    await expect(pad(0, 0)).toHaveAttribute("aria-pressed", "false");
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await cleanupE2EFixture(testEnv);
  });

  test("a drag paints a run of steps, erases it, and undoes as one edit", async () => {
    await drag(0, 2, 7);
    await expect
      .poll(() => savedRow(testEnv, "A0", 0).slice(0, 9))
      .toEqual([0, 0, 84, 84, 84, 84, 84, 84, 0]);

    await drag(0, 5, 3);
    await expect
      .poll(() => savedRow(testEnv, "A0", 0).slice(0, 9))
      .toEqual([0, 0, 84, 0, 0, 0, 84, 84, 0]);

    await window.getByTestId("kit-step-sequencer-grid").focus();
    await window.keyboard.press("ControlOrMeta+z");
    await expect
      .poll(() => savedRow(testEnv, "A0", 0).slice(0, 9))
      .toEqual([0, 0, 84, 84, 84, 84, 84, 84, 0]);
    await expect(pad(0, 4)).toHaveAttribute("aria-pressed", "true");
  });

  test("the beat plays on into the next kit, without being saved there", async () => {
    await drag(0, 0, 15);
    await expect
      .poll(() => savedRow(testEnv, "A0", 0).every((v) => v === 84))
      .toBe(true);
    const own = savedRow(testEnv, "B1", 0);

    await window.getByTestId("beat-menu-button").click();
    // Ticked once the setting has saved
    await window.getByTestId("keep-beat").click();
    await expect(window.getByTestId("keep-beat")).toBeChecked();
    await window.keyboard.press("Escape");
    await expect(window.getByTestId("beat-menu")).toHaveCount(0);

    await window.getByTestId("play-step-sequencer").click();
    const starts = () =>
      window.evaluate(() => (globalThis as ProbeWindow).__starts);
    await expect.poll(async () => (await starts()).length).toBeGreaterThan(8);

    await window.getByTitle(/^Next Kit/).click();
    await expect(window.getByTestId("carried-beat-bar")).toContainText(
      "This is A0's beat.",
    );
    const before = (await starts()).length;
    await expect
      .poll(async () => (await starts()).length)
      .toBeGreaterThan(before + 8);

    // Still in time: every sound since is a whole number of steps on
    const all = await starts();
    const steps = all.map((at) => (at - all[0]) / STEP);
    for (const step of steps.slice(before)) {
      expect(Math.abs(step - Math.round(step))).toBeLessThan(0.1);
    }
    expect(savedRow(testEnv, "B1", 0)).toEqual(own);

    await window.getByTestId("use-carried-beat").click();
    await expect(window.getByTestId("carried-beat-bar")).toHaveCount(0);
    await expect
      .poll(() => savedRow(testEnv, "B1", 0).every((v) => v === 84))
      .toBe(true);
  });

  test("swing delays the even steps, and says so when a beat has none", async () => {
    const swing = window.getByTestId("swing-input");
    const hint = window.getByText(/This beat has no hits on them/);
    await pad(0, 0).click();
    await swing.fill("60");
    await expect(hint).toBeVisible();

    await drag(0, 1, 7);
    await swing.fill("75");
    await window.getByTestId("play-step-sequencer").click();
    const starts = () =>
      window.evaluate(() => (globalThis as ProbeWindow).__starts);
    await expect.poll(async () => (await starts()).length).toBeGreaterThan(5);

    // Each pair of steps splits 75:25 rather than evenly
    const [first, second, third, fourth] = await starts();
    expect(second - first).toBeCloseTo(STEP * 1.5, 2);
    expect(third - second).toBeCloseTo(STEP * 0.5, 2);
    expect(fourth - third).toBeCloseTo(STEP * 1.5, 2);
  });

  test("BPM and swing change by dragging, and a click still types", async () => {
    const bpm = window.getByTestId("bpm-input");
    const swing = window.getByTestId("swing-input");
    const dragBy = async (field: typeof bpm, dy: number) => {
      const box = (await field.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await window.mouse.move(x, y);
      await window.mouse.down();
      await window.mouse.move(x, y + dy, { steps: 8 });
      await window.mouse.up();
    };

    await bpm.fill("120");
    await dragBy(bpm, -40);
    await expect(bpm).toHaveValue("140");
    await swing.fill("50");
    await dragBy(swing, -20);
    await expect(swing).toHaveValue("60");

    // Neither field keeps the keyboard, so Space plays
    await window.keyboard.press("Space");
    await expect(window.getByTestId("stop-step-sequencer")).toBeVisible();
    await window.keyboard.press("Space");

    await bpm.click();
    await window.keyboard.type("95");
    await expect(bpm).toHaveValue("95");

    const saved = () => {
      const db = openStoreDb(testEnv.localStorePath, { readOnly: true });
      try {
        return db
          .prepare("SELECT bpm, swing FROM kits WHERE name = 'A0'")
          .get();
      } finally {
        db.close();
      }
    };
    await expect.poll(saved).toEqual({ bpm: 95, swing: 60 });
  });
});

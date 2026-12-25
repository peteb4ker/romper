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

/** One sixteenth at 120 BPM, in seconds */
const STEP = 0.125;
/** A kit change can wait for the bar line after next, and for samples to load */
const CHANGEOVER = { timeout: 10_000 };

type ProbeWindow = { __starts: number[] } & typeof globalThis;

test.describe("[UC-31] Sequences A and B", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  /** Open the first kit's sequencer, after changing the store with `sql` */
  async function launch(...sql: string[]) {
    testEnv = await createBeatStore();
    const db = openStoreDb(testEnv.localStorePath);
    try {
      for (const statement of sql) db.exec(statement);
    } finally {
      db.close();
    }
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
    await window.getByTestId(`kit-item-${BEAT_KITS[0]}`).click();
    await window.waitForSelector('[data-testid="kit-editor"]');
    await openSequencer(window);
  }

  const saved = (kit: string) => {
    const db = openStoreDb(testEnv.localStorePath, { readOnly: true });
    try {
      return db.prepare("SELECT * FROM kits WHERE name = ?").get(kit) as Record<
        string,
        null | string
      >;
    } finally {
      db.close();
    }
  };

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await removeBeatStore(testEnv);
  });

  test("[UC-18] [UC-30] stepping through kits while it plays misses no step", async () => {
    // One sound on every step of every kit, all at one tempo
    const row = new Array(16).fill(84);
    const off = new Array(16).fill(0);
    await launch(
      `UPDATE kits SET bpm = 120, swing = 50, sequence_order = 'A',
        step_pattern = '${JSON.stringify([row, off, off, off])}'`,
    );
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
    const starts = () =>
      window.evaluate(() => (globalThis as ProbeWindow).__starts);

    await window.getByTestId("play-step-sequencer").click();
    for (const kit of BEAT_KITS.slice(1)) {
      await expect
        .poll(
          async () => window.getByTestId("held-kit").textContent(),
          CHANGEOVER,
        )
        .toBe("");
      const before = (await starts()).length;
      await expect
        .poll(async () => (await starts()).length)
        .toBeGreaterThan(before + 3);
      await window.getByTitle(/^Next Kit/).click();
      await expect(window.getByTestId("kit-editor")).toContainText(kit);
      await expect(window.getByTestId("held-kit")).toContainText(
        /^Playing \w+ until the next bar$/,
      );
    }
    await expect(window.getByTestId("held-kit")).toHaveText("", CHANGEOVER);
    const before = (await starts()).length;
    await expect
      .poll(async () => (await starts()).length)
      .toBeGreaterThan(before + 4);

    const all = await starts();
    const steps = all.map((at) => (at - all[0]) / STEP);
    steps.forEach((step, i) => expect(Math.abs(step - i)).toBeLessThan(0.1));
  });

  test("shows, plays in order and saves sequence B", async () => {
    await launch();
    await expect(window.getByTestId("sequence-order-AAAB")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // B adds a hit on step 16 of the snare; A has none
    const pad = window.getByTestId("seq-step-1-15");
    await expect(pad).toHaveAttribute("aria-pressed", "false");
    await window.keyboard.press("2");
    await expect(pad).toHaveAttribute("aria-pressed", "true");

    await pad.click();
    await expect
      .poll(() => JSON.parse(saved("A0").step_pattern_b ?? "[]")[1]?.[15])
      .toBe(0);
    await window.keyboard.press("1");
    await window.keyboard.press("ControlOrMeta+z");
    // Undo shows the sequence it changed
    await expect(window.getByTestId("show-sequence-B")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(pad).toHaveAttribute("aria-pressed", "true");

    await window.getByTestId("sequence-order-B").click();
    await expect.poll(() => saved("A0").sequence_order).toBe("B");
    await window.getByTestId("play-step-sequencer").click();
    await expect(
      window.getByRole("button", { name: "Show sequence B, playing" }),
    ).toBeVisible();

    // The grid has a playhead only while it shows the sequence that plays
    const playhead = window.getByTestId("seq-playhead-column");
    await expect(playhead).toHaveCount(1);
    await window.getByTestId("show-sequence-A").click();
    await expect(playhead).toHaveCount(0);
    await expect(
      window.getByTestId("show-sequence-B").getByTestId("sequence-playhead"),
    ).toHaveCount(1);
  });

  test("says an old beat's conditions didn't fit, once", async () => {
    await launch(
      "UPDATE kits SET sequence_was_approximated = 1 WHERE name = 'A0'",
    );
    await expect(window.getByTestId("sequence-note")).toBeVisible();
    await window.getByTestId("dismiss-sequence-note").click();
    await expect(window.getByTestId("sequence-note")).toHaveCount(0);
    expect(saved("A0").sequence_was_approximated).toBe(0);
  });

  test("[UC-30] tries a voice's next sample, and makes it the first", async () => {
    await launch();
    await expect(window.getByTestId("seq-row-sound-0")).toHaveAccessibleName(
      "Play Kick: 1_Kick Boom.wav",
    );
    await window.getByTestId("try-next-0").click();
    await expect(window.getByTestId("seq-trying-0")).toHaveText("2 of 3");
    await window.getByTestId("seq-voice-label-0").click();
    await window.getByTestId("make-first").click();
    await expect(window.getByTestId("seq-trying-0")).toHaveCount(0);
    await expect(window.getByTestId("seq-row-sound-0")).toHaveAccessibleName(
      "Play Kick: 1_Kick Dusty.wav",
    );
  });
});

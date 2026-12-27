import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "playwright";

import { createBeatStore, removeBeatStore } from "../utils/beat-store";
import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import { type E2ETestEnvironment } from "../utils/e2e-fixture-extractor";
import { openStoreDb } from "../utils/e2e-store-db";

/** Voice 4 of kit B1 is a steady 233 Hz stab, an A♯; its hat is noise */
const KIT = "B1";
const UNDO = process.platform === "darwin" ? "Meta+z" : "Control+z";

function savedSample(env: E2ETestEnvironment, voice: number) {
  const db = openStoreDb(env.localStorePath, { readOnly: true });
  try {
    return db
      .prepare(
        "SELECT trim_end_frames, tune_cents, tune_key FROM samples WHERE kit_name = ? AND voice_number = ?",
      )
      .get(KIT, voice) as {
      trim_end_frames: null | number;
      tune_cents: number;
      tune_key: null | string;
    };
  } finally {
    db.close();
  }
}

test.describe("[UC-38] Trimming and tuning", () => {
  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;

  test.beforeEach(async () => {
    testEnv = await createBeatStore();
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
    });
    window = await electronApp.firstWindow();
    await window.getByTestId(`kit-item-${KIT}`).click();
    await window.getByTestId("trim-and-tune-4-0").waitFor();
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await removeBeatStore(testEnv);
  });

  test("tunes and trims a sample from its waveform, and undoes both", async () => {
    await window.getByTestId("trim-and-tune-4-0").click();
    await expect(window.getByTestId("sample-panel-note")).toHaveText(
      "Sounds like A♯",
    );
    await window.getByTestId("tune-sample").click();
    await expect(window.getByTestId("sample-panel-note")).toHaveText("Was A♯");
    await expect(window.getByTestId("sample-tuning-4-0")).toHaveText("C");
    await expect.poll(() => savedSample(testEnv, 4).tune_key).toBe("C");
    expect(savedSample(testEnv, 4).tune_cents).toBeCloseTo(200, -1);

    const end = (await window.getByTestId("trim-end").boundingBox())!;
    const wave = (await window.getByTestId("trim-waveform").boundingBox())!;
    await window.mouse.move(end.x + end.width / 2, end.y + 20);
    await window.mouse.down();
    await window.mouse.move(wave.x + wave.width / 2, end.y + 20, { steps: 5 });
    await window.mouse.up();
    // Half of 0.35 seconds at 44.1 kHz, to the pixel
    await expect
      .poll(() => savedSample(testEnv, 4).trim_end_frames ?? 0)
      .toBeGreaterThan(7600);
    expect(savedSample(testEnv, 4).trim_end_frames).toBeLessThan(7850);

    // Escape closes the panel, not the kit
    await window.keyboard.press("Escape");
    await expect(window.getByTestId("sample-panel")).toHaveCount(0);
    await expect(window.getByTestId("kit-editor")).toBeVisible();

    await window.keyboard.press(UNDO);
    await expect
      .poll(() => savedSample(testEnv, 4))
      .toMatchObject({ trim_end_frames: null, tune_key: "C" });
    // A press is ignored while the undo before it is still finishing
    await expect(async () => {
      await window.keyboard.press(UNDO);
      await expect(window.getByTestId("sample-tuning-4-0")).toHaveCount(0, {
        timeout: 500,
      });
    }).toPass({ timeout: 5000 });
    await expect.poll(() => savedSample(testEnv, 4).tune_cents).toBe(0);
  });

  test("tunes a voice from its header, and says when it has no note", async () => {
    await window.getByTestId("trim-and-tune-4-0").hover();
    await window.getByTestId("tune-voice-4-key").selectOption("A");
    await expect(
      window.getByText("Stab: 1 sample tuned to A.", { exact: true }),
    ).toBeVisible();
    await expect(window.getByTestId("tune-voice-4")).toHaveText("Tuned to A");
    expect(savedSample(testEnv, 4).tune_key).toBe("A");

    await window.getByTestId("trim-and-tune-3-0").hover();
    await window.getByTestId("tune-voice-3").click();
    await expect(
      window.getByText(
        "No sample in Hats has a clear note, so nothing changed.",
      ),
    ).toBeVisible();

    await window.getByTestId("trim-and-tune-4-0").hover();
    await window.getByTestId("tune-voice-4").click();
    await expect(
      window.getByText("Stab is back at its original pitch."),
    ).toBeVisible();
    expect(savedSample(testEnv, 4).tune_cents).toBe(0);
  });
});

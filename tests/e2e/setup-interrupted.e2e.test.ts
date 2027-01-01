import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "@playwright/test";
import fs from "fs-extra";
import os from "node:os";
import path from "node:path";

import { appEnv } from "../utils/e2e-app-env";
import { chooseFolderInOpenDialog } from "../utils/e2e-dialogs";
import { expect, test } from "../utils/e2e-error-guard";
import { encodeTestWav, sine } from "../validation/support/wav";

/**
 * Setup that doesn't get to finish: the window is closed part way, or the
 * app is killed. Neither may leave a library that looks whole but isn't, or
 * a folder that can't be set up again.
 */
test.describe("[UC-01] setup that is interrupted", () => {
  test.use({
    expectedMessages: {
      "a half-built library, or a folder on the card, is refused": {
        pattern:
          /didn't finish setting up|can't go on the card|already holds kit folders/,
        sources: ["ui", "renderer-console"],
      },
      "each launch starts with no local store, so setup opens": {
        pattern: /No local store configured/,
        sources: ["main-stdout"],
      },
      // Main cancels the copy, and the window can log that before it closes
      "Stop and Quit cancels the copy that's running": {
        pattern: /Couldn't copy kit \w+ from the card: Setup cancelled/,
        sources: ["renderer-console"],
      },
    },
  });

  const KITS = [..."ABCDEFGHIJKLMNOPQRST"].flatMap((bank) =>
    Array.from({ length: 10 }, (_, n) => `${bank}${n}`),
  );

  let app: ElectronApplication;
  let window: Page;
  let dir: string;
  let card: string;
  let store: string;

  test.beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "romper-e2e-stopped-"));
    card = path.join(dir, "RAMPLE");
    store = path.join(dir, "store");
    const wav = encodeTestWav([sine(220, 0.05, 44100)]);
    // Enough files that setup is still copying when it's interrupted
    for (const kit of KITS) {
      for (let n = 1; n <= 8; n++) {
        fs.outputFileSync(path.join(card, kit, `1 HIT ${n}.wav`), wav);
      }
    }
    await launch();
  });

  test.afterEach(async () => {
    await app?.close().catch(() => {});
    await fs.remove(dir).catch(() => {});
  });

  async function launch() {
    app = await electron.launch({
      args: [
        "dist/electron/main/index.js",
        ...(process.env.CI ? ["--no-sandbox", "--disable-setuid-sandbox"] : []),
      ],
      env: appEnv(
        {
          ROMPER_SDCARD_PATH: card,
          ROMPER_USER_DATA_DIR: path.join(dir, "user-data"),
        },
        { omit: ["ROMPER_LOCAL_PATH"] },
      ),
      timeout: 30000,
    });
    await answerQuestions("Use This Folder");
    window = await app.firstWindow();
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toBeVisible({ timeout: 15000 });
  }

  /** Answers main's message boxes with the button named, and counts them */
  async function answerQuestions(button: string) {
    await app.evaluate(({ dialog }, label) => {
      const asked: string[] = [];
      (globalThis as unknown as { __asked: string[] }).__asked = asked;
      dialog.showMessageBox = (async (
        _win: unknown,
        options: { buttons: string[]; message: string },
      ) => {
        asked.push(options.message);
        return {
          checkboxChecked: false,
          response: options.buttons.indexOf(label),
        };
      }) as unknown as typeof dialog.showMessageBox;
    }, button);
  }

  const asked = () =>
    app.evaluate(
      () => (globalThis as unknown as { __asked: string[] }).__asked,
    );

  const closeWindow = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].close(),
    );

  const kitsIn = async (folder: string) =>
    (await fs.readdir(folder).catch((): string[] => [])).filter((name) =>
      KITS.includes(name),
    );

  async function setUp(folder: string) {
    await window.locator('[data-testid="wizard-source-sdcard"]').click();
    await window.locator("#local-store-path-input").fill(folder);
    await window.locator('[data-testid="wizard-initialize-btn"]').click();
  }

  /** Sets up, and comes back while the kits are being copied */
  async function startCopying() {
    await setUp(store);
    await expect
      .poll(async () => (await kitsIn(store)).length, {
        intervals: [10],
        timeout: 15000,
      })
      .toBeGreaterThan(2);
  }

  async function expectWholeLibrary() {
    await expect(
      window.locator('[data-testid="local-store-wizard"]'),
    ).toHaveCount(0, { timeout: 30000 });
    await expect(window.locator('[data-testid="kit-item-A0"]')).toBeVisible();
    expect(await kitsIn(store)).toHaveLength(KITS.length);
    expect(await fs.pathExists(path.join(store, ".romper-setup.json"))).toBe(
      false,
    );
  }

  test("closing the window asks first, and can carry on", async () => {
    await startCopying();
    await answerQuestions("Keep Setting Up");
    await closeWindow();

    await expect
      .poll(asked)
      .toEqual(["Romper is still setting up your library"]);
    await expectWholeLibrary();
  });

  test("Stop and Quit leaves nothing behind", async () => {
    await startCopying();
    await answerQuestions("Stop and Quit");
    const exited = new Promise((resolve) =>
      app.process().once("exit", resolve),
    );
    await closeWindow();
    await exited;
    expect(await fs.readdir(store)).toEqual([]);

    await launch();
    await setUp(store);
    await expectWholeLibrary();
  });

  test("a library left half built isn't opened, and can be set up again", async () => {
    await startCopying();
    const exited = new Promise((resolve) =>
      app.process().once("exit", resolve),
    );
    // By main's own process ID: on Windows, Playwright starts Electron
    // through a shell, and killing that leaves Romper running
    process.kill(await app.evaluate(() => process.pid), "SIGKILL");
    await exited;
    expect((await kitsIn(store)).length).toBeGreaterThan(0);
    await fs.writeFile(path.join(store, "notes.txt"), "mine");

    await launch();
    await chooseFolderInOpenDialog(app, store);
    await window.locator('[data-testid="choose-existing-store-btn"]').click();
    await expect(window.locator('[data-testid="wizard-error"]')).toContainText(
      "didn't finish setting up",
    );

    await setUp(store);
    await expectWholeLibrary();
    expect(await fs.readFile(path.join(store, "notes.txt"), "utf8")).toBe(
      "mine",
    );
  });

  test("a folder on the card, or one with kits in it, is refused untouched", async () => {
    const error = window.locator('[data-testid="wizard-error"]');
    await setUp(path.join(card, "romper"));
    await expect(error).toContainText("can't go on the card");
    expect(await fs.pathExists(path.join(card, "romper"))).toBe(false);

    const mine = path.join(dir, "mine");
    await fs.outputFile(path.join(mine, "A0", "1 MINE.wav"), "mine");
    await setUp(mine);
    await expect(error).toContainText("already holds kit folders, such as A0");
    expect(await fs.readdir(mine)).toEqual(["A0"]);
    expect(await fs.readdir(path.join(mine, "A0"))).toEqual(["1 MINE.wav"]);
  });
});

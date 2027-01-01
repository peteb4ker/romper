// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  appFolder,
  checkAppFolder,
  devToolsEndpoint,
  evaluatedValue,
  smokeEnv,
  windowProblems,
} from "../smoke-packaged-app.mjs";

// #626: the packaged-app smoke test launched the app without its own
// settings folder, so a local run wrote the installed app's settings.
describe("[Q-07] packaged-app smoke test environment", () => {
  const root = path.join("tmp", "romper-smoke-abc");

  it("gives the app its own settings folder inside the run's temp folder", () => {
    const env = smokeEnv({}, root);

    expect(env.ROMPER_USER_DATA_DIR).toBe(path.join(root, "user-data"));
    expect(env.ROMPER_HEADLESS).toBe("true");
    expect(env.ROMPER_LOCAL_PATH).toBe(path.join(root, "store"));
    expect(env.ROMPER_SDCARD_PATH).toBe(path.join(root, "card"));
  });

  it("replaces a settings folder or headless flag inherited from the caller", () => {
    const env = smokeEnv(
      {
        PATH: "/usr/bin",
        ROMPER_HEADLESS: "false",
        ROMPER_USER_DATA_DIR: "/installed/app/settings",
      },
      root,
    );

    expect(env.ROMPER_USER_DATA_DIR).toBe(path.join(root, "user-data"));
    expect(env.ROMPER_HEADLESS).toBe("true");
    expect(env.PATH).toBe("/usr/bin");
  });

  it("keeps everything the app writes under the run's temp folder", () => {
    const env = smokeEnv({}, root);

    for (const key of [
      "ROMPER_LOCAL_PATH",
      "ROMPER_SDCARD_PATH",
      "ROMPER_USER_DATA_DIR",
    ] as const) {
      expect(path.relative(root, env[key]!)).not.toMatch(/^\.\./);
    }
  });
});

// #464: the smoke test checks the packaged app folder holds what the app
// loads and nothing the packaging allowlist leaves out
describe("[Q-05] packaged-app smoke test app folder check", () => {
  const REQUIRED = [
    "package.json",
    "dist/electron/main/index.js",
    "dist/electron/main/db/migrations/meta/_journal.json",
    "dist/electron/preload/index.cjs",
    "dist/renderer/index.html",
    "node_modules/better-sqlite3/package.json",
    "node_modules/drizzle-orm/package.json",
  ];
  let appDir: string | undefined;

  function makeAppFolder(files: string[]): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "romper-app-folder-"));
    appDir = dir;
    for (const file of files) {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), "");
    }
    return dir;
  }

  afterEach(() => {
    if (appDir) fs.rmSync(appDir, { force: true, recursive: true });
    appDir = undefined;
  });

  it("finds resources/app from the executable on each platform", () => {
    const mac = path.join("out", "Romper.app", "Contents", "MacOS", "romper");
    expect(appFolder(mac)).toBe(
      path.resolve("out", "Romper.app", "Contents", "Resources", "app"),
    );
    const linux = path.join("out", "Romper-linux-x64", "romper");
    expect(appFolder(linux)).toBe(
      path.resolve("out", "Romper-linux-x64", "resources", "app"),
    );
  });

  it("passes a folder with the build output, package.json and node_modules", () => {
    expect(checkAppFolder(makeAppFolder([...REQUIRED, "LICENSE"]))).toEqual([]);
  });

  it("reports repo files that shouldn't ship", () => {
    const dir = makeAppFolder([...REQUIRED, ".env.local", "BACKLOG.md"]);
    fs.mkdirSync(path.join(dir, "docs"));

    expect(checkAppFolder(dir)).toEqual([
      "unexpected .env.local",
      "unexpected BACKLOG.md",
      "unexpected docs",
    ]);
  });

  it("reports a missing migrations folder or native module", () => {
    const dir = makeAppFolder(
      REQUIRED.filter(
        (file) => !file.includes("migrations") && !file.includes("sqlite"),
      ),
    );

    expect(checkAppFolder(dir)).toEqual([
      "missing dist/electron/main/db/migrations/meta/_journal.json",
      "missing node_modules/better-sqlite3/package.json",
    ]);
  });
});

// GHSA-378q-8jmr-34x8: the fuse that stops a file:// page reading local
// files exists only in a packaged build, and a blank window passed the
// smoke test, so it reads the window too
describe("[Q-03] packaged-app smoke test window check", () => {
  const good = {
    fonts: ["Inter", "JetBrains Mono"],
    href: "app://romper/index.html#/kits",
    localFile: "refused",
    rendered: true,
  };

  it("finds the DevTools endpoint Chromium logs", () => {
    expect(
      devToolsEndpoint(
        "[Startup] ...\nDevTools listening on ws://127.0.0.1:53211/devtools/browser/0b1c\n",
      ),
    ).toBe("http://127.0.0.1:53211");
    expect(devToolsEndpoint("[Startup] App is starting...")).toBeNull();
  });

  it("passes the app's own page, drawn, with fonts, that can't read a local file", () => {
    expect(windowProblems(good)).toEqual([]);
  });

  it("fails a window loaded from file:// or anywhere else", () => {
    expect(
      windowProblems({
        ...good,
        href: "file:///Applications/Romper.app/Contents/Resources/app/dist/renderer/index.html",
      }),
    ).toEqual([
      "the window loaded file:///Applications/Romper.app/Contents/Resources/app/dist/renderer/index.html, not app://romper/",
    ]);
    expect(
      windowProblems({ ...good, href: "app://romper.evil/" }),
    ).toHaveLength(1);
  });

  it("fails a blank window, or one without its fonts", () => {
    expect(windowProblems({ ...good, fonts: [], rendered: false })).toEqual([
      "the window is blank",
      "the window loaded no fonts",
    ]);
  });

  it("fails a window that could read a local file", () => {
    expect(windowProblems({ ...good, localFile: "read, status 200" })).toEqual([
      "the window could read a local file (read, status 200)",
    ]);
  });

  it("returns what the page's script saw", () => {
    expect(evaluatedValue({ result: { result: { value: good } } })).toBe(good);
  });

  it("says why DevTools or the page's script failed", () => {
    expect(() =>
      evaluatedValue({
        error: { message: "Inspected target navigated or closed" },
      }),
    ).toThrow("Inspected target navigated or closed");
    expect(() =>
      evaluatedValue({
        result: { exceptionDetails: { text: "Uncaught" }, result: {} },
      }),
    ).toThrow("Uncaught");
  });
});

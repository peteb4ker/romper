import { type ElectronApplication, type Page } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { _electron as electron } from "playwright";

import { appEnv } from "../utils/e2e-app-env";
import { expect, test } from "../utils/e2e-error-guard";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "../utils/e2e-fixture-extractor";

/**
 * The renderer is untrusted: script running in it must not read local
 * files except through the IPC channels the main process checks, and must
 * not reach the user's browser with a link Romper doesn't make
 * (GHSA-378q-8jmr-34x8). A window loaded from file:// could read any file
 * the user can; the window is served from app://romper instead.
 */

/** What each way of reading a URL from the page returned */
type ReadResults = Record<string, string>;

/**
 * Try to read `url` from the page in every way a page can load a
 * resource. A read that returns the file's contents reports "READ: ...";
 * anything else is a failure to read.
 */
async function readFromPage(page: Page, url: string): Promise<ReadResults> {
  return page.evaluate(async (target) => {
    const out: Record<string, string> = {};
    const withTimeout = <T>(promise: Promise<T>) =>
      Promise.race([
        promise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("timed out")), 2000),
        ),
      ]);
    const attempt = async (name: string, read: () => Promise<string>) => {
      try {
        out[name] = `READ: ${await withTimeout(read())}`;
      } catch (error) {
        out[name] = `failed: ${String(error)}`;
      }
    };

    await attempt("fetch", async () => (await fetch(target)).text());
    await attempt(
      "XMLHttpRequest",
      () =>
        new Promise((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open("GET", target);
          xhr.onload = () => resolve(xhr.responseText);
          xhr.onerror = () => reject(new Error("xhr error"));
          xhr.send();
        }),
    );
    await attempt(
      "img + canvas",
      () =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 1;
            const context = canvas.getContext("2d")!;
            context.drawImage(img, 0, 0);
            resolve(context.getImageData(0, 0, 1, 1).data.join(","));
          };
          img.onerror = () => reject(new Error("img error"));
          img.src = target;
        }),
    );
    await attempt(
      "iframe",
      () =>
        new Promise((resolve, reject) => {
          const frame = document.createElement("iframe");
          frame.style.display = "none";
          frame.onload = () => {
            const text = frame.contentDocument?.body?.textContent;
            frame.remove();
            if (text) resolve(text);
            else reject(new Error("no readable content"));
          };
          frame.onerror = () => reject(new Error("iframe error"));
          frame.src = target;
          document.body.append(frame);
        }),
    );
    await attempt(
      "Worker",
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker(target);
          worker.onmessage = (event) => resolve(String(event.data));
          worker.onerror = () => reject(new Error("worker error"));
        }),
    );
    await attempt("import()", async () =>
      String(
        ((await import(/* @vite-ignore */ target)) as { secret?: string })
          .secret,
      ),
    );
    return out;
  }, url);
}

test.describe("[Q-03] The renderer can't read local files or open any site (GHSA-378q-8jmr-34x8)", () => {
  test.use({
    expectedMessages: {
      "Chromium logs each local file the page isn't allowed to load": {
        pattern: /Not allowed to load local resource: file:/,
        sources: ["renderer-console"],
      },
      "the main process logs the link it refused to open": {
        pattern: /\[Security\] Refused to open/,
        sources: ["main-stderr"],
      },
      "the page's Content-Security-Policy refuses the file: URLs": {
        pattern: /Content Security Policy|URL scheme "file" is not supported/,
        sources: ["renderer-console", "pageerror"],
      },
      "the refused reads fail in the page": {
        pattern:
          /Failed to (fetch|load module script)|dynamically imported module/,
        sources: ["renderer-console", "pageerror"],
      },
    },
  });

  let electronApp: ElectronApplication;
  let window: Page;
  let testEnv: E2ETestEnvironment;
  let secretDir: string;

  test.beforeEach(async () => {
    testEnv = await extractE2EFixture();
    // Outside the local store, the SD card and every other folder the app
    // is pointed at
    secretDir = fs.mkdtempSync(path.join(os.tmpdir(), "romper-not-shared-"));
    electronApp = await electron.launch({
      args: ["dist/electron/main/index.js"],
      env: appEnv(testEnv.environment),
      timeout: 30000,
    });
    window = await electronApp.firstWindow();
    await window.waitForSelector('[data-testid="kits-view"]', {
      timeout: 10000,
    });
  });

  test.afterEach(async () => {
    await electronApp?.close();
    if (testEnv) await cleanupE2EFixture(testEnv);
    fs.rmSync(secretDir, { force: true, recursive: true });
  });

  test("reads no file outside the app's folders, in any way a page can", async () => {
    // Allow for the reads that time out rather than fail
    test.setTimeout(90_000);
    const secret = `romper-secret-${Date.now()}`;
    fs.writeFileSync(
      path.join(secretDir, "secret.html"),
      `<body>${secret}</body>`,
    );
    fs.writeFileSync(
      path.join(secretDir, "secret-worker.js"),
      `postMessage(${JSON.stringify(secret)});`,
    );
    fs.writeFileSync(
      path.join(secretDir, "secret.mjs"),
      `export const secret = ${JSON.stringify(secret)};`,
    );
    // A 1x1 PNG, so an image that loads could be read back from a canvas
    fs.writeFileSync(
      path.join(secretDir, "secret.png"),
      Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        "base64",
      ),
    );

    const results: Record<string, ReadResults> = {};
    for (const name of fs.readdirSync(secretDir)) {
      results[name] = await readFromPage(
        window,
        pathToFileURL(path.join(secretDir, name)).href,
      );
    }
    // The app's own files, read as local files rather than as the app
    results["dist/renderer/index.html"] = await readFromPage(
      window,
      pathToFileURL(path.resolve("dist/renderer/index.html")).href,
    );

    const reads = Object.entries(results).flatMap(([file, byWay]) =>
      Object.entries(byWay)
        .filter(([, result]) => result.startsWith("READ"))
        .map(([way, result]) => `${file} via ${way}: ${result.slice(0, 60)}`),
    );
    expect(reads).toEqual([]);
    // The page is still the app, on its own scheme, and can read its own
    // files: the reads above failed for being local files, not for fetch
    // being broken
    expect(new URL(window.url()).protocol).toBe("app:");
    expect(
      await window.evaluate(async () => (await fetch("./index.html")).ok),
    ).toBe(true);
    await expect(window.getByTestId("kits-view")).toBeVisible();
  });

  test("opens only Romper's own links in the browser, and only from the app", async () => {
    // Record what would reach the user's browser instead of opening it
    await electronApp.evaluate(({ shell }) => {
      const opened: string[] = [];
      (globalThis as { __opened?: string[] }).__opened = opened;
      shell.openExternal = (url: string) => {
        opened.push(url);
        return Promise.resolve();
      };
    });
    const opened = () =>
      electronApp.evaluate(
        () => (globalThis as { __opened?: string[] }).__opened ?? [],
      );
    expect(await opened()).toEqual([]);

    await window.evaluate(() => {
      globalThis.open("https://example.com/?data=1", "_blank");
      globalThis.open("http://github.com/peteb4ker/romper", "_blank");
      globalThis.open("https://github.com/someone-else/romper", "_blank");
      globalThis.open("https://github.com/peteb4ker/romper/issues", "_blank");
    });
    const viaIpc = await window.evaluate(() =>
      Promise.all([
        globalThis.electronAPI.openExternal("https://example.com/?data=2"),
        globalThis.electronAPI.openExternal(
          "https://squarp.net/rample/manual/",
        ),
      ]),
    );

    await expect
      .poll(opened)
      .toEqual([
        "https://github.com/peteb4ker/romper/issues",
        "https://squarp.net/rample/manual/",
      ]);
    expect(viaIpc.map((result) => result.success)).toEqual([false, true]);
    // Refused links don't navigate the window away from the app either
    expect(new URL(window.url()).protocol).toBe("app:");
  });
});

#!/usr/bin/env node
/**
 * Launch a packaged Romper build and wait for it to start its updater.
 * Unit and e2e tests run the unpackaged app, where the
 * updater is skipped, so only a packaged run shows it loads.
 *
 *   node scripts/smoke-packaged-app.mjs <path to the app's executable>
 *
 * The app runs hidden against a copy of the e2e fixture store, an empty
 * folder as its SD card and its own settings folder, all in one temp folder
 * that's removed afterwards. Once the app logs that auto-update is
 * initialised, the script reads the window over the DevTools protocol: it
 * must be the app's own page (app://romper), drawn, with its fonts, and
 * unable to read a local file. The fuses that decide that exist only in a
 * packaged build, and a blank window would otherwise pass
 * (GHSA-378q-8jmr-34x8). Exits 0 when all of that holds; 1 if the app logs
 * a failure, exits, takes too long, or its window is wrong.
 *
 * First it checks the app's own folder (resources/app) holds what the app
 * loads and nothing the packaging allowlist leaves out (#464).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { SHIPPED_ENTRIES } = require("./packaged-files.cjs");

const READY = "[AutoUpdate] Initialised (macOS, packaged)";
const FAILED = "[AutoUpdate] Failed to initialise";
const TIMEOUT_MS = 90_000;
/** How long the window has to draw itself once the updater started */
const RENDER_TIMEOUT_MS = 30_000;
const APP_ORIGIN = "app://romper";

/**
 * The environment the app runs with: everything it writes goes under
 * `root`. Without ROMPER_USER_DATA_DIR the app, named "Romper", would read
 * and write the installed app's settings (#626), so it's always set here,
 * even when the caller's environment already has one.
 * @param {NodeJS.ProcessEnv} baseEnv the caller's environment
 * @param {string} root the run's temp folder
 * @returns {NodeJS.ProcessEnv & Record<"ROMPER_HEADLESS" | "ROMPER_LOCAL_PATH" | "ROMPER_SDCARD_PATH" | "ROMPER_TEST_MODE" | "ROMPER_USER_DATA_DIR", string>}
 */
export function smokeEnv(baseEnv, root) {
  return {
    ...baseEnv,
    ROMPER_HEADLESS: "true",
    ROMPER_LOCAL_PATH: path.join(root, "store"),
    ROMPER_SDCARD_PATH: path.join(root, "card"),
    ROMPER_TEST_MODE: "true",
    ROMPER_USER_DATA_DIR: path.join(root, "user-data"),
  };
}

// What the app loads from its own folder at startup and on opening a store
const REQUIRED_FILES = [
  "package.json",
  "dist/electron/main/index.js",
  "dist/electron/main/db/migrations/meta/_journal.json",
  "dist/electron/preload/index.cjs",
  "dist/renderer/index.html",
  "node_modules/better-sqlite3/package.json",
  "node_modules/drizzle-orm/package.json",
];

/**
 * The packaged app's own folder for its executable: Romper.app/Contents/
 * Resources/app on macOS, resources/app beside the executable elsewhere.
 * @param {string} executable
 */
export function appFolder(executable) {
  const dir = path.dirname(path.resolve(executable));
  return path.basename(dir) === "MacOS"
    ? path.join(dir, "..", "Resources", "app")
    : path.join(dir, "resources", "app");
}

/**
 * What's wrong with a packaged app's folder: files the app needs that are
 * missing, and top-level entries the packaging allowlist doesn't ship.
 * @param {string} appDir
 * @returns {string[]} one line per problem; empty when the folder is right
 */
export function checkAppFolder(appDir) {
  const missing = REQUIRED_FILES.filter(
    (file) => !fs.existsSync(path.join(appDir, file)),
  ).map((file) => `missing ${file}`);
  const unexpected = fs
    .readdirSync(appDir)
    .filter((entry) => !SHIPPED_ENTRIES.includes(entry))
    .sort()
    .map((entry) => `unexpected ${entry}`);
  return [...missing, ...unexpected];
}

/**
 * The DevTools endpoint Chromium logs when started with
 * `--remote-debugging-port`, or null if `log` doesn't have it yet.
 * @param {string} log
 * @returns {string | null} e.g. "http://127.0.0.1:9222"
 */
export function devToolsEndpoint(log) {
  const match = /DevTools listening on ws:\/\/([\d.]+:\d+)\//.exec(log);
  return match ? `http://${match[1]}` : null;
}

/**
 * What's wrong with the window, from what `readWindow` saw in it.
 * @param {{ fonts: string[], href: string, localFile: string, rendered: boolean }} seen
 * @returns {string[]} one line per problem; empty when the window is right
 */
export function windowProblems(seen) {
  const problems = [];
  if (!seen.href.startsWith(`${APP_ORIGIN}/`)) {
    problems.push(`the window loaded ${seen.href}, not ${APP_ORIGIN}/`);
  }
  if (!seen.rendered) problems.push("the window is blank");
  if (seen.fonts.length === 0) problems.push("the window loaded no fonts");
  if (seen.localFile !== "refused") {
    problems.push(`the window could read a local file (${seen.localFile})`);
  }
  return problems;
}

/**
 * What the page's script returned, from DevTools' reply to
 * `Runtime.evaluate`.
 * @param {{ error?: { message: string }, result?: { exceptionDetails?: unknown, result: { value?: unknown } } }} reply
 * @returns {unknown}
 * @throws when DevTools couldn't run the script, as when the page navigated
 *   while it ran, or the script threw
 */
export function evaluatedValue({ error, result }) {
  if (error || !result) {
    throw new Error(error?.message ?? "DevTools sent no result");
  }
  if (result.exceptionDetails) {
    throw new Error(JSON.stringify(result.exceptionDetails));
  }
  return result.result.value;
}

/** @param {string | undefined} executable */
async function main(executable) {
  if (!executable || !fs.existsSync(executable)) {
    console.error(
      `Usage: smoke-packaged-app.mjs <executable> (got ${executable})`,
    );
    return 1;
  }

  const problems = checkAppFolder(appFolder(executable));
  if (problems.length > 0) {
    console.error(
      `Packaged app folder ${appFolder(executable)}:\n  ${problems.join("\n  ")}`,
    );
    return 1;
  }

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "romper-smoke-"));
  try {
    const env = smokeEnv(process.env, root);
    for (const dir of [
      env.ROMPER_LOCAL_PATH,
      env.ROMPER_SDCARD_PATH,
      env.ROMPER_USER_DATA_DIR,
    ]) {
      fs.mkdirSync(dir);
    }
    await run("tar", [
      "-xzf",
      path.resolve("tests/fixtures/e2e/local-store-fixture.tar.gz"),
      "-C",
      env.ROMPER_LOCAL_PATH,
    ]);

    // A local file the window must not be able to read
    const localFile = path.join(root, "local-file.txt");
    fs.writeFileSync(localFile, "not for the window");

    // Port 0: Chromium picks a free one and logs it
    const app = spawn(executable, ["--remote-debugging-port=0"], { env });
    const { exited, log, result } = await waitForUpdater(app);
    try {
      if (result) {
        console.error(log.join(""));
        console.error(`Packaged app smoke test failed: ${result}`);
        return 1;
      }
      console.log(`Packaged app started and logged: ${READY}`);

      const problems = await checkWindow(
        devToolsEndpoint(log.join("")),
        pathToFileURL(localFile).href,
      );
      if (problems.length > 0) {
        console.error(log.join(""));
        console.error(
          `Packaged app smoke test failed:\n  ${problems.join("\n  ")}`,
        );
        return 1;
      }
      console.log(
        `Packaged app drew its window from ${APP_ORIGIN}, with its fonts, and couldn't read a local file`,
      );
      return 0;
    } finally {
      // Wait for the app to quit before its temp folder is removed, so it
      // isn't still writing settings there
      if (!exited()) await stop(app);
    }
  } finally {
    fs.rmSync(root, { force: true, recursive: true });
  }
}

/**
 * Find the app's window over the DevTools protocol and read it.
 * @param {string | null} endpoint
 * @param {string} localFileUrl
 * @returns {Promise<string[]>} the problems `windowProblems` finds, or why
 *   the window couldn't be read
 */
async function checkWindow(endpoint, localFileUrl) {
  if (!endpoint) return ["the app didn't log its DevTools endpoint"];
  /** @type {{ type: string, url: string, webSocketDebuggerUrl: string }[]} */
  let pages = [];
  let unread = "";
  const deadline = Date.now() + RENDER_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const targets = await (await fetch(`${endpoint}/json/list`)).json();
      pages = targets.filter(
        (/** @type {{ type: string }} */ t) => t.type === "page",
      );
    } catch {
      // Not listening yet
    }
    const page = pages.find((p) => p.url.startsWith(`${APP_ORIGIN}/`));
    if (page) {
      try {
        return windowProblems(
          await readWindow(page.webSocketDebuggerUrl, localFileUrl),
        );
      } catch (error) {
        // A page is listed under its new address before it has finished
        // navigating there, which ends the script: read it again
        unread = `couldn't read the window: ${String(error)}`;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (unread) return [unread];
  return [
    `no window on ${APP_ORIGIN}; pages: ${pages.map((p) => p.url).join(", ") || "none"}`,
  ];
}

/**
 * Wait, in the page, for the app to draw something and its fonts to load,
 * then try to read a local file.
 * @param {string} webSocketUrl the page's DevTools WebSocket
 * @param {string} localFileUrl
 * @returns {Promise<{ fonts: string[], href: string, localFile: string, rendered: boolean }>}
 */
async function readWindow(webSocketUrl, localFileUrl) {
  const expression = `(async () => {
    const drawn = () =>
      (document.getElementById("app")?.childElementCount ?? 0) > 0 &&
      document.body.innerText.trim().length > 0;
    const deadline = Date.now() + ${RENDER_TIMEOUT_MS};
    while (!drawn() && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await document.fonts.ready;
    let localFile = "refused";
    try {
      const response = await fetch(${JSON.stringify(localFileUrl)});
      localFile = "read, status " + response.status;
    } catch {}
    return {
      fonts: [...document.fonts]
        .filter((font) => font.status === "loaded")
        .map((font) => font.family),
      href: location.href,
      localFile,
      rendered: drawn(),
    };
  })()`;

  const socket = new WebSocket(webSocketUrl);
  try {
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    const reply = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("timed out")),
        RENDER_TIMEOUT_MS + 10_000,
      );
      socket.addEventListener("message", (event) => {
        const message = JSON.parse(String(event.data));
        if (message.id !== 1) return;
        clearTimeout(timer);
        resolve(message);
      });
      socket.send(
        JSON.stringify({
          id: 1,
          method: "Runtime.evaluate",
          params: { awaitPromise: true, expression, returnByValue: true },
        }),
      );
    });
    return /** @type {{ fonts: string[], href: string, localFile: string, rendered: boolean }} */ (
      evaluatedValue(reply)
    );
  } finally {
    socket.close();
  }
}

/**
 * Resolves once the app logs its updater's state, exits, or times out. The
 * app keeps running; the log keeps collecting.
 * @param {import("node:child_process").ChildProcessWithoutNullStreams} app
 * @returns {Promise<{ exited: () => boolean, log: string[], result: string | null }>}
 *   result says what went wrong; null once the updater started
 */
async function waitForUpdater(app) {
  /** @type {string[]} */
  const log = [];
  let exited = false;
  /** @type {string | null} */
  const result = await new Promise((resolve) => {
    const timer = setTimeout(
      () => resolve(`timed out after ${TIMEOUT_MS / 1000}s`),
      TIMEOUT_MS,
    );
    /** @param {Buffer} chunk */
    const onData = (chunk) => {
      const text = chunk.toString();
      log.push(text);
      if (text.includes(READY)) {
        clearTimeout(timer);
        resolve(null);
      } else if (text.includes(FAILED)) {
        clearTimeout(timer);
        resolve("the updater failed to initialise");
      }
    };
    app.stdout.on("data", onData);
    app.stderr.on("data", onData);
    app.on("exit", (code) => {
      exited = true;
      clearTimeout(timer);
      resolve(`the app exited (code ${code}) before starting its updater`);
    });
  });
  return { exited: () => exited, log, result };
}

/**
 * Stop the app and wait for it to quit.
 * @param {import("node:child_process").ChildProcessWithoutNullStreams} app
 */
async function stop(app) {
  const quit = new Promise((resolve) => app.once("exit", resolve));
  app.kill();
  const force = setTimeout(() => app.kill("SIGKILL"), 10_000);
  await quit;
  clearTimeout(force);
}

/**
 * @param {string} command
 * @param {string[]} args
 * @returns {Promise<void>}
 */
function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit" });
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`)),
    );
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const code = await main(process.argv[2]);
  // The killed app's handles would otherwise keep the script alive
  process.exit(code);
}

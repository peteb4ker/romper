import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (event: unknown, ...args: unknown[]) => unknown;

const probe = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
  userData: "",
}));

vi.mock("electron", () => ({
  app: {
    getPath: () => probe.userData,
    getVersion: () => "0.0.0-test",
    isPackaged: false,
    quit: () => undefined,
  },
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showOpenDialog: () => Promise.resolve({ canceled: true }) },
  ipcMain: {
    handle: (channel: string, handler: Handler) => {
      probe.handlers.set(channel, handler);
    },
    removeHandler: (channel: string) => probe.handlers.delete(channel),
  },
  shell: { openExternal: () => undefined, showItemInFolder: () => undefined },
}));

import type { InMemorySettings } from "../../electron/main/types/settings.js";

import { registerIpcHandlers } from "../../electron/main/ipcHandlers.js";
import { loadSettings } from "../../electron/main/mainProcessSetup.js";
import {
  checkPathAccess,
  pathAccess,
} from "../../electron/main/security/pathAccess.js";

// The renderer is untrusted (RE-03): a settings write must not reach the
// settings object's prototype, where an inherited path setting would make
// any folder an allowed root, in memory or after the next launch loads the
// file (GHSA-rv34-4qp3-mg9p).

const PROTOTYPE_KEYS = ["__proto__", "constructor", "prototype"];

describe("[Q-03] settings keys can't widen file access", () => {
  const savedEnv = {
    local: process.env.ROMPER_LOCAL_PATH,
    sd: process.env.ROMPER_SDCARD_PATH,
  };
  let outside: string;
  let settingsPath: string;

  /** A folder outside every root, and a file in it */
  let outsideFile: string;

  async function writeSetting(
    settings: InMemorySettings,
    key: string,
    value: unknown,
  ) {
    registerIpcHandlers(settings);
    const handler = probe.handlers.get("write-settings");
    if (!handler) throw new Error("no write-settings handler");
    return handler({}, key, value);
  }

  /** Settings as the next launch loads them, wired to the policy */
  function relaunch(): InMemorySettings {
    const settings = loadSettings(settingsPath);
    pathAccess.useSettings(settings);
    return settings;
  }

  beforeEach(() => {
    delete process.env.ROMPER_LOCAL_PATH;
    delete process.env.ROMPER_SDCARD_PATH;
    probe.userData = fs.mkdtempSync(path.join(os.tmpdir(), "romper-keys-"));
    outside = fs.mkdtempSync(path.join(os.tmpdir(), "romper-outside-"));
    outsideFile = path.join(outside, "secret.txt");
    fs.writeFileSync(outsideFile, "x");
    settingsPath = path.join(probe.userData, "romper-settings.json");
    pathAccess.reset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    pathAccess.reset();
    fs.rmSync(probe.userData, { force: true, recursive: true });
    fs.rmSync(outside, { force: true, recursive: true });
    if (savedEnv.local === undefined) delete process.env.ROMPER_LOCAL_PATH;
    else process.env.ROMPER_LOCAL_PATH = savedEnv.local;
    if (savedEnv.sd === undefined) delete process.env.ROMPER_SDCARD_PATH;
    else process.env.ROMPER_SDCARD_PATH = savedEnv.sd;
    vi.restoreAllMocks();
  });

  it.each(PROTOTYPE_KEYS)(
    "a write to %s leaves the roots alone, now and after a relaunch",
    async (key) => {
      const settings = loadSettings(settingsPath);
      await writeSetting(settings, "themeMode", "dark");
      const rootsBefore = pathAccess.getRoots();
      expect(await checkPathAccess(outsideFile)).toMatchObject({ ok: false });

      const outcome = await writeSetting(settings, key, {
        localStorePath: outside,
        sdCardPath: outside,
      }).then(
        () => "saved",
        () => "refused",
      );

      expect(pathAccess.getRoots()).toEqual(rootsBefore);
      expect(await checkPathAccess(outsideFile)).toMatchObject({ ok: false });
      expect(await checkPathAccess(outsideFile, { write: true })).toMatchObject(
        { ok: false },
      );

      const reloaded = relaunch();
      expect(reloaded.themeMode).toBe("dark");
      expect(pathAccess.getRoots()).toEqual(rootsBefore);
      expect(await checkPathAccess(outsideFile)).toMatchObject({ ok: false });
      expect(outcome).toBe("refused");
    },
  );

  it.each(PROTOTYPE_KEYS)(
    "a settings file holding %s grants nothing when loaded",
    async (key) => {
      fs.writeFileSync(
        settingsPath,
        `{"${key}":${JSON.stringify({ localStorePath: outside, sdCardPath: outside })},"themeMode":"light"}`,
      );

      const settings = relaunch();

      expect(settings.themeMode).toBe("light");
      expect(settings.sdCardPath).toBeUndefined();
      expect(settings.localStorePath).toBeNull();
      expect(pathAccess.getRoots()).not.toContain(outside);
      expect(await checkPathAccess(outsideFile)).toMatchObject({ ok: false });

      // Writing another setting doesn't carry the key into the file again
      await writeSetting(settings, "themeMode", "dark");
      expect(
        Object.keys(JSON.parse(fs.readFileSync(settingsPath, "utf-8"))),
      ).not.toContain(key);
    },
  );

  it("refuses a key that isn't a string, even one that reads as a path setting", async () => {
    const settings = loadSettings(settingsPath);
    registerIpcHandlers(settings);
    const rootsBefore = pathAccess.getRoots();

    const outcome = await writeSetting(
      settings,
      ["sdCardPath"] as unknown as string,
      outside,
    ).then(
      () => "saved",
      () => "refused",
    );

    expect(pathAccess.getRoots()).toEqual(rootsBefore);
    expect(await checkPathAccess(outsideFile)).toMatchObject({ ok: false });
    expect(outcome).toBe("refused");
  });

  it("refuses a setting this version doesn't know, and keeps one loaded from the file", async () => {
    fs.writeFileSync(
      settingsPath,
      JSON.stringify({ fromANewerVersion: { kept: true } }),
    );
    const settings = relaunch();

    await expect(writeSetting(settings, "somethingElse", 1)).rejects.toThrow();
    await writeSetting(settings, "themeMode", "dark");

    expect(JSON.parse(fs.readFileSync(settingsPath, "utf-8"))).toEqual({
      fromANewerVersion: { kept: true },
      localStorePath: null,
      themeMode: "dark",
    });
  });
});

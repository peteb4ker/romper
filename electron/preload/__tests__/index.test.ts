import type {
  ElectronAPI,
  ElectronFileAPI,
} from "@romper/shared/electronApi.js";

import Module from "node:module";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const contextBridge = { exposeInMainWorld: vi.fn() };
const ipcRenderer = {
  invoke: vi.fn(),
  on: vi.fn(),
  removeAllListeners: vi.fn(),
  removeListener: vi.fn(),
};
const webUtils = { getPathForFile: vi.fn() };

type AnyFunction = (...args: unknown[]) => unknown;

/** The listener the preload script added for a channel from main */
function listenerFor(channel: string): AnyFunction {
  const call = ipcRenderer.on.mock.calls.find(([name]) => name === channel);
  expect(call, `a listener for ${channel}`).toBeDefined();
  return call![1];
}

/** Runs the preload script, and returns what it gives the renderer */
async function loadPreload(electron: object = {}) {
  // The script takes Electron with require(), which vi.mock doesn't reach
  const realRequire = Module.prototype.require;
  vi.spyOn(Module.prototype, "require").mockImplementation(function (
    this: NodeJS.Module,
    id: string,
  ) {
    return id === "electron"
      ? { contextBridge, ipcRenderer, webUtils, ...electron }
      : realRequire.call(this, id);
  });
  vi.resetModules();
  await import("../index");

  const exposed = Object.fromEntries(
    contextBridge.exposeInMainWorld.mock.calls,
  );
  return {
    api: exposed.electronAPI as ElectronAPI,
    env: exposed.romperEnv,
    files: exposed.electronFileAPI as ElectronFileAPI,
  };
}

describe("preload script", () => {
  beforeEach(() => {
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("exposes Romper's environment variables", async () => {
    const variables = {
      ROMPER_LOCAL_PATH: "/env/store",
      ROMPER_SDCARD_PATH: "/env/card",
      ROMPER_SQUARP_ARCHIVE_URL: "https://archive.test",
      ROMPER_TEST_MODE: "true",
    };
    for (const [name, value] of Object.entries(variables)) {
      vi.stubEnv(name, value);
    }

    expect((await loadPreload()).env).toEqual(variables);
  });

  it("[Q-03] doesn't expose methods the renderer no longer uses", async () => {
    const { api } = await loadPreload();
    for (const removed of [
      "deleteSampleFromSlotWithoutReindexing",
      "getAllSamples",
      "getAudioMetadata",
      "getFavoriteKits",
      "getFavoriteKitsCount",
      "getKitsMetadata",
      "getSetting",
      "readFile",
      "rescanKitsMissingMetadata",
      "validateSampleSources",
      "writeSettings",
    ]) {
      expect(api).not.toHaveProperty(removed);
    }
  });

  describe("electronFileAPI", () => {
    const file = new File([], "kick.wav");

    it("gives a dropped file's path, and reports it so main allows reading it", async () => {
      const { files } = await loadPreload();
      webUtils.getPathForFile.mockResolvedValue("/dropped/kick.wav");

      expect(await files.getDroppedFilePath(file)).toBe("/dropped/kick.wav");
      expect(webUtils.getPathForFile).toHaveBeenCalledWith(file);
      expect(ipcRenderer.invoke).toHaveBeenCalledWith(
        "register-dropped-file",
        "/dropped/kick.wav",
      );
    });

    it("reports nothing for a drop without a path", async () => {
      const { files } = await loadPreload();
      webUtils.getPathForFile.mockResolvedValue("");

      expect(await files.getDroppedFilePath(file)).toBe("");
      expect(ipcRenderer.invoke).not.toHaveBeenCalled();
    });

    it("fails when Electron can't look paths up", async () => {
      const { files } = await loadPreload({ webUtils: null });

      await expect(files.getDroppedFilePath(file)).rejects.toThrow(
        "webUtils.getPathForFile is not available.",
      );
    });
  });

  it.each([
    "menu-about",
    "menu-change-local-store-directory",
    "menu-preferences",
    "menu-redo",
    "menu-scan-all-kits",
    "menu-undo",
  ])("passes %s on to the page as an event", async (name) => {
    await loadPreload();
    const onEvent = vi.fn();
    globalThis.addEventListener(name, onEvent, { once: true });

    listenerFor(name)();

    expect(onEvent).toHaveBeenCalledOnce();
  });

  it("saves a setting through main", async () => {
    const { api } = await loadPreload();

    await api.setSetting("themeMode", "dark");

    expect(ipcRenderer.invoke).toHaveBeenCalledWith(
      "write-settings",
      "themeMode",
      "dark",
    );
  });

  it.each([
    {
      call: (api: ElectronAPI) => api.readSettings(),
      says: "Failed to read settings:",
    },
    {
      call: (api: ElectronAPI) => api.setSetting("themeMode", "dark"),
      says: "Failed to write settings:",
    },
  ])("logs '$says' and lets the caller react", async ({ call, says }) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { api } = await loadPreload();
    const error = new Error("disk full");
    ipcRenderer.invoke.mockRejectedValue(error);

    await expect(call(api)).rejects.toThrow(error);
    expect(logged).toHaveBeenCalledWith(says, error);
  });

  describe("downloadAndExtractArchive", () => {
    const CHANNELS = ["archive-progress", "archive-error"];

    it("passes progress and errors on while it runs, then stops listening (#472)", async () => {
      const { api } = await loadPreload();
      const onProgress = vi.fn();
      const onError = vi.fn();
      ipcRenderer.invoke.mockImplementation(async () => {
        listenerFor("archive-progress")({}, { percent: 50 });
        listenerFor("archive-error")({}, { message: "boom" });
        expect(ipcRenderer.removeListener).not.toHaveBeenCalled();
        return { success: true };
      });

      await api.downloadAndExtractArchive("/dest", onProgress, onError);

      // The renderer names only the destination; main owns the archive URL
      expect(ipcRenderer.invoke).toHaveBeenCalledWith(
        "download-and-extract-archive",
        "/dest",
      );
      expect(onProgress).toHaveBeenCalledWith({ percent: 50 });
      expect(onError).toHaveBeenCalledWith({ message: "boom" });
      for (const channel of CHANNELS) {
        expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
          channel,
          listenerFor(channel),
        );
      }
    });

    it("[Q-07] stops listening when the install fails (#472)", async () => {
      const { api } = await loadPreload();
      ipcRenderer.invoke.mockRejectedValue(new Error("boom"));

      await expect(
        api.downloadAndExtractArchive("/dest", vi.fn(), vi.fn()),
      ).rejects.toThrow("boom");

      for (const channel of CHANNELS) {
        expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
          channel,
          listenerFor(channel),
        );
      }
    });

    it("listens for nothing without callbacks", async () => {
      const { api } = await loadPreload();
      ipcRenderer.invoke.mockResolvedValue({ success: true });

      await api.downloadAndExtractArchive("/dest");

      for (const channel of CHANNELS) {
        expect(ipcRenderer.on).not.toHaveBeenCalledWith(
          channel,
          expect.any(Function),
        );
      }
    });
  });

  it("[Q-07] onSyncProgress takes over from an earlier listener, until it's told to stop (#472)", async () => {
    const { api } = await loadPreload();
    const callback = vi.fn();

    const stop = api.onSyncProgress(callback);

    expect(ipcRenderer.removeAllListeners).toHaveBeenCalledWith(
      "sync-progress",
    );
    const listener = listenerFor("sync-progress");
    listener({}, { filesCompleted: 1 });
    expect(callback).toHaveBeenCalledWith({ filesCompleted: 1 });
    stop();
    expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
      "sync-progress",
      listener,
    );
  });

  it("[Q-02] onLocalStoreDatabaseMissing calls back until it's told to stop (#535)", async () => {
    const { api } = await loadPreload();
    const callback = vi.fn();

    const stop = api.onLocalStoreDatabaseMissing(callback);

    const listener = listenerFor("local-store-database-missing");
    listener();
    expect(callback).toHaveBeenCalledOnce();
    stop();
    expect(ipcRenderer.removeListener).toHaveBeenCalledWith(
      "local-store-database-missing",
      listener,
    );
  });

  it.each([
    { args: [], ipcChannel: "select-sd-card", method: "selectSdCard" },
    {
      args: [],
      ipcChannel: "get-local-store-status",
      method: "getLocalStoreStatus",
    },
    { args: [], ipcChannel: "close-app", method: "closeApp" },
    { args: [], ipcChannel: "get-user-home-dir", method: "getUserHomeDir" },
    {
      args: [],
      ipcChannel: "select-local-store-path",
      method: "selectLocalStorePath",
    },
    {
      args: [],
      ipcChannel: "select-existing-local-store",
      method: "selectExistingLocalStore",
    },
    {
      args: ["/Volumes/RAMPLE"],
      ipcChannel: "generateSyncChangeSummary",
      method: "generateSyncChangeSummary",
    },
    { args: [], ipcChannel: "cancelKitSync", method: "cancelKitSync" },
    { args: [], ipcChannel: "get-all-banks", method: "getAllBanks" },
    { args: [], ipcChannel: "get-all-kits", method: "getKits" },
    { args: ["A01"], ipcChannel: "create-kit", method: "createKit" },
    {
      args: ["/path/to/item"],
      ipcChannel: "show-item-in-folder",
      method: "showItemInFolder",
    },
    {
      args: ["/local/store"],
      ipcChannel: "list-files-in-root",
      method: "listFilesInRoot",
    },
    { args: ["TestKit"], ipcChannel: "get-kit", method: "getKit" },
    {
      args: ["TestKit"],
      ipcChannel: "get-all-samples-for-kit",
      method: "getAllSamplesForKit",
    },
    { args: ["TestKit"], ipcChannel: "rescan-kit", method: "rescanKit" },
    {
      args: ["TestKit"],
      ipcChannel: "check-kit-sample-files",
      method: "checkKitSampleFiles",
    },
    {
      args: ["A0"],
      ipcChannel: "get-kit-rample-save",
      method: "getKitRampleSave",
    },
    {
      args: ["/path/to/audio.wav"],
      ipcChannel: "validate-sample-format",
      method: "validateSampleFormat",
    },
    { args: ["/path/to/dir"], ipcChannel: "ensure-dir", method: "ensureDir" },
    {
      args: ["/target", "/card"],
      ipcChannel: "check-existing-local-store",
      method: "checkExistingLocalStore",
    },
    {
      args: ["/target"],
      ipcChannel: "cleanup-partial-init",
      method: "cleanupPartialInit",
    },
    {
      args: ["/target"],
      ipcChannel: "finish-setup",
      method: "finishSetup",
    },
    {
      args: ["/path/to/db"],
      ipcChannel: "create-romper-db",
      method: "createRomperDb",
    },
    {
      args: ["/typed/romper"],
      ipcChannel: "request-local-store-access",
      method: "requestLocalStoreAccess",
    },
    {
      args: ["/local/store"],
      ipcChannel: "validate-local-store-opens",
      method: "validateLocalStoreOpens",
    },
    {
      args: ["TestKit"],
      ipcChannel: "toggle-kit-favorite",
      method: "toggleKitFavorite",
    },
    {
      args: ["SourceKit", "DestKit"],
      ipcChannel: "copy-kit",
      method: "copyKit",
    },
    {
      args: ["/src/path", "/dest/path"],
      ipcChannel: "copy-dir",
      method: "copyDir",
    },
    // The version of the slot's file the renderer already holds (#478)
    {
      args: ["TestKit", 1, 0, "12:34:56:/store/TestKit/1kick.wav"],
      ipcChannel: "get-sample-audio-buffer",
      method: "getSampleAudioBuffer",
    },
    {
      args: ["TestKit", 1, "Voice Alias"],
      ipcChannel: "update-voice-alias",
      method: "updateVoiceAlias",
    },
    {
      args: ["TestKit", 1, true],
      ipcChannel: "update-voice-stereo-mode",
      method: "updateVoiceStereoMode",
    },
    {
      args: ["TestKit", 1, 0],
      ipcChannel: "delete-sample-from-slot",
      method: "deleteSampleFromSlot",
    },
    {
      args: ["/db/path", "A0"],
      ipcChannel: "setup-import-kit",
      method: "setupImportKit",
    },
    {
      args: ["/db/path", "/card"],
      ipcChannel: "setup-import-bank-names",
      method: "setupImportBankNames",
    },
    {
      args: ["TestKit", { alias: "Updated Kit", editable: true }],
      ipcChannel: "update-kit-metadata",
      method: "updateKit",
    },
    {
      args: ["TestKit", [[127, 0, 127, 0]], "B"],
      ipcChannel: "update-step-pattern",
      method: "updateStepPattern",
    },
    {
      args: [{ filesToConvert: [], filesToCopy: [] }],
      ipcChannel: "startKitSync",
      method: "startKitSync",
    },
    {
      args: ["TestKit", 1, 0, "/path/to/sample.wav"],
      ipcChannel: "add-sample-to-slot",
      method: "addSampleToSlot",
    },
    // The kit, then the voice and slot it moves from and to
    {
      args: ["TestKit", 1, 0, 2, 1],
      ipcChannel: "move-sample-in-kit",
      method: "moveSampleInKit",
    },
    { args: [], ipcChannel: "read-settings", method: "readSettings" },
  ])(
    "$method sends its arguments on $ipcChannel and returns the answer",
    async ({ args, ipcChannel, method }) => {
      const { api } = await loadPreload();
      ipcRenderer.invoke.mockResolvedValue("answer");

      const call = api[method as keyof ElectronAPI] as unknown as AnyFunction;

      expect(await call(...args)).toBe("answer");
      expect(ipcRenderer.invoke).toHaveBeenCalledExactlyOnceWith(
        ipcChannel,
        ...args,
      );
    },
  );
});

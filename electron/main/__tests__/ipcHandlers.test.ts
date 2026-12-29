import { app, dialog, shell } from "electron";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { InMemorySettings } from "../types/settings";

import { ipcChannels, ipcHandler } from "../../../tests/utils/ipcHandler.js";
import {
  closeAllDbConnections,
  setDatabaseMissingListener,
} from "../db/utils/dbConnections.js";
import { registerIpcHandlers } from "../ipcHandlers";
import { requestLocalStoreAccess } from "../security/localStoreAccessPrompt.js";
import { checkSetupPathAccess, pathAccess } from "../security/pathAccess.js";
import { checkSampleSourceAccess } from "../security/sampleSourceAccess.js";
import { archiveService } from "../services/archiveService.js";
import { kitService } from "../services/kitService.js";
import { localStoreService } from "../services/localStoreService.js";
import { localStoreSetupService } from "../services/localStoreSetupService.js";
import { sampleService } from "../services/sampleService.js";
import { settingsService } from "../services/settingsService.js";

const mockWindowSend = vi.fn();
const mockClaim = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({
  app: {
    getPath: vi.fn(() => "/mock/userData"),
    quit: vi.fn(),
  },
  BrowserWindow: {
    getAllWindows: vi.fn(() => [
      { isDestroyed: () => false, webContents: { send: mockWindowSend } },
    ]),
  },
  dialog: {
    showOpenDialog: vi.fn(() =>
      Promise.resolve({ canceled: false, filePaths: ["/mock/sd"] }),
    ),
  },
  ipcMain: {
    handle: vi.fn(),
  },
  shell: {
    openExternal: vi.fn(() => Promise.resolve()),
    showItemInFolder: vi.fn(),
  },
}));
vi.mock("node:fs", () => {
  const mock = {
    copyFileSync: vi.fn(),
    existsSync: vi.fn(() => true),
    lstatSync: vi.fn(() => ({ isDirectory: () => false })),
    mkdirSync: vi.fn(),
    promises: {
      mkdir: vi.fn(() => Promise.resolve()),
      readFile: vi.fn(() => Promise.resolve(Buffer.from("test"))),
      stat: vi.fn(() => Promise.resolve({ isDirectory: () => false })),
      writeFile: vi.fn(() => Promise.resolve()),
    },
    readdirSync: vi.fn(() => ["A1", "B2", "notakit"]),
    readFileSync: vi.fn(() => Buffer.from("test")),
    writeFileSync: vi.fn(),
  };
  return { ...mock, default: mock };
});
vi.mock("node:path", () => {
  const mock = {
    basename: vi.fn((file: string) => file.slice(file.lastIndexOf("/") + 1)),
    dirname: vi.fn(() => "/mock/dirname"),
    join: vi.fn((...args) => args.join("/")),
    resolve: vi.fn((...args) => args.join("/")),
  };
  return { ...mock, default: mock };
});

// Mock all the services
vi.mock("../services/settingsService.js", () => ({
  settingsService: {
    readSettings: vi.fn((settings) => settings),
    writeSetting: vi.fn(),
  },
}));

vi.mock("../services/localStoreService.js", () => ({
  localStoreService: {
    getLocalStoreStatus: vi.fn(() => ({ isValid: true })),
    listFilesInRoot: vi.fn(() =>
      Promise.resolve({ data: ["A0", "A1", "B0"], success: true }),
    ),
    validateExistingLocalStore: vi.fn(() => ({
      path: "/mock/store",
      success: true,
    })),
  },
}));

vi.mock("../services/localStoreSetupService.js", () => ({
  localStoreSetupService: {
    cancelSetup: vi.fn(),
    cleanupFailedSetup: vi.fn(() => ({ removed: false })),
    hasExistingLocalStore: vi.fn(() => ({ exists: true })),
    markSetupComplete: vi.fn(),
    removeInterruptedSetup: vi.fn(() => ({})),
    // Runs the work, as the real one does around recording what it created
    trackCreatedEntries: vi.fn(
      async (
        _target: string,
        work: (claim: (name: string) => void, signal: AbortSignal) => unknown,
      ) => work(mockClaim, new AbortController().signal),
    ),
  },
  TARGET_ON_CARD_MESSAGE: "on the card",
}));

vi.mock("../services/kitService.js", () => ({
  kitService: {
    copyKit: vi.fn(() => ({ success: true })),
    createKit: vi.fn(() => ({ success: true })),
  },
}));

vi.mock("../services/sampleService.js", () => ({
  sampleService: {
    getSampleAudioBuffer: vi.fn(async () => ({
      data: { bytes: new ArrayBuffer(1024), version: "v1" },
      success: true,
    })),
  },
}));

vi.mock("../services/sdCardSafety.js", () => ({
  getSdCardDialogDefaultPath: vi.fn(() => "/Volumes"),
}));

vi.mock("../services/archiveService.js", () => ({
  archiveService: {
    copyDirectory: vi.fn(() => Promise.resolve({ success: true })),
    downloadAndExtractArchive: vi.fn(() => Promise.resolve({ success: true })),
    ensureDirectory: vi.fn(() => ({ success: true })),
  },
  getFactorySamplesArchiveUrl: vi.fn(() => "https://factory.test/samples.zip"),
}));

// Path authorization is unit-tested in security/__tests__; here it is a
// switch so each guarded channel can be checked allowed and denied.
vi.mock("../security/pathAccess.js", () => ({
  canonicalizePath: vi.fn((p: string) => Promise.resolve(p)),
  checkSetupPathAccess: vi.fn(() => Promise.resolve({ ok: true })),
  isSameOrInside: vi.fn(
    (child: string, parent: string) =>
      child === parent || child.startsWith(`${parent}/`),
  ),
  pathAccess: {
    assertAllowed: vi.fn(() => Promise.resolve()),
    grantRead: vi.fn(() => Promise.resolve()),
    grantRoot: vi.fn(),
    useSettings: vi.fn(),
  },
}));

vi.mock("../security/sampleSourceAccess.js", () => ({
  checkSampleSourceAccess: vi.fn(() => Promise.resolve({ ok: true })),
}));

vi.mock("../security/localStoreAccessPrompt.js", () => ({
  requestLocalStoreAccess: vi.fn(() => Promise.resolve({ granted: true })),
}));

vi.mock("../db/utils/dbConnections.js", () => ({
  closeAllDbConnections: vi.fn(),
  setDatabaseMissingListener: vi.fn(),
}));

const DENIED = { error: "Access denied: outside granted folders", ok: false };

beforeEach(() => {
  registerIpcHandlers({ localStorePath: null });
});

describe("registerIpcHandlers", () => {
  it("registers read-settings and returns inMemorySettings", async () => {
    const inMemorySettings = { foo: "bar", localStorePath: null };
    registerIpcHandlers(inMemorySettings);
    const result = await ipcHandler("read-settings")();
    expect(result).toEqual(inMemorySettings);
  });

  it("registers write-settings and updates inMemorySettings", async () => {
    const inMemorySettings: InMemorySettings = {
      foo: "bar",
      localStorePath: null,
    };

    // Mock writeSetting to actually modify the settings object
    vi.mocked(settingsService.writeSetting).mockImplementation(
      (settings, key, value) => {
        settings[key] = value;
      },
    );

    registerIpcHandlers(inMemorySettings);
    await ipcHandler("write-settings")("themeMode", "dark");
    expect(inMemorySettings.themeMode).toBe("dark");
    expect(inMemorySettings.foo).toBe("bar");
  });

  it.each([
    "baz",
    "theme",
    "__proto__",
    "constructor",
    "prototype",
    "toString",
  ])(
    "[Q-03] write-settings refuses %s, a key that isn't a setting",
    async (key) => {
      const inMemorySettings: InMemorySettings = { localStorePath: null };
      registerIpcHandlers(inMemorySettings);

      await expect(
        ipcHandler("write-settings")(key, { sdCardPath: "/" }),
      ).rejects.toThrow(`Unknown setting ${key}`);
      expect(settingsService.writeSetting).not.toHaveBeenCalled();
      expect(inMemorySettings.sdCardPath).toBeUndefined();
    },
  );

  it("[Q-02] closes the old store's database when the local store changes", async () => {
    vi.mocked(settingsService.writeSetting).mockImplementation(
      (settings, key, value) => {
        settings[key] = value;
      },
    );
    registerIpcHandlers({ localStorePath: "/stores/one" });

    await ipcHandler("write-settings")("localStorePath", "/stores/one");
    await ipcHandler("write-settings")("themeMode", "dark");
    expect(closeAllDbConnections).not.toHaveBeenCalled();

    await ipcHandler("write-settings")("localStorePath", "/stores/two");
    expect(closeAllDbConnections).toHaveBeenCalledTimes(1);
  });

  it("[Q-07] open-external reports a link it couldn't open in its result, rather than rejecting (#472)", async () => {
    vi.mocked(shell.openExternal).mockRejectedValueOnce(
      new Error("No application is registered"),
    );

    await expect(
      ipcHandler("open-external")("https://github.com/peteb4ker/romper"),
    ).resolves.toEqual({
      error: "No application is registered",
      success: false,
    });
  });

  it("[Q-03] open-external opens only Romper's own links, logging any other (GHSA-378q-8jmr-34x8)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    for (const url of [
      "https://example.com/?data=1",
      "https://github.com/someone-else/romper",
      "https://user@github.com/peteb4ker/romper",
      "http://example.com",
      "file:///etc/passwd",
      "not a url",
    ]) {
      const result = await ipcHandler("open-external")(url);
      expect(result.success, url).toBe(false);
      expect(warn).toHaveBeenCalledWith("[Security] Refused to open:", url);
    }
    const notAString = await ipcHandler("open-external")({
      href: "https://github.com/peteb4ker/romper",
    });
    expect(notAString.success).toBe(false);
    expect(shell.openExternal).not.toHaveBeenCalled();

    await expect(
      ipcHandler("open-external")("https://squarp.net/rample/manual/"),
    ).resolves.toEqual({ success: true });
    expect(shell.openExternal).toHaveBeenCalledWith(
      "https://squarp.net/rample/manual/",
    );
    warn.mockRestore();
  });

  it.each([
    ["ensure-dir", ["/store"], archiveService.ensureDirectory],
    ["copy-dir", ["/sd/A0", "/store/A0"], archiveService.copyDirectory],
    ["create-kit", ["A0"], kitService.createKit],
    ["copy-kit", ["A0", "A1"], kitService.copyKit],
    ["list-files-in-root", ["/store"], localStoreService.listFilesInRoot],
    [
      "get-sample-audio-buffer",
      ["A0", 1, 0],
      sampleService.getSampleAudioBuffer,
    ],
    ["get-local-store-status", [], localStoreService.getLocalStoreStatus],
  ] as [string, unknown[], () => unknown][])(
    "%s passes on what its service answers",
    async (channel, args, service) => {
      const answer = { error: "disk full", success: false };
      vi.mocked(service).mockReturnValue(answer);
      registerIpcHandlers({ localStorePath: "/store" });

      expect(await ipcHandler(channel)(...args)).toEqual(answer);
      expect(service).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["select-sd-card", "/picked", null],
    ["select-local-store-path", "/picked", undefined],
    [
      "select-existing-local-store",
      { path: "/mock/store", success: true },
      { error: "Selection cancelled", path: null, success: false },
    ],
  ])(
    "[UC-04] [Q-07] %s answers a picked folder with %j and a cancelled dialog with %j (#472)",
    async (channel, picked, cancelled) => {
      vi.mocked(dialog.showOpenDialog)
        .mockResolvedValueOnce({ canceled: false, filePaths: ["/picked"] })
        .mockResolvedValueOnce({ canceled: true, filePaths: [] });

      expect(await ipcHandler(channel)()).toEqual(picked);
      expect(await ipcHandler(channel)()).toEqual(cancelled);
    },
  );

  it.each([
    [
      "answers",
      () => Promise.resolve({ error: "Network error", success: false }),
    ],
    ["throws", () => Promise.reject(new Error("Network error"))],
  ])(
    "download-and-extract-archive sends on an error the service %s",
    async (_how, download) => {
      const event = { sender: { send: vi.fn() } };
      vi.mocked(archiveService.downloadAndExtractArchive).mockImplementation(
        download,
      );

      expect(
        await ipcHandler("download-and-extract-archive", event)("/store"),
      ).toMatchObject({ error: "Network error", success: false });
      expect(event.sender.send).toHaveBeenCalledWith("archive-error", {
        message: "Network error",
      });
    },
  );

  it("[Q-02] tells the renderer when the store's database file is missing (#535)", async () => {
    registerIpcHandlers({ localStorePath: "/mock/local/store" });

    const listener = vi.mocked(setDatabaseMissingListener).mock.lastCall?.[0];
    expect(listener).toBeTypeOf("function");
    listener?.("/mock/local/store/.romperdb");

    expect(mockWindowSend).toHaveBeenCalledWith("local-store-database-missing");
  });

  it("registers close-app and quits app", async () => {
    await ipcHandler("close-app")();
    expect(vi.mocked(app.quit)).toHaveBeenCalled();
  });

  it("select-sd-card opens the picker at the removable-volume folder, not the home folder", async () => {
    await ipcHandler("select-sd-card")();
    expect(vi.mocked(dialog.showOpenDialog)).toHaveBeenCalledWith(
      expect.objectContaining({ defaultPath: "/Volumes" }),
    );
  });

  it("[Q-01] get-sample-audio-buffer passes on the version the renderer holds (#478)", async () => {
    const settings = { localStorePath: "/mock/store" };
    registerIpcHandlers(settings);

    await ipcHandler("get-sample-audio-buffer")("A0", 1, 0, "v1");
    expect(sampleService.getSampleAudioBuffer).toHaveBeenLastCalledWith(
      settings,
      "A0",
      1,
      0,
      "v1",
    );
    // Anything but a string is no version
    await ipcHandler("get-sample-audio-buffer")("A0", 1, 0, 42);
    expect(sampleService.getSampleAudioBuffer).toHaveBeenLastCalledWith(
      settings,
      "A0",
      1,
      0,
      undefined,
    );
  });

  it("registers get-user-home-dir and returns home directory", async () => {
    const result = await ipcHandler("get-user-home-dir")();
    expect(typeof result).toBe("string");
  });

  it("registers download-and-extract-archive and handles success", async () => {
    const mockEvent = {
      sender: {
        send: vi.fn(),
      },
    };

    const progress = { percent: 50, phase: "Downloading" };
    vi.mocked(archiveService.downloadAndExtractArchive).mockImplementation(
      (url, dest, callback) => {
        callback?.(progress); // Simulate progress
        return Promise.resolve({ success: true });
      },
    );

    const result = await ipcHandler(
      "download-and-extract-archive",
      mockEvent,
    )("/mock/dest");

    expect(result.success).toBe(true);
    // The archive URL comes from main, never from the renderer.
    expect(archiveService.downloadAndExtractArchive).toHaveBeenCalledWith(
      "https://factory.test/samples.zip",
      "/mock/dest",
      expect.any(Function),
      expect.any(AbortSignal),
      mockClaim,
    );
    expect(mockEvent.sender.send).toHaveBeenCalledWith(
      "archive-progress",
      progress,
    );
  });

  it("cleanup-partial-init goes through the setup guard with the configured store", async () => {
    registerIpcHandlers({ localStorePath: "/configured/store" });

    const result = await ipcHandler("cleanup-partial-init")("/mock/target");

    expect(localStoreSetupService.cleanupFailedSetup).toHaveBeenCalledWith(
      "/mock/target",
      "/configured/store",
    );
    expect(result).toEqual({ removed: false });
  });

  it("check-existing-local-store reports an existing store", async () => {
    const result = await ipcHandler("check-existing-local-store")(
      "/mock/target",
    );

    expect(localStoreSetupService.hasExistingLocalStore).toHaveBeenCalledWith(
      "/mock/target",
    );
    expect(result).toEqual({ exists: true });
  });

  it("[UC-01] check-existing-local-store refuses a folder on the card", async () => {
    vi.mocked(localStoreSetupService.removeInterruptedSetup).mockClear();

    const result = await ipcHandler("check-existing-local-store")(
      "/Volumes/RAMPLE/romper",
      "/Volumes/RAMPLE",
    );

    expect(result).toEqual({ error: "on the card", exists: true });
    expect(
      localStoreSetupService.removeInterruptedSetup,
    ).not.toHaveBeenCalled();
  });

  it("[UC-01] check-existing-local-store says why a killed setup couldn't be removed", async () => {
    vi.mocked(
      localStoreSetupService.removeInterruptedSetup,
    ).mockReturnValueOnce({ error: "EBUSY" });

    expect(
      await ipcHandler("check-existing-local-store")(
        "/store",
        "/Volumes/RAMPLE",
      ),
    ).toEqual({ error: "EBUSY", exists: true });
  });

  it("[UC-01] copy-dir says why the folder can't be copied into", async () => {
    mockClaim.mockImplementationOnce(() => {
      throw new Error('already holds "A0"');
    });

    expect(await ipcHandler("copy-dir")("/sd/A0", "/store/A0")).toEqual({
      error: 'already holds "A0"',
      success: false,
    });
  });
});

describe("registerIpcHandlers - path authorization", () => {
  const { assertAllowed, grantRead, grantRoot } = vi.mocked(pathAccess);

  it("points the policy at the live settings object", async () => {
    const settings = { localStorePath: "/store" };
    registerIpcHandlers(settings);
    expect(pathAccess.useSettings).toHaveBeenCalledWith(settings);
  });

  it("ensure-dir checks write access and refuses a denied folder", async () => {
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED);
    const denied = await ipcHandler("ensure-dir")(
      "/Users/me/Library/LaunchAgents",
    );

    expect(checkSetupPathAccess).toHaveBeenCalledWith(
      "/Users/me/Library/LaunchAgents",
      { write: true },
    );
    expect(denied).toEqual({ error: DENIED.error, success: false });
    expect(archiveService.ensureDirectory).not.toHaveBeenCalled();
  });

  it("copy-dir needs read access to the source and write access to the destination", async () => {
    await ipcHandler("copy-dir")("/sd/A0", "/store/A0");
    expect(checkSetupPathAccess).toHaveBeenCalledWith("/sd/A0");
    expect(checkSetupPathAccess).toHaveBeenCalledWith("/store/A0", {
      write: true,
    });
    expect(archiveService.copyDirectory).toHaveBeenCalledWith(
      "/sd/A0",
      "/store/A0",
      expect.any(AbortSignal),
    );
    expect(mockClaim).toHaveBeenCalledWith("A0");

    vi.mocked(archiveService.copyDirectory).mockClear();
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED); // source
    const deniedSource = await ipcHandler("copy-dir")(
      "/Users/me/.ssh",
      "/store/A0",
    );
    expect(deniedSource.success).toBe(false);

    vi.mocked(checkSetupPathAccess)
      .mockResolvedValueOnce({ ok: true }) // source
      .mockResolvedValueOnce(DENIED); // destination
    const deniedDest = await ipcHandler("copy-dir")(
      "/sd/A0",
      "/Users/me/Library/LaunchAgents",
    );
    expect(deniedDest.success).toBe(false);
    expect(archiveService.copyDirectory).not.toHaveBeenCalled();
  });

  it("check-path-writable refuses to write its probe outside the roots", async () => {
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED);
    const result = await ipcHandler("check-path-writable")("/etc");
    expect(checkSetupPathAccess).toHaveBeenCalledWith("/etc", { write: true });
    expect(result).toEqual({ error: DENIED.error, writable: false });
  });

  it("check-disk-space needs read access", async () => {
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED);
    const result = await ipcHandler("check-disk-space")("/etc", 100);
    expect(checkSetupPathAccess).toHaveBeenCalledWith("/etc");
    expect(result).toEqual({
      availableBytes: 0,
      error: DENIED.error,
      requiredBytes: 100,
      sufficient: false,
    });
  });

  it("cleanup-partial-init needs write access to the target", async () => {
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED);
    const result = await ipcHandler("cleanup-partial-init")("/other");
    expect(checkSetupPathAccess).toHaveBeenCalledWith("/other", {
      write: true,
    });
    expect(result).toEqual({ error: DENIED.error, removed: false });
    expect(localStoreSetupService.cleanupFailedSetup).not.toHaveBeenCalled();
  });

  it("[UC-01] finish-setup marks the built store finished (#616)", async () => {
    const result = await ipcHandler("finish-setup")("/store");

    expect(checkSetupPathAccess).toHaveBeenCalledWith("/store", {
      write: true,
    });
    expect(result).toEqual({ success: true });
    expect(localStoreSetupService.markSetupComplete).toHaveBeenCalledWith(
      "/store",
    );
  });

  it("finish-setup needs write access to the target", async () => {
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED);

    const result = await ipcHandler("finish-setup")("/other");

    expect(result).toEqual({ error: DENIED.error, success: false });
    expect(localStoreSetupService.markSetupComplete).not.toHaveBeenCalled();
  });

  it("check-existing-local-store needs write access and fails closed", async () => {
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED);
    const result = await ipcHandler("check-existing-local-store")("/Users/me");
    expect(checkSetupPathAccess).toHaveBeenCalledWith("/Users/me", {
      write: true,
    });
    // Can't confirm the folder is free, so the wizard is told to stop
    expect(result).toEqual({ error: DENIED.error, exists: true });
    expect(localStoreSetupService.hasExistingLocalStore).not.toHaveBeenCalled();
  });

  it("list-files-in-root checks read access before listing", async () => {
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED);
    await expect(
      ipcHandler("list-files-in-root")("/Users/me"),
    ).resolves.toEqual({ error: DENIED.error, success: false });
    expect(checkSetupPathAccess).toHaveBeenCalledWith("/Users/me");
    expect(localStoreService.listFilesInRoot).not.toHaveBeenCalled();
  });

  // [Q-03] read-file was guarded by checkSampleSourceAccess; the renderer
  // stopped using it, so the channel is gone rather than guarded.
  it("[Q-03] read-file is no longer registered", async () => {
    expect(ipcChannels()).not.toContain("read-file");
  });

  it("download-and-extract-archive refuses a denied destination without downloading", async () => {
    const event = { sender: { send: vi.fn() } };
    vi.mocked(checkSetupPathAccess).mockResolvedValueOnce(DENIED);

    const result = await ipcHandler(
      "download-and-extract-archive",
      event,
    )("/Users/me/Library/LaunchAgents");

    expect(checkSetupPathAccess).toHaveBeenCalledWith(
      "/Users/me/Library/LaunchAgents",
      { write: true },
    );
    expect(result).toEqual({ error: DENIED.error, success: false });
    expect(event.sender.send).toHaveBeenCalledWith("archive-error", {
      message: DENIED.error,
    });
    expect(archiveService.downloadAndExtractArchive).not.toHaveBeenCalled();
  });

  describe("[Q-03] [UC-25] show-item-in-folder", () => {
    async function reveal(path: unknown, settings = {}) {
      registerIpcHandlers(settings as InMemorySettings);
      await ipcHandler("show-item-in-folder")(path);
      return { checkSampleSourceAccess, shell };
    }

    it("reveals a path the renderer may read", async () => {
      const settings = { localStorePath: "/store" };
      const { checkSampleSourceAccess, shell } = await reveal(
        "/store/samples/kick.wav",
        settings,
      );
      expect(checkSampleSourceAccess).toHaveBeenCalledWith(
        settings,
        "/store/samples/kick.wav",
      );
      expect(shell.showItemInFolder).toHaveBeenCalledWith(
        "/store/samples/kick.wav",
      );
    });

    it.each([
      ["a path outside every root", "/Users/me/Library/LaunchAgents"],
      ["a non-string", { path: "/store/kick.wav" }],
      ["a relative path", "samples/kick.wav"],
    ])("refuses %s and reveals nothing", async (_label, path) => {
      vi.mocked(checkSampleSourceAccess).mockResolvedValueOnce(DENIED);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const { shell } = await reveal(path);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining("Refused show-item-in-folder"),
      );
      warn.mockRestore();
      expect(checkSampleSourceAccess).toHaveBeenCalledWith({}, path);
      expect(shell.showItemInFolder).not.toHaveBeenCalled();
    });
  });

  it("write-settings refuses a path setting outside the roots", async () => {
    assertAllowed.mockRejectedValueOnce(new Error(DENIED.error));
    await expect(
      ipcHandler("write-settings")("localStorePath", "/elsewhere"),
    ).rejects.toThrow(DENIED.error);
    expect(assertAllowed).toHaveBeenCalledWith("/elsewhere", { write: true });
    expect(settingsService.writeSetting).not.toHaveBeenCalled();
  });

  it("write-settings checks sdCardPath but not other keys, and allows clearing", async () => {
    await ipcHandler("write-settings")("sdCardPath", "/Volumes/RAMPLE");
    expect(assertAllowed).toHaveBeenCalledWith("/Volumes/RAMPLE", {
      write: true,
    });

    assertAllowed.mockClear();
    await ipcHandler("write-settings")("themeMode", "dark");
    await ipcHandler("write-settings")("localStorePath", null);
    await ipcHandler("write-settings")("sdCardPath", undefined);
    await ipcHandler("write-settings")("sdCardPath", "");
    expect(assertAllowed).not.toHaveBeenCalled();
    expect(settingsService.writeSetting).toHaveBeenCalledTimes(5);
  });

  it("saving the local store marks its setup finished", async () => {
    await ipcHandler("write-settings")("sdCardPath", "/Volumes/RAMPLE");
    await ipcHandler("write-settings")("localStorePath", null);
    expect(localStoreSetupService.markSetupComplete).not.toHaveBeenCalled();

    await ipcHandler("write-settings")("localStorePath", "/Users/me/store");
    expect(localStoreSetupService.markSetupComplete).toHaveBeenCalledWith(
      "/Users/me/store",
    );
  });

  it("folder dialogs grant the picked folder as a root", async () => {
    vi.mocked(dialog.showOpenDialog).mockResolvedValue({
      canceled: false,
      filePaths: ["/picked"],
    });

    await ipcHandler("select-sd-card")();
    await ipcHandler("select-local-store-path")();
    await ipcHandler("select-existing-local-store")();

    expect(grantRoot).toHaveBeenCalledTimes(3);
    expect(grantRoot).toHaveBeenCalledWith("/picked");
  });

  it("cancelled folder dialogs grant nothing", async () => {
    vi.mocked(dialog.showOpenDialog).mockResolvedValue({
      canceled: true,
      filePaths: [],
    });

    await ipcHandler("select-sd-card")();
    await ipcHandler("select-local-store-path")();
    await ipcHandler("select-existing-local-store")();

    expect(grantRoot).not.toHaveBeenCalled();
  });

  it("register-dropped-file grants read access to the dropped file only", async () => {
    await ipcHandler("register-dropped-file")("/Music/kick.wav");
    expect(grantRead).toHaveBeenCalledWith("/Music/kick.wav");
    expect(grantRoot).not.toHaveBeenCalled();
  });

  it("request-local-store-access delegates to main's confirmation prompt", async () => {
    const sender = { id: 1 };
    const result = await ipcHandler("request-local-store-access", { sender })(
      "/typed/romper",
    );
    expect(requestLocalStoreAccess).toHaveBeenCalledWith(
      sender,
      "/typed/romper",
    );
    expect(result).toEqual({ granted: true });
  });
});

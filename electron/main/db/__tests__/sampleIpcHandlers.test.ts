import { describe, expect, it, vi } from "vitest";

// Mock dependencies
vi.mock("electron", () => ({
  dialog: { showOpenDialog: vi.fn() },
  ipcMain: {
    handle: vi.fn(),
  },
}));

vi.mock("../../services/missingFileSearch.js", () => ({
  missingFileSearch: {
    cancel: vi.fn(),
    find: vi.fn(() => Promise.resolve({ success: true })),
    findAll: vi.fn(() => Promise.resolve({ success: true })),
    pickFolder: vi.fn(() => Promise.resolve({ data: null, success: true })),
  },
}));

vi.mock("../../services/missingFileRestore.js", () => ({
  restoreMissingFile: vi.fn(() => Promise.resolve({ success: true })),
  undoRestoreMissingFile: vi.fn(() => Promise.resolve({ success: false })),
}));

vi.mock("../../services/storeCheckService.js", () => ({
  storeCheckService: { recheckKit: vi.fn() },
}));

vi.mock("../../services/sampleService.js", () => ({
  sampleService: {
    moveSampleInKit: vi.fn(),
    restoreVoices: vi.fn(() => ({ success: true })),
  },
}));

vi.mock("../ipcHandlerUtils.js", () => ({
  createSampleOperationHandler: vi.fn(() => vi.fn()),
}));

vi.mock("../../security/sampleSourceAccess.js", () => ({
  checkSampleSourceAccess: vi.fn(() => Promise.resolve({ ok: true })),
  rememberKitSampleSources: vi.fn(() => Promise.resolve()),
}));

import { ipcChannels, ipcHandler } from "../../../../tests/utils/ipcHandler.js";
import {
  checkSampleSourceAccess,
  rememberKitSampleSources,
} from "../../security/sampleSourceAccess.js";
import {
  restoreMissingFile,
  undoRestoreMissingFile,
} from "../../services/missingFileRestore.js";
import { missingFileSearch } from "../../services/missingFileSearch.js";
import { sampleService } from "../../services/sampleService.js";
import { storeCheckService } from "../../services/storeCheckService.js";
import { registerSampleIpcHandlers } from "../sampleIpcHandlers";

it("[Q-03] registers the sample channels and no others", () => {
  registerSampleIpcHandlers({});

  expect(ipcChannels()).toEqual([
    "add-sample-to-slot",
    "delete-sample-from-slot",
    "move-sample-in-kit",
    "restore-kit-voices",
    "remove-missing-samples",
    "pick-search-folder",
    "find-all-missing-files",
    "find-missing-files",
    "cancel-find-missing-files",
    "restore-missing-file",
  ]);
});

describe("registerSampleIpcHandlers - undo source grants", () => {
  const settings = { localStorePath: "/store" };

  /** The channel's handler, with a store configured */
  const handlerFor = (channel: string) => {
    registerSampleIpcHandlers(settings);
    return ipcHandler(channel);
  };

  it("remembers the kit's sources before moving within a kit", async () => {
    await handlerFor("move-sample-in-kit")("A0", 1, 0, 2, 0);
    expect(rememberKitSampleSources).toHaveBeenCalledWith(settings, "A0");
  });

  describe("[UC-26] [Q-02] restore-kit-voices", () => {
    const voices = [
      {
        samples: [
          {
            filename: "kick.wav",
            gain_db: -6,
            slot_number: 0,
            source_path: "/samples/kick.wav",
            wav_bit_depth: 16,
            wav_bitrate: 705600,
            wav_channels: 1,
            wav_sample_rate: 44100,
          },
        ],
        voice: 1,
      },
    ];
    it("restores through one service call once every file is allowed", async () => {
      const result = await handlerFor("restore-kit-voices")("A0", voices);

      expect(result).toEqual({ success: true });
      expect(checkSampleSourceAccess).toHaveBeenCalledWith(
        settings,
        "/samples/kick.wav",
      );
      expect(sampleService.restoreVoices).toHaveBeenCalledWith(
        settings,
        "A0",
        voices,
      );
    });

    it("refuses a file Romper may not read, and restores nothing", async () => {
      vi.mocked(checkSampleSourceAccess).mockResolvedValueOnce({
        error: "Access denied",
        ok: false,
      });

      const result = await handlerFor("restore-kit-voices")("A0", voices);

      expect(result).toEqual({ error: "Access denied", success: false });
      expect(sampleService.restoreVoices).not.toHaveBeenCalled();
    });

    it("refuses something that isn't a list of voices", async () => {
      const result = await handlerFor("restore-kit-voices")("A0", "nope");

      expect(result).toMatchObject({ success: false });
      expect(sampleService.restoreVoices).not.toHaveBeenCalled();
    });
  });

  describe("[UC-05] find missing files (#823)", () => {
    it("refuses a kit name that isn't one, and a missing store", async () => {
      expect(await handlerFor("pick-search-folder")("")).toEqual({
        error: "Kit name must be a string",
        success: false,
      });
      registerSampleIpcHandlers({});
      expect(await ipcHandler("find-missing-files")("A0", "/x")).toEqual({
        error: "No local store path configured",
        success: false,
      });
      expect(await handlerFor("find-missing-files")("A0", "")).toEqual({
        error: "Folder must be a string",
        success: false,
      });
      expect(missingFileSearch.find).not.toHaveBeenCalled();
    });

    it("searches and cancels through the shared search", async () => {
      await handlerFor("pick-search-folder")("A0");
      expect(missingFileSearch.pickFolder).toHaveBeenCalledWith(
        "/store",
        "A0",
        expect.any(Function),
        expect.any(Function),
      );
      await handlerFor("find-missing-files")("A0", "/picked");
      expect(missingFileSearch.find).toHaveBeenCalledWith(
        "/store",
        "A0",
        "/picked",
      );
      await handlerFor("pick-search-folder")(null);
      expect(missingFileSearch.pickFolder).toHaveBeenLastCalledWith(
        "/store",
        null,
        expect.any(Function),
        expect.any(Function),
      );
      await handlerFor("find-all-missing-files")("/picked");
      expect(missingFileSearch.findAll).toHaveBeenCalledWith(
        "/store",
        "/picked",
      );
      await handlerFor("cancel-find-missing-files")();
      expect(missingFileSearch.cancel).toHaveBeenCalled();
    });

    it("checks the kit again after a restore that worked, not after one that failed", async () => {
      const restore = handlerFor("restore-missing-file");
      await restore("A0", {
        foundPath: "/f.wav",
        kind: "restore",
        sampleId: 3,
      });
      expect(restoreMissingFile).toHaveBeenCalledWith(
        "/store",
        "A0",
        3,
        "/f.wav",
      );
      expect(storeCheckService.recheckKit).toHaveBeenCalledWith("A0");

      vi.mocked(storeCheckService.recheckKit).mockClear();
      const restored = {
        fileName: "f.wav",
        foundPath: "/f.wav",
        kind: "copy",
        path: "/store/A0/f.wav",
        sampleId: 3,
      };
      await restore("A0", { kind: "undo", restored });
      expect(undoRestoreMissingFile).toHaveBeenCalledWith(
        "/store",
        "A0",
        restored,
      );
      expect(storeCheckService.recheckKit).not.toHaveBeenCalled();
    });

    it("refuses a restore request that isn't one", async () => {
      const restore = handlerFor("restore-missing-file");
      for (const request of [
        undefined,
        { kind: "other" },
        { foundPath: "", kind: "restore", sampleId: 1 },
        { kind: "undo", restored: { kind: "repoint", sampleId: 1 } },
        { kind: "undo", restored: { kind: "copy", path: "/a", sampleId: 1.5 } },
      ]) {
        expect(await restore("A0", request)).toMatchObject({
          success: false,
        });
      }
      expect(restoreMissingFile).not.toHaveBeenCalled();
      expect(undoRestoreMissingFile).not.toHaveBeenCalled();
    });
  });
});

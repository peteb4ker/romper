import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real setup service runs here; its record isn't written to disk
vi.mock("../services/setupRecord.js", () => ({
  hasSetupRecord: vi.fn(() => false),
  writeSetupRecord: vi.fn(),
}));

// Mock electron
vi.mock("electron", () => ({
  ipcMain: {
    handle: vi.fn(),
  },
}));

// Mock database operations (simple pass-through mocks)
vi.mock("../db/romperDbCoreORM", () => ({
  addKit: vi.fn(),
  addSample: vi.fn(),
  createRomperDbFile: vi.fn(),
  getAllBanks: vi.fn(),
  getKit: vi.fn(),
  getKits: vi.fn(),
  getKitSamples: vi.fn(),
  toggleKitFavorite: vi.fn(),
  updateKit: vi.fn(),
  updateVoiceAlias: vi.fn(),
  updateVoiceStereoMode: vi.fn(() => ({ success: true })),
}));

// Mock services
vi.mock("../services/sampleService.js", () => ({
  sampleService: {
    addSampleToSlot: vi.fn(),
    deleteSampleFromSlot: vi.fn(),
  },
}));

vi.mock("../services/scanService.js", () => ({
  scanService: {
    rescanKit: vi.fn(),
  },
}));

vi.mock("../services/storeCheckService.js", () => ({
  storeCheckService: { noteKitOpened: vi.fn(), recheckKit: vi.fn() },
}));

// Mock audio utilities
vi.mock("../audioUtils.js", () => ({
  getAudioMetadata: vi.fn(),
  validateSampleFormat: vi.fn(() => ({ success: true })),
}));

vi.mock("../services/localStoreService.js", () => ({
  localStoreService: {
    validateLocalStoreOpens: vi.fn(() => ({ isValid: true })),
  },
}));

// Path authorization is unit-tested in security/__tests__; here it is a
// switch so each guarded channel can be checked allowed and denied.
vi.mock("../security/pathAccess.js", () => ({
  checkPathAccess: vi.fn(() => Promise.resolve({ ok: true })),
  checkSetupDatabaseDirAccess: vi.fn(() => Promise.resolve({ ok: true })),
  checkSetupPathAccess: vi.fn(() => Promise.resolve({ ok: true })),
  pathAccess: { useSettings: vi.fn() },
}));

vi.mock("../security/sampleSourceAccess.js", () => ({
  checkSampleSourceAccess: vi.fn(() => Promise.resolve({ ok: true })),
  rememberKitSampleSources: vi.fn(() => Promise.resolve()),
}));

import { ipcChannels, ipcHandler } from "../../../tests/utils/ipcHandler.js";
import { validateSampleFormat } from "../audioUtils.js";
import * as romperDbCore from "../db/romperDbCoreORM";
import { registerDbIpcHandlers } from "../dbIpcHandlers";
import {
  checkPathAccess,
  checkSetupDatabaseDirAccess,
  checkSetupPathAccess,
} from "../security/pathAccess.js";
import { checkSampleSourceAccess } from "../security/sampleSourceAccess.js";
import { localStoreService } from "../services/localStoreService.js";
import { localStoreSetupService } from "../services/localStoreSetupService.js";
import { sampleService } from "../services/sampleService.js";
import { scanService } from "../services/scanService.js";
import { storeCheckService } from "../services/storeCheckService.js";

const mockSampleService = vi.mocked(sampleService);
const mockScanService = vi.mocked(scanService);
const DENIED = { error: "Access denied: outside granted folders", ok: false };

describe("dbIpcHandlers - Routing Tests", () => {
  const mockInMemorySettings = {
    localStorePath: "/test/path",
  };

  beforeEach(() => {
    // Set up successful service responses
    mockSampleService.addSampleToSlot.mockReturnValue({
      data: { sampleId: 123 },
      success: true,
    });
    mockSampleService.deleteSampleFromSlot.mockReturnValue({ success: true });
    mockScanService.rescanKit.mockResolvedValue({
      data: {
        addedSamples: 0,
        locked: false,
        metadataUpdated: 0,
        missingSamples: [],
        scannedSamples: 5,
        skippedFiles: [],
        updatedVoices: 2,
      },
      success: true,
    });

    // Mock database operations
    vi.mocked(romperDbCore.createRomperDbFile).mockResolvedValue({
      success: true,
    });
    vi.mocked(romperDbCore.addKit).mockReturnValue({ success: true });
    vi.mocked(romperDbCore.addSample).mockReturnValue({ success: true });
    vi.mocked(romperDbCore.getAllBanks).mockReturnValue({
      data: [],
      success: true,
    });
    vi.mocked(romperDbCore.getKits).mockReturnValue({
      data: [],
      success: true,
    });

    registerDbIpcHandlers(mockInMemorySettings);
  });

  describe("Handler Registration", () => {
    it("[Q-03] no longer registers channels the renderer stopped using", () => {
      for (const channel of [
        "get-all-samples",
        "get-audio-metadata",
        "get-favorite-kits",
        "get-favorite-kits-count",
        "get-kits-metadata",
        "rescan-kits-missing-metadata",
        "validate-sample-sources",
        // #611: replacing a sample won't be built (UC-20)
        "replace-sample-in-slot",
        // #567: the store's bank name files are only written, from banks.artist
        "scan-banks",
      ]) {
        expect(ipcChannels()).not.toContain(channel);
      }
    });
  });

  describe("Database Operation Handlers", () => {
    it("create-romper-db creates the database through the setup guard", async () => {
      const handler = ipcHandler("create-romper-db");
      await handler("/test/path/.romperdb");

      expect(romperDbCore.createRomperDbFile).toHaveBeenCalledWith(
        "/test/path/.romperdb",
      );
    });

    // Linking is an edit, so a read-only kit keeps its stereo setting
    it("update-voice-stereo-mode refuses a kit that isn't editable", async () => {
      vi.mocked(romperDbCore.getKit).mockReturnValueOnce({
        data: { editable: false, name: "A0" },
        success: true,
      } as ReturnType<typeof romperDbCore.getKit>);
      const result = await ipcHandler("update-voice-stereo-mode")(
        "A0",
        1,
        true,
      );
      expect(result).toEqual({
        error:
          "Kit A0 isn't editable. Make it editable to link or unlink voices.",
        success: false,
      });
      expect(romperDbCore.updateVoiceStereoMode).not.toHaveBeenCalled();
    });

    it("update-voice-stereo-mode links voices in an editable kit", async () => {
      vi.mocked(romperDbCore.getKit)
        .mockReturnValueOnce({
          data: { editable: true, name: "A0" },
          success: true,
        } as ReturnType<typeof romperDbCore.getKit>)
        .mockReturnValueOnce({
          data: { editable: true, name: "A0", samples: [] },
          success: true,
        } as unknown as ReturnType<typeof romperDbCore.getKit>);
      const result = await ipcHandler("update-voice-stereo-mode")(
        "A0",
        1,
        true,
      );
      expect(romperDbCore.updateVoiceStereoMode).toHaveBeenCalledWith(
        "/test/path/.romperdb",
        "A0",
        1,
        true,
      );
      // [Q-01] The change returns the kit, without its samples (#452)
      expect(result).toEqual({
        data: { editable: true, name: "A0" },
        success: true,
      });
    });

    it("[Q-01] update-step-pattern returns the kit without its samples, and no kit if it can't be read back (#452)", async () => {
      vi.mocked(romperDbCore.updateKit).mockReturnValue({ success: true });
      vi.mocked(romperDbCore.getKit).mockReturnValueOnce({
        data: { name: "A0", samples: [], step_pattern: [[1]] },
        success: true,
      } as unknown as ReturnType<typeof romperDbCore.getKit>);
      const handler = ipcHandler("update-step-pattern");

      expect(await handler("A0", [[1]])).toEqual({
        data: { name: "A0", step_pattern: [[1]] },
        success: true,
      });

      vi.mocked(romperDbCore.getKit).mockReturnValueOnce({
        error: "database is locked",
        success: false,
      });
      expect(await handler("A0", [[1]])).toEqual({ success: true });

      vi.mocked(romperDbCore.updateKit).mockReturnValueOnce({
        error: "Kit 'A0' not found",
        success: false,
      });
      expect(await handler("A0", [[1]])).toEqual({
        error: "Kit 'A0' not found",
        success: false,
      });
    });

    it.each([
      ["update-step-pattern", ["A0", [[1]]], { step_pattern: [[1]] }],
      ["update-step-pattern", ["A0", [[1]], "B"], { step_pattern_b: [[1]] }],
      ["update-kit-sequence-order", ["A0", "AAAB"], { sequence_order: "AAAB" }],
      ["dismiss-sequence-note", ["A0"], { sequence_was_approximated: false }],
      [
        "restore-kit-sequence",
        ["A0", { sliceStepsB: null, stepPattern: [[1]], stepPatternB: null }],
        { slice_steps_b: null, step_pattern: [[1]], step_pattern_b: null },
      ],
    ])("[UC-31] %s %j saves %j", async (channel, args, saved) => {
      vi.mocked(romperDbCore.updateKit)
        .mockClear()
        .mockReturnValue({ success: true });
      vi.mocked(romperDbCore.getKit).mockReturnValueOnce({
        data: { name: "A0" },
        success: true,
      } as unknown as ReturnType<typeof romperDbCore.getKit>);
      const result = await ipcHandler(channel)(...args);
      expect(result.success).toBe(true);
      expect(romperDbCore.updateKit).toHaveBeenCalledWith(
        "/test/path/.romperdb",
        "A0",
        saved,
      );
    });

    it.each([
      ["update-step-pattern", [[[1]], "C"], /Sequence must be A or B/],
      ["update-slice-steps", [[[null]], 1], /Sequence must be A or B/],
      ["update-kit-sequence-order", ["BA"], /Play order must be A, B, ABAB/],
      [
        "restore-kit-sequence",
        [{ stepPattern: null }],
        /No sequence to restore/,
      ],
      ["restore-kit-sequence", [{}], /No sequence to restore/],
    ])("[UC-31] %s refuses %j", async (channel, args, error) => {
      vi.mocked(romperDbCore.updateKit).mockClear();
      const result = await ipcHandler(channel)("A0", ...args);
      expect(result).toMatchObject({ success: false });
      expect(result.error).toMatch(error);
      expect(romperDbCore.updateKit).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["add-sample-to-slot", ["A0", 1, 0, "/kick.wav"], "addSampleToSlot"],
    ["delete-sample-from-slot", ["A0", 3, 7], "deleteSampleFromSlot"],
  ] as const)("%s %j goes to sampleService", async (channel, args, method) => {
    vi.mocked(romperDbCore.getKitSamples).mockReturnValue({
      data: [],
      success: true,
    });
    vi.mocked(romperDbCore.getKit).mockReturnValue({
      data: { name: "A0", samples: [] },
      success: true,
    } as unknown as ReturnType<typeof romperDbCore.getKit>);
    expect(await ipcHandler(channel)(...args)).toMatchObject({ success: true });
    expect(sampleService[method]).toHaveBeenCalledWith(
      mockInMemorySettings,
      ...args,
    );
  });

  describe("Scan Service Handlers", () => {
    it("rescan-kit routes to scanService.rescanKit", async () => {
      const handler = ipcHandler("rescan-kit");
      const result = await handler("TestKit");

      expect(result.success).toBe(true);
      expect(mockScanService.rescanKit).toHaveBeenCalledWith(
        mockInMemorySettings,
        "TestKit",
      );
    });

    it("[UC-05] rescan-kit has the store check look at the kit again once the scan worked (#821)", async () => {
      const handler = ipcHandler("rescan-kit");

      await handler("TestKit");

      expect(storeCheckService.recheckKit).toHaveBeenCalledWith("TestKit");
    });

    it("[UC-05] rescan-kit leaves the store check alone when the scan failed (#821)", async () => {
      mockScanService.rescanKit.mockResolvedValue({
        error: "Kit directory not found: /test/path/TestKit",
        success: false,
      });
      const handler = ipcHandler("rescan-kit");

      const result = await handler("TestKit");

      expect(result.success).toBe(false);
      expect(storeCheckService.recheckKit).not.toHaveBeenCalled();
    });
  });

  describe("Error Handling", () => {
    it("handles missing local store path", async () => {
      // Re-register with empty settings
      registerDbIpcHandlers({ localStorePath: null });

      const handler = ipcHandler("get-all-kits");
      const result = await handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe("No local store path configured");
    });
  });

  describe("[Q-07] get-kit keeps to the contract (#472)", () => {
    it("returns the kit it read", async () => {
      const kit = { name: "A5" };
      vi.mocked(romperDbCore.getKit).mockReturnValueOnce({
        data: kit,
        success: true,
      } as unknown as ReturnType<typeof romperDbCore.getKit>);

      expect(await ipcHandler("get-kit")("A5")).toEqual({
        data: kit,
        success: true,
      });
    });

    it("fails for a kit that isn't there, instead of succeeding with no kit", async () => {
      vi.mocked(romperDbCore.getKit).mockReturnValueOnce({
        data: null,
        success: true,
      });

      expect(await ipcHandler("get-kit")("Z9")).toEqual({
        error: "Kit Z9 not found",
        success: false,
      });
    });

    it("passes on a read that failed", async () => {
      vi.mocked(romperDbCore.getKit).mockReturnValueOnce({
        error: "database is locked",
        success: false,
      });

      expect(await ipcHandler("get-kit")("A5")).toEqual({
        error: "database is locked",
        success: false,
      });
    });
  });

  describe("update-kit-metadata", () => {
    it("saves the kit's alias and whether it's editable", async () => {
      const updates = { alias: "Updated Kit", editable: true };
      vi.mocked(romperDbCore.updateKit).mockReturnValue({ success: true });

      expect(await ipcHandler("update-kit-metadata")("A0", updates)).toEqual({
        success: true,
      });
      expect(romperDbCore.updateKit).toHaveBeenCalledWith(
        "/test/path/.romperdb",
        "A0",
        updates,
      );
    });

    it("[Q-02] [Q-03] refuses any other field", async () => {
      expect(
        await ipcHandler("update-kit-metadata")("A0", {
          alias: "Updated Kit",
          description: "New description",
        }),
      ).toEqual({
        error: "Kit details can't change description",
        success: false,
      });
      expect(romperDbCore.updateKit).not.toHaveBeenCalled();
    });
  });

  describe("Path authorization", () => {
    describe.each([
      ["setup-import-kit", "importSetupKit", "A5", undefined],
      [
        "setup-import-bank-names",
        "importSetupBankNames",
        "/Volumes/RAMPLE",
        "card",
      ],
      [
        "setup-backup-rample-save",
        "backupSetupRampleSave",
        "/Volumes/RAMPLE",
        "card",
      ],
      ["create-romper-db", "createSetupDatabase", undefined, undefined],
    ] as const)(
      "[UC-01] [Q-03] %s (#564, #786)",
      (channel, method, arg, card) => {
        const args = ["/test/path/.romperdb", ...(arg ? [arg] : [])];
        const answer = { success: true };

        beforeEach(() => {
          vi.spyOn(localStoreSetupService, method).mockReturnValue(
            answer as never,
          );
        });

        afterEach(() => {
          vi.restoreAllMocks();
        });

        it("routes to the setup service", async () => {
          expect(await ipcHandler(channel)(...args)).toEqual(answer);
          expect(localStoreSetupService[method]).toHaveBeenCalledWith(...args);
        });

        it("refuses a database folder outside the roots", async () => {
          vi.mocked(checkSetupDatabaseDirAccess).mockResolvedValue(DENIED);

          expect(await ipcHandler(channel)(...args)).toEqual({
            error: DENIED.error,
            success: false,
          });
          expect(checkSetupDatabaseDirAccess).toHaveBeenCalledWith(args[0]);
          expect(localStoreSetupService[method]).not.toHaveBeenCalled();
        });

        it.runIf(card)("refuses a card outside the roots", async () => {
          vi.mocked(checkSetupPathAccess).mockResolvedValue(DENIED);

          expect(await ipcHandler(channel)(...args)).toEqual({
            error: DENIED.error,
            success: false,
          });
          expect(checkSetupPathAccess).toHaveBeenCalledWith(arg);
          expect(localStoreSetupService[method]).not.toHaveBeenCalled();
        });
      },
    );

    it("[Q-03] get-all-kits reads the configured store, not a renderer path", async () => {
      await ipcHandler("get-all-kits")("/attacker/.romperdb");
      expect(romperDbCore.getKits).toHaveBeenCalledWith("/test/path/.romperdb");
    });

    it("validate-local-store-opens refuses a renderer path outside the roots", async () => {
      vi.mocked(checkPathAccess).mockResolvedValueOnce(DENIED);
      const result = await ipcHandler("validate-local-store-opens")(
        "/Users/me",
      );
      expect(checkPathAccess).toHaveBeenCalledWith("/Users/me");
      expect(result).toEqual({ error: DENIED.error, isValid: false });
      expect(localStoreService.validateLocalStoreOpens).not.toHaveBeenCalled();
    });

    describe("[Q-07] the validate-local-store channels keep to the contract (#472)", () => {
      afterEach(() => {
        vi.unstubAllEnvs();
      });

      it("validate-local-store-opens says no store is set in its result, rather than throwing", async () => {
        vi.stubEnv("ROMPER_LOCAL_PATH", "");
        registerDbIpcHandlers({ localStorePath: null });

        await expect(
          ipcHandler("validate-local-store-opens")(),
        ).resolves.toEqual({
          error: "No local store path provided or configured",
          isValid: false,
        });
      });

      it("validate-local-store-opens checks the folder it's given, not the ROMPER_LOCAL_PATH store", async () => {
        vi.stubEnv("ROMPER_LOCAL_PATH", "/env/store");

        await ipcHandler("validate-local-store-opens")("/picked/store");

        expect(localStoreService.validateLocalStoreOpens).toHaveBeenCalledWith(
          "/picked/store",
        );
      });

      it("validate-local-store-opens checks the ROMPER_LOCAL_PATH store ahead of the saved one", async () => {
        vi.stubEnv("ROMPER_LOCAL_PATH", "/env/store");

        await ipcHandler("validate-local-store-opens")();

        expect(localStoreService.validateLocalStoreOpens).toHaveBeenCalledWith(
          "/env/store",
        );
      });
    });

    it("[UC-05] validate-local-store-opens checks only that the store opens (#813)", async () => {
      const result = await ipcHandler("validate-local-store-opens")(
        "/picked/store",
      );
      expect(result).toEqual({ isValid: true });
      expect(localStoreService.validateLocalStoreOpens).toHaveBeenCalledWith(
        "/picked/store",
      );
    });

    it("validate-sample-format only reads sample sources the user gave Romper", async () => {
      vi.mocked(checkSampleSourceAccess).mockResolvedValueOnce(DENIED);
      const result = await ipcHandler("validate-sample-format")("/etc/passwd");
      expect(checkSampleSourceAccess).toHaveBeenCalledWith(
        mockInMemorySettings,
        "/etc/passwd",
      );
      expect(result).toEqual({ error: DENIED.error, success: false });
      expect(validateSampleFormat).not.toHaveBeenCalled();
    });

    it("validate-sample-format reads a sample source the user gave Romper", async () => {
      const result = await ipcHandler("validate-sample-format")(
        "/picked/kick.wav",
      );
      expect(result).toEqual({ success: true });
      expect(validateSampleFormat).toHaveBeenCalledWith("/picked/kick.wav");
    });
  });
});

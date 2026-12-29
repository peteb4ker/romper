import type {
  Kit,
  KitWithRelations,
  Sample,
  Voice,
} from "@romper/shared/db/schema";
import type { ElectronAPI } from "@romper/shared/electronApi";

import { vi } from "vitest";

/**
 * A mock of one ElectronAPI method, typed by the contract, so a default
 * result that drifts from shared/electronApi.ts fails typecheck (#472)
 */
function mockMethod<K extends keyof ElectronAPI>(
  _name: K,
  implementation?: ElectronAPI[K],
) {
  return vi.fn<ElectronAPI[K]>(implementation);
}

const kitRow = (name: string, overrides: Partial<Kit> = {}): Kit => ({
  alias: null,
  bank_letter: name.charAt(0),
  bpm: 120,
  editable: false,
  is_favorite: false,
  locked: false,
  modified_since_sync: false,
  name,
  removed_files: null,
  sequence_order: "A",
  sequence_was_approximated: false,
  slice_steps: null,
  slice_steps_b: null,
  slicer_division: 16,
  step_pattern: null,
  step_pattern_b: null,
  step_pattern_before_ab: null,
  swing: 50,
  trigger_conditions: null,
  ...overrides,
});

const voiceRow = (id: number, kitName: string, voiceNumber: number): Voice => ({
  id,
  kit_name: kitName,
  sample_mode: "first",
  slice_enabled: false,
  slice_max_length: 2,
  slice_roll_amount: 100,
  slice_vary_length: false,
  stereo_choice: null,
  stereo_mode: false,
  voice_alias: null,
  voice_number: voiceNumber,
  voice_volume: 100,
});

const sampleRow = (
  id: number,
  filename: string,
  voiceNumber: number,
): Sample => ({
  filename,
  gain_db: 0,
  id,
  kit_name: "A0",
  slot_number: 0,
  source_mtime_ms: null,
  source_path: `/mock/local/store/A0/${filename}`,
  source_size: null,
  source_status: null,
  trim_end_frames: null,
  trim_start_frames: null,
  tune_cents: 0,
  tune_key: null,
  voice_number: voiceNumber,
  wav_bit_depth: null,
  wav_bitrate: null,
  wav_channels: null,
  wav_format_tag: null,
  wav_frames: null,
  wav_sample_rate: null,
});

const mockKit: KitWithRelations = {
  ...kitRow("A0", {
    alias: "A0",
    step_pattern: Array.from({ length: 4 }, () => Array(16).fill(0)),
  }),
  voices: [1, 2, 3, 4].map((n) => voiceRow(n, "A0", n)),
};

const emptyScan = {
  addedSamples: 0,
  locked: false,
  metadataUpdated: 0,
  missingSamples: [],
  scannedSamples: 0,
  skippedFiles: [],
  updatedVoices: 0,
};

/**
 * Centralized ElectronAPI mock factory
 * Used across renderer tests to avoid duplication of 75+ electronAPI mock
 * instances. Checked against the contract with `satisfies`, so a member
 * missing here, or one the contract doesn't have, fails typecheck (#472).
 */
export const createElectronAPIMock = (
  overrides: Partial<typeof window.electronAPI> = {},
) => ({
  ...({
    // Sample operations
    addSampleToSlot: mockMethod("addSampleToSlot", async () => ({
      success: true,
    })),
    cancelFindMissingFiles: mockMethod(
      "cancelFindMissingFiles",
      async () => undefined,
    ),
    cancelKitSync: mockMethod("cancelKitSync", async () => undefined),
    cancelSetup: mockMethod("cancelSetup", async () => ({
      success: true,
    })),
    // Filesystem pre-checks
    checkDiskSpace: mockMethod("checkDiskSpace", async () => ({
      availableBytes: 10 * 1024 * 1024 * 1024,
      requiredBytes: 0,
      sufficient: true,
    })),
    checkExistingLocalStore: mockMethod(
      "checkExistingLocalStore",
      async () => ({ exists: false }),
    ),
    checkKitSampleFiles: mockMethod("checkKitSampleFiles", async () => ({
      data: { changed: 0, checked: 0 },
      success: true,
    })),
    checkPathWritable: mockMethod("checkPathWritable", async () => ({
      writable: true,
    })),
    cleanupPartialInit: mockMethod("cleanupPartialInit", async () => ({
      removed: true,
    })),
    // Application operations
    closeApp: mockMethod("closeApp", async () => undefined),
    copyDir: mockMethod("copyDir", async () => ({ success: true })),

    copyKit: mockMethod("copyKit", async () => ({ success: true })),

    // Kit operations
    createKit: mockMethod("createKit", async () => ({ success: true })),
    // Database setup
    createRomperDb: mockMethod("createRomperDb", async () => ({
      success: true,
    })),
    deleteKit: mockMethod("deleteKit", async () => ({ success: true })),
    deleteSampleFromSlot: mockMethod("deleteSampleFromSlot", async () => ({
      success: true,
    })),

    dismissSequenceNote: mockMethod("dismissSequenceNote", async () => ({
      success: true,
    })),

    // Archive operations
    downloadAndExtractArchive: mockMethod(
      "downloadAndExtractArchive",
      async () => ({ success: true }),
    ),
    ensureDir: mockMethod("ensureDir", async () => ({ success: true })),
    findAllMissingFiles: mockMethod("findAllMissingFiles", async () => ({
      data: { cancelled: false, folderName: "", incomplete: null, kits: [] },
      success: true,
    })),
    findMissingFiles: mockMethod("findMissingFiles", async () => ({
      data: {
        cancelled: false,
        files: [],
        folderName: "",
        incomplete: null,
        kitEditable: true,
      },
      success: true,
    })),
    finishSetup: mockMethod("finishSetup", async () => ({
      success: true,
    })),
    // Sync operations
    generateSyncChangeSummary: mockMethod(
      "generateSyncChangeSummary",
      async () => ({ success: true }),
    ),
    getAllBanks: mockMethod("getAllBanks", async () => ({
      data: [],
      success: true,
    })),

    getAllSamplesForKit: mockMethod("getAllSamplesForKit", () =>
      Promise.resolve({
        data: [
          sampleRow(1, "1 Kick.wav", 1),
          sampleRow(2, "2 Snare.wav", 2),
          sampleRow(3, "3 Hat.wav", 3),
          sampleRow(4, "4 Tom.wav", 4),
        ],
        success: true,
      }),
    ),
    getKit: mockMethod("getKit", async () => ({
      data: mockKit,
      success: true,
    })),
    getKitDeleteSummary: mockMethod("getKitDeleteSummary", async () => ({
      data: { kitName: "A0", locked: false, sampleCount: 0, voiceCount: 4 },
      success: true,
    })),
    getKitRampleSave: mockMethod("getKitRampleSave", async () => ({
      data: { kitName: "A0", status: "noCopy" },
      success: true,
    })),
    // Database operations
    getKits: mockMethod("getKits", async () => ({
      data: [kitRow("A0"), kitRow("A1")],
      success: true,
    })),
    // Local store operations
    getLocalStoreStatus: mockMethod("getLocalStoreStatus", async () => ({
      hasLocalStore: true,
      isValid: true,
    })),
    getSampleAudioBuffer: mockMethod("getSampleAudioBuffer", async () => ({
      data: { bytes: new ArrayBuffer(8), version: "mock-version" },
      success: true,
    })),
    getStoreCheckStatus: mockMethod("getStoreCheckStatus", async () => ({
      data: { kits: [], lastCompletedAt: null, state: "idle" },
      success: true,
    })),
    // Settings operations
    getUserHomeDir: mockMethod("getUserHomeDir", async () => "/mock/home"),
    listFilesInRoot: mockMethod("listFilesInRoot", (path: string) => {
      // When called with common local store paths, return kit folders
      if (
        path === "/sd" ||
        path === "/mock/local/store" ||
        path.includes("local")
      ) {
        return Promise.resolve({ data: ["A0", "A1", "B0"], success: true });
      }
      // When called with specific kit paths, return WAV files
      return Promise.resolve({
        data: ["1 kick.wav", "2 snare.wav", "3 hat.wav", "4 tom.wav"],
        success: true,
      });
    }),
    // Move operations
    moveSampleInKit: mockMethod("moveSampleInKit", async () => ({
      success: true,
    })),
    onLocalStoreDatabaseMissing: mockMethod(
      "onLocalStoreDatabaseMissing",
      () => () => {},
    ),
    onStoreCheckUpdated: mockMethod("onStoreCheckUpdated", () => () => {}),

    onSyncProgress: mockMethod("onSyncProgress", () => () => {}),
    openExternal: mockMethod("openExternal", async () => ({
      success: true,
    })),
    pickSearchFolder: mockMethod("pickSearchFolder", async () => ({
      data: null,
      success: true,
    })),
    readSettings: mockMethod("readSettings", async () => ({
      localStorePath: "/mock/local/store",
      sdCardPath: "/mock/sd/card",
      themeMode: "light",
    })),
    removeMissingSamples: mockMethod("removeMissingSamples", async () => ({
      data: { samples: 0, voicesBefore: [] },
      success: true,
    })),
    requestLocalStoreAccess: mockMethod(
      "requestLocalStoreAccess",
      async () => ({ granted: true }),
    ),
    rescanKit: mockMethod("rescanKit", async () => ({
      data: { ...emptyScan, scannedSamples: 4, updatedVoices: 4 },
      success: true,
    })),
    restoreKitSequence: mockMethod("restoreKitSequence", async () => ({
      success: true,
    })),
    restoreKitVoices: mockMethod("restoreKitVoices", async () => ({
      success: true,
    })),
    restoreMissingFile: mockMethod("restoreMissingFile", async () => ({
      data: { changed: false, restored: null },
      success: true,
    })),
    selectExistingLocalStore: mockMethod(
      "selectExistingLocalStore",
      async () => ({
        error: null,
        path: "/mock/existing/path",
        success: true,
      }),
    ),

    selectLocalStorePath: mockMethod(
      "selectLocalStorePath",
      async () => "/mock/custom/path",
    ),
    // File operations
    selectSdCard: mockMethod("selectSdCard", async () => "/sd"),
    setSetting: mockMethod("setSetting", async () => undefined),
    setupBackupRampleSave: mockMethod("setupBackupRampleSave", async () => ({
      data: { status: "missing" },
      success: true,
    })),
    setupImportBankNames: mockMethod("setupImportBankNames", async () => ({
      data: { importedBanks: 0 },
      success: true,
    })),
    setupImportKit: mockMethod("setupImportKit", async () => ({
      data: emptyScan,
      success: true,
    })),

    showItemInFolder: mockMethod("showItemInFolder", async () => undefined),
    startKitSync: mockMethod("startKitSync", async () => ({
      data: {
        cancelled: false,
        skippedFiles: [],
        syncedFiles: 0,
        warnings: [],
      },
      success: true,
    })),
    toggleKitFavorite: mockMethod("toggleKitFavorite", async () => ({
      data: { isFavorite: true },
      success: true,
    })),
    updateBank: mockMethod("updateBank", async () => ({ success: true })),
    updateKit: mockMethod("updateKit", async () => ({ success: true })),
    updateKitBpm: mockMethod("updateKitBpm", async () => ({
      success: true,
    })),
    updateKitSequenceOrder: mockMethod("updateKitSequenceOrder", async () => ({
      success: true,
    })),
    updateKitSlicerDivision: mockMethod(
      "updateKitSlicerDivision",
      async () => ({ success: true }),
    ),
    updateKitSwing: mockMethod("updateKitSwing", async () => ({
      success: true,
    })),
    updateSampleEdits: mockMethod("updateSampleEdits", async () => ({
      success: true,
    })),
    updateSampleGain: mockMethod("updateSampleGain", async () => ({
      success: true,
    })),
    updateSliceSteps: mockMethod("updateSliceSteps", async () => ({
      success: true,
    })),
    updateStepPattern: mockMethod("updateStepPattern", async () => ({
      success: true,
    })),
    updateVoiceAlias: mockMethod("updateVoiceAlias", async () => ({
      success: true,
    })),
    updateVoiceSampleMode: mockMethod("updateVoiceSampleMode", async () => ({
      success: true,
    })),
    updateVoiceSliceSettings: mockMethod(
      "updateVoiceSliceSettings",
      async () => ({ success: true }),
    ),
    updateVoiceStereoMode: mockMethod("updateVoiceStereoMode", async () => ({
      success: true,
    })),
    updateVoiceVolume: mockMethod("updateVoiceVolume", async () => ({
      success: true,
    })),
    validateLocalStoreOpens: mockMethod(
      "validateLocalStoreOpens",
      async () => ({ isValid: true }),
    ),

    validateSampleFormat: mockMethod("validateSampleFormat", async () => ({
      success: true,
    })),
  } satisfies ElectronAPI),

  // Apply any overrides
  ...overrides,
});

/**
 * Sets up electronAPI mock on window object for tests
 */
export const setupElectronAPIMock = (
  overrides: Partial<typeof window.electronAPI> = {},
) => {
  window.electronAPI = createElectronAPIMock(overrides);
  return window.electronAPI;
};

/**
 * Default electronAPI mock for vitest setup
 */
export const defaultElectronAPIMock = createElectronAPIMock();

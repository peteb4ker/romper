import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock functions - hoisted to ensure they're available during mocking
const mockClearError = vi.hoisted(() => vi.fn());
const mockGenerateChangeSummary = vi.hoisted(() => vi.fn());
const mockStartSync = vi.hoisted(() => vi.fn());

const mockSyncProgressStore = vi.hoisted(() => ({
  get: () => null,
  set: vi.fn(),
  subscribe: () => () => {},
}));

// Mock the useSyncUpdate hook
vi.mock("../../shared/useSyncUpdate", () => ({
  useSyncUpdate: vi.fn(() => ({
    cancelSync: vi.fn(),
    clearError: mockClearError,
    error: null,
    generateChangeSummary: mockGenerateChangeSummary,
    isLoading: false,
    startSync: mockStartSync,
    syncProgressStore: mockSyncProgressStore,
  })),
}));

import { useKitSync } from "../useKitSync";

describe("useKitSync", () => {
  const mockOnMessage = vi.fn();
  const mockOnRefreshKits = vi.fn();

  const defaultProps = {
    onMessage: mockOnMessage,
    onRefreshKits: mockOnRefreshKits,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("initial state", () => {
    it("initializes with correct default values", () => {
      const { result } = renderHook(() => useKitSync(defaultProps));

      expect(result.current.showSyncDialog).toBe(false);
      expect(result.current.currentSyncKit).toBe(null);
      expect(result.current.currentChangeSummary).toBe(null);
      expect(result.current.isSyncLoading).toBe(false);
    });
  });

  describe("handleSyncToSdCard", () => {
    it("successfully initiates sync process", async () => {
      const { result } = renderHook(() => useKitSync(defaultProps));

      await act(async () => {
        await result.current.handleSyncToSdCard();
      });

      expect(result.current.currentSyncKit).toBe("All Kits");
      // Change summary is not generated immediately anymore - it's generated when SD card is selected
      expect(result.current.currentChangeSummary).toBe(null);
      expect(result.current.showSyncDialog).toBe(true);
    });

    it("initiates sync dialog regardless of change summary", async () => {
      const { result } = renderHook(() => useKitSync(defaultProps));

      await act(async () => {
        await result.current.handleSyncToSdCard();
      });

      // Dialog should open even without a change summary (summary generated later)
      expect(result.current.showSyncDialog).toBe(true);
      expect(result.current.currentSyncKit).toBe("All Kits");
      expect(result.current.currentChangeSummary).toBe(null);
    });
  });

  describe("handleConfirmSync", () => {
    it("successfully completes sync", async () => {
      const mockChangeSummary = { totalChanges: 5 };
      mockGenerateChangeSummary.mockResolvedValue(mockChangeSummary);
      mockStartSync.mockResolvedValue(true);

      const { result } = renderHook(() => useKitSync(defaultProps));

      // Set up the state as if sync was initiated
      await act(async () => {
        await result.current.handleSyncToSdCard();
      });

      await act(async () => {
        await result.current.handleConfirmSync({
          checkEveryFile: false,
          confirmedTarget: false,
          reviewedRemovals: ["Z9"],
          sdCardPath: "/path/to/sd",
          skipInvalidFiles: false,
        });
      });

      expect(mockStartSync).toHaveBeenCalledWith({
        checkEveryFile: false,
        confirmedTarget: false,
        reviewedRemovals: ["Z9"],
        sdCardPath: "/path/to/sd",
        skipInvalidFiles: false,
      });
      // Dialog stays open so user sees "Write Complete" state
      expect(result.current.showSyncDialog).toBe(true);
      expect(mockOnRefreshKits).toHaveBeenCalled();
    });

    it("handles sync failure", async () => {
      const mockChangeSummary = { totalChanges: 5 };
      mockGenerateChangeSummary.mockResolvedValue(mockChangeSummary);
      mockStartSync.mockResolvedValue(false);

      const { result } = renderHook(() => useKitSync(defaultProps));

      // Set up the state as if sync was initiated
      await act(async () => {
        await result.current.handleSyncToSdCard();
      });

      await act(async () => {
        await result.current.handleConfirmSync({
          checkEveryFile: false,
          confirmedTarget: false,
          reviewedRemovals: ["Z9"],
          sdCardPath: "/path/to/sd",
          skipInvalidFiles: false,
        });
      });

      expect(mockStartSync).toHaveBeenCalledWith({
        checkEveryFile: false,
        confirmedTarget: false,
        reviewedRemovals: ["Z9"],
        sdCardPath: "/path/to/sd",
        skipInvalidFiles: false,
      });
      expect(mockOnMessage).toHaveBeenCalledWith(
        "The write to the SD card didn't finish. The write panel says why; fix that, then write again.",
        "error",
      );
    });

    it("does nothing when no SD card path is provided", async () => {
      const { result } = renderHook(() => useKitSync(defaultProps));

      await act(async () => {
        await result.current.handleConfirmSync({
          checkEveryFile: false,
          confirmedTarget: false,
          reviewedRemovals: ["Z9"],
          sdCardPath: null,
          skipInvalidFiles: false,
        });
      });

      expect(mockStartSync).not.toHaveBeenCalled();
    });

    it("calls onRefreshKits after successful sync to update kit browser state", async () => {
      const mockChangeSummary = { totalChanges: 3 };
      mockGenerateChangeSummary.mockResolvedValue(mockChangeSummary);
      mockStartSync.mockResolvedValue(true);

      const { result } = renderHook(() => useKitSync(defaultProps));

      // Set up the state as if sync was initiated
      await act(async () => {
        await result.current.handleSyncToSdCard();
      });

      await act(async () => {
        await result.current.handleConfirmSync({
          checkEveryFile: false,
          confirmedTarget: false,
          reviewedRemovals: ["Z9"],
          sdCardPath: "/path/to/sd",
          skipInvalidFiles: false,
        });
      });

      // Verify refresh is called to update kit modification states
      expect(mockOnRefreshKits).toHaveBeenCalledTimes(1);
    });

    it("does not call onRefreshKits when sync fails", async () => {
      const mockChangeSummary = { totalChanges: 3 };
      mockGenerateChangeSummary.mockResolvedValue(mockChangeSummary);
      mockStartSync.mockResolvedValue(false);

      const { result } = renderHook(() => useKitSync(defaultProps));

      await act(async () => {
        await result.current.handleSyncToSdCard();
      });

      await act(async () => {
        await result.current.handleConfirmSync({
          checkEveryFile: false,
          confirmedTarget: false,
          reviewedRemovals: ["Z9"],
          sdCardPath: "/path/to/sd",
          skipInvalidFiles: false,
        });
      });

      // Verify refresh is NOT called when sync fails
      expect(mockOnRefreshKits).not.toHaveBeenCalled();
    });

    it("handles missing onRefreshKits gracefully", async () => {
      const propsWithoutRefresh = {
        onMessage: mockOnMessage,
        // onRefreshKits not provided
      };

      mockStartSync.mockResolvedValue(true);

      const { result } = renderHook(() => useKitSync(propsWithoutRefresh));

      await act(async () => {
        await result.current.handleSyncToSdCard();
      });

      await act(async () => {
        await result.current.handleConfirmSync({
          checkEveryFile: false,
          confirmedTarget: false,
          reviewedRemovals: ["Z9"],
          sdCardPath: "/path/to/sd",
          skipInvalidFiles: false,
        });
      });

      // Should not throw error when onRefreshKits is not provided
      // Dialog stays open so user sees "Write Complete" state
      expect(result.current.showSyncDialog).toBe(true);
    });
  });

  describe("handleCloseSyncDialog", () => {
    it("resets all sync state", async () => {
      const mockChangeSummary = { totalChanges: 5 };
      mockGenerateChangeSummary.mockResolvedValue(mockChangeSummary);

      const { result } = renderHook(() => useKitSync(defaultProps));

      // Set up the state as if sync was initiated
      await act(async () => {
        await result.current.handleSyncToSdCard();
      });

      expect(result.current.showSyncDialog).toBe(true);
      expect(result.current.currentSyncKit).toBe("All Kits");

      act(() => {
        result.current.handleCloseSyncDialog();
      });

      expect(result.current.showSyncDialog).toBe(false);
      expect(result.current.currentSyncKit).toBe(null);
      expect(result.current.currentChangeSummary).toBe(null);
      expect(mockClearError).toHaveBeenCalled();
    });
  });

  describe("onSdCardPathChange", () => {
    it("updates local state and saves to settings when path is provided", async () => {
      const mockSetSetting = vi.fn().mockResolvedValue(undefined);
      const mockElectronAPI = {
        setSetting: mockSetSetting,
      };
      globalThis.electronAPI =
        mockElectronAPI as unknown as typeof globalThis.electronAPI;

      const { result } = renderHook(() => useKitSync(defaultProps));

      const testPath = "/new/sd/card/path";

      await act(async () => {
        await result.current.onSdCardPathChange(testPath);
      });

      expect(result.current.sdCardPath).toBe(testPath);
      expect(mockSetSetting).toHaveBeenCalledWith("sdCardPath", testPath);
    });

    it("updates local state and saves when path is null to persist clearing selection", async () => {
      const mockSetSetting = vi.fn().mockResolvedValue(undefined);
      const mockElectronAPI = {
        setSetting: mockSetSetting,
      };
      globalThis.electronAPI =
        mockElectronAPI as unknown as typeof globalThis.electronAPI;

      const { result } = renderHook(() => useKitSync(defaultProps));

      await act(async () => {
        await result.current.onSdCardPathChange(null);
      });

      expect(result.current.sdCardPath).toBe(null);
      expect(mockSetSetting).toHaveBeenCalledWith("sdCardPath", null);
    });

    it("handles save errors gracefully", async () => {
      const mockSetSetting = vi
        .fn()
        .mockRejectedValue(new Error("Save failed"));
      const mockElectronAPI = {
        setSetting: mockSetSetting,
      };
      globalThis.electronAPI =
        mockElectronAPI as unknown as typeof globalThis.electronAPI;

      const { result } = renderHook(() => useKitSync(defaultProps));

      const testPath = "/new/sd/card/path";

      await act(async () => {
        await result.current.onSdCardPathChange(testPath);
      });

      expect(result.current.sdCardPath).toBe(testPath);
      expect(mockSetSetting).toHaveBeenCalledWith("sdCardPath", testPath);
      expect(mockOnMessage).toHaveBeenCalledWith(
        "Failed to save SD card path",
        "warning",
      );
    });

    it("works when electronAPI is not available", async () => {
      globalThis.electronAPI =
        undefined as unknown as typeof globalThis.electronAPI;

      const { result } = renderHook(() => useKitSync(defaultProps));

      const testPath = "/new/sd/card/path";

      await act(async () => {
        await result.current.onSdCardPathChange(testPath);
      });

      expect(result.current.sdCardPath).toBe(testPath);
    });
  });
});

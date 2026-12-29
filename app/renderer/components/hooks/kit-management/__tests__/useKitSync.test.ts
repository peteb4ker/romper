import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useKitSync } from "../useKitSync";

const sync = vi.hoisted(() => ({
  cancelSync: vi.fn(),
  clearError: vi.fn(),
  error: null,
  generateChangeSummary: vi.fn(),
  isLoading: false,
  startSync: vi.fn(),
  syncProgressStore: {
    get: () => null,
    set: vi.fn(),
    subscribe: () => () => {},
  },
}));

vi.mock("../../shared/useSyncUpdate", () => ({
  useSyncUpdate: () => sync,
}));

const OPTIONS = {
  checkEveryFile: false,
  confirmedTarget: false,
  reviewedRemovals: ["Z9"],
  sdCardPath: "/path/to/sd",
  skipInvalidFiles: false,
};

/** The hook, with the write panel opened */
async function openPanel(
  props: Partial<Parameters<typeof useKitSync>[0]> = {},
) {
  const onMessage = vi.fn();
  const onRefreshKits = vi.fn();
  const { result } = renderHook(() =>
    useKitSync({ onMessage, onRefreshKits, ...props }),
  );
  await act(async () => result.current.handleSyncToSdCard());
  return { onMessage, onRefreshKits, result };
}

const CLOSED = {
  currentChangeSummary: null,
  currentSyncKit: null,
  showSyncDialog: false,
};

describe("useKitSync", () => {
  it("opens the write panel, whose summary waits for a card, and closes it", async () => {
    const { result } = await openPanel();
    expect(result.current).toMatchObject({
      currentChangeSummary: null,
      currentSyncKit: "All Kits",
      showSyncDialog: true,
    });

    act(() => result.current.handleCloseSyncDialog());

    expect(result.current).toMatchObject(CLOSED);
    expect(sync.clearError).toHaveBeenCalled();
  });

  it("starts with the panel closed", () => {
    const { result } = renderHook(() => useKitSync({ onMessage: vi.fn() }));
    expect(result.current).toMatchObject({ ...CLOSED, isSyncLoading: false });
  });

  describe("handleConfirmSync", () => {
    // The panel stays open to say the write is complete
    it("writes the card, then reloads the kits, with the panel still open", async () => {
      sync.startSync.mockResolvedValue(true);
      const { onMessage, onRefreshKits, result } = await openPanel();

      await act(() => result.current.handleConfirmSync(OPTIONS));

      expect(sync.startSync).toHaveBeenCalledWith(OPTIONS);
      expect(onRefreshKits).toHaveBeenCalledTimes(1);
      expect(onMessage).not.toHaveBeenCalled();
      expect(result.current.showSyncDialog).toBe(true);
    });

    it("says so when the write didn't finish, and reloads nothing", async () => {
      sync.startSync.mockResolvedValue(false);
      const { onMessage, onRefreshKits, result } = await openPanel();

      await act(() => result.current.handleConfirmSync(OPTIONS));

      expect(onMessage).toHaveBeenCalledWith(
        "The write to the SD card didn't finish. The write panel says why; fix that, then write again.",
        "error",
      );
      expect(onRefreshKits).not.toHaveBeenCalled();
    });

    it("does nothing without a card", async () => {
      const { result } = await openPanel();

      await act(() =>
        result.current.handleConfirmSync({ ...OPTIONS, sdCardPath: null }),
      );

      expect(sync.startSync).not.toHaveBeenCalled();
    });

    it("works without a way to reload the kits", async () => {
      sync.startSync.mockResolvedValue(true);
      const { result } = await openPanel({ onRefreshKits: undefined });

      await act(() => result.current.handleConfirmSync(OPTIONS));

      expect(result.current.showSyncDialog).toBe(true);
    });
  });

  describe("onSdCardPathChange", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it.each(["/new/card", null])("keeps and saves %j", async (path) => {
      const { result } = await openPanel();

      await act(async () => result.current.onSdCardPathChange(path));

      expect(result.current.sdCardPath).toBe(path);
      expect(globalThis.electronAPI.setSetting).toHaveBeenCalledWith(
        "sdCardPath",
        path,
      );
    });

    it("keeps the card and says so when it can't be saved", async () => {
      vi.mocked(globalThis.electronAPI.setSetting).mockRejectedValue(
        new Error("Save failed"),
      );
      const { onMessage, result } = await openPanel();

      await act(async () => result.current.onSdCardPathChange("/new/card"));

      expect(result.current.sdCardPath).toBe("/new/card");
      expect(onMessage).toHaveBeenCalledWith(
        "Failed to save SD card path",
        "warning",
      );
    });

    it("keeps the card without the bridge to main", async () => {
      vi.stubGlobal("electronAPI", undefined);
      const { result } = await openPanel();

      await act(async () => result.current.onSdCardPathChange("/new/card"));

      expect(result.current.sdCardPath).toBe("/new/card");
    });
  });
});

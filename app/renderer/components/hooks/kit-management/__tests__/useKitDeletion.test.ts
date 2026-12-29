import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useKitDeletion } from "../useKitDeletion";

// Mock kitOperations
vi.mock("../../../utils/kitOperations", () => ({
  deleteKit: vi.fn(),
  formatKitOperationError: vi.fn(
    (err: unknown, op: string) =>
      `Failed to ${op} kit: ${err instanceof Error ? err.message : String(err)}`,
  ),
  getKitDeleteSummary: vi.fn(),
}));

import { deleteKit, getKitDeleteSummary } from "../../../utils/kitOperations";

const mockDeleteKit = vi.mocked(deleteKit);
const mockGetKitDeleteSummary = vi.mocked(getKitDeleteSummary);

describe("useKitDeletion", () => {
  const mockOnMessage = vi.fn();
  const mockOnRefreshKits = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("[Q-01] [UC-16] taking a deleted kit off the list (#452)", () => {
    it("takes the kit off without reading the kits, when it can", async () => {
      mockDeleteKit.mockResolvedValue(undefined);
      const onKitDeleted = vi.fn();
      const { result } = renderHook(() =>
        useKitDeletion({
          onKitDeleted,
          onMessage: mockOnMessage,
          onRefreshKits: mockOnRefreshKits,
        }),
      );

      await act(async () => {
        await result.current.deleteKitDirect("A5");
      });

      expect(onKitDeleted).toHaveBeenCalledWith("A5");
      expect(mockOnRefreshKits).not.toHaveBeenCalled();
    });

    it("doesn't take a kit off when the delete fails", async () => {
      mockDeleteKit.mockRejectedValue(new Error("Kit not found."));
      const onKitDeleted = vi.fn();
      const { result } = renderHook(() =>
        useKitDeletion({ onKitDeleted, onMessage: mockOnMessage }),
      );

      await act(async () => {
        await expect(result.current.deleteKitDirect("A5")).rejects.toThrow();
      });

      expect(onKitDeleted).not.toHaveBeenCalled();
    });
  });

  describe("[UC-16] requestDeleteSummary", () => {
    it("returns summary for unlocked kit", async () => {
      mockGetKitDeleteSummary.mockResolvedValue({
        kitName: "A5",
        locked: false,
        sampleCount: 3,
        voiceCount: 4,
      });

      const { result } = renderHook(() =>
        useKitDeletion({
          onMessage: mockOnMessage,
          onRefreshKits: mockOnRefreshKits,
        }),
      );

      let summary: { locked: boolean; sampleCount: number } | null = null;
      await act(async () => {
        summary = await result.current.requestDeleteSummary("A5");
      });

      expect(summary).toEqual({ locked: false, sampleCount: 3 });
    });

    it("returns null for locked kit", async () => {
      mockGetKitDeleteSummary.mockResolvedValue({
        kitName: "A5",
        locked: true,
        sampleCount: 3,
        voiceCount: 4,
      });

      const { result } = renderHook(() =>
        useKitDeletion({
          onMessage: mockOnMessage,
          onRefreshKits: mockOnRefreshKits,
        }),
      );

      let summary: { locked: boolean; sampleCount: number } | null = null;
      await act(async () => {
        summary = await result.current.requestDeleteSummary("A5");
      });

      expect(summary).toBeNull();
      expect(mockOnMessage).toHaveBeenCalledWith(
        "Kit is locked. Unlock it before deleting.",
        "warning",
        4000,
      );
    });

    it("returns null on error", async () => {
      mockGetKitDeleteSummary.mockRejectedValue(new Error("DB error"));

      const { result } = renderHook(() =>
        useKitDeletion({
          onMessage: mockOnMessage,
          onRefreshKits: mockOnRefreshKits,
        }),
      );

      let summary: { locked: boolean; sampleCount: number } | null = null;
      await act(async () => {
        summary = await result.current.requestDeleteSummary("A5");
      });

      expect(summary).toBeNull();
      expect(mockOnMessage).toHaveBeenCalledWith(
        "Failed to delete kit: DB error",
        "error",
        5000,
      );
    });
  });

  describe("[UC-16] deleteKitDirect", () => {
    it("deletes kit and refreshes", async () => {
      mockDeleteKit.mockResolvedValue(undefined);

      const { result } = renderHook(() =>
        useKitDeletion({
          onMessage: mockOnMessage,
          onRefreshKits: mockOnRefreshKits,
        }),
      );

      await act(async () => {
        await result.current.deleteKitDirect("A5");
      });

      expect(mockDeleteKit).toHaveBeenCalledWith("A5");
      // Success feedback is now handled by exit animation, not toast
      expect(mockOnRefreshKits).toHaveBeenCalled();
    });

    it("reports the error AND rethrows so the caller can roll back", async () => {
      mockDeleteKit.mockRejectedValue(new Error("Delete failed"));

      const { result } = renderHook(() =>
        useKitDeletion({
          onMessage: mockOnMessage,
          onRefreshKits: mockOnRefreshKits,
        }),
      );

      await act(async () => {
        // Must reject — KitGridItem relies on this to revert its exit animation
        await expect(result.current.deleteKitDirect("A5")).rejects.toThrow(
          "Delete failed",
        );
      });

      expect(mockOnMessage).toHaveBeenCalledWith(
        "Failed to delete kit: Delete failed",
        "error",
        5000,
      );
      expect(mockOnRefreshKits).not.toHaveBeenCalled();
    });
  });
});

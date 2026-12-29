import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../../../tests/factories/kit.factory";
import { useKitDuplication } from "../useKitDuplication";

// Mock the kit operations
vi.mock("../../../utils/kitOperations", () => ({
  duplicateKit: vi.fn(),
  validateKitSlot: vi.fn((slot) => /^[A-Z]\d{1,2}$/.test(slot)),
}));

import { duplicateKit } from "../../../utils/kitOperations";

const mockDuplicateKit = vi.mocked(duplicateKit);

// Use centralized mocks from vitest.setup.ts

describe("useKitDuplication", () => {
  const defaultProps = {
    onRefreshKits: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Use centralized mocks - they should be accessible via window.electronAPI
    if (window.electronAPI?.rescanKit) {
      vi.mocked(window.electronAPI.rescanKit).mockResolvedValue({
        success: true,
      });
    }
  });

  describe("kit duplication", () => {
    it("[Q-01] [UC-15] passes on the copy main returned (#452)", async () => {
      const copy = createMockKitWithRelations({ name: "B0" });
      mockDuplicateKit.mockResolvedValueOnce(copy);
      const { result } = renderHook(() => useKitDuplication(defaultProps));

      let outcome: { error?: string } | undefined;
      await act(async () => {
        outcome = await result.current.duplicateKitDirect("A0", "B0");
      });

      expect(outcome).toEqual({});
      expect(defaultProps.onRefreshKits).toHaveBeenCalledWith("B0", copy);
    });
  });

  describe("[UC-15] duplicateKitDirect", () => {
    it("success returns empty object", async () => {
      mockDuplicateKit.mockResolvedValueOnce(undefined);
      const { result } = renderHook(() => useKitDuplication(defaultProps));

      let response: { error?: string } = {};
      await act(async () => {
        response = await result.current.duplicateKitDirect("A0", "B0");
      });

      expect(response).toEqual({});
      expect(mockDuplicateKit).toHaveBeenCalledWith("A0", "B0");
      expect(defaultProps.onRefreshKits).toHaveBeenCalledWith("B0", undefined);
    });

    it("invalid dest returns error", async () => {
      const { result } = renderHook(() => useKitDuplication(defaultProps));

      let response: { error?: string } = {};
      await act(async () => {
        response = await result.current.duplicateKitDirect("A0", "INVALID");
      });

      expect(response).toEqual({
        error: "Invalid destination slot. Use format A0-Z99.",
      });
      expect(mockDuplicateKit).not.toHaveBeenCalled();
    });

    it("handles API error", async () => {
      mockDuplicateKit.mockRejectedValueOnce(new Error("Copy failed"));
      const { result } = renderHook(() => useKitDuplication(defaultProps));

      let response: { error?: string } = {};
      await act(async () => {
        response = await result.current.duplicateKitDirect("A0", "B0");
      });

      expect(response).toEqual({ error: "Copy failed" });
    });
  });
});

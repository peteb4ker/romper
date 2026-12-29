import type { KitWithRelations } from "@romper/shared/db/schema";

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VoiceSamples } from "../../../kitTypes";

import { createMockKitWithRelations } from "../../../../../../tests/factories/kit.factory";
import { useKitNavigation } from "../useKitNavigation";

// Mock the HMR state manager
vi.mock("../../../../utils/hmrStateManager", () => ({
  markExplicitNavigation: vi.fn(),
}));

describe("useKitNavigation", () => {
  const mockKits: KitWithRelations[] = [
    createMockKitWithRelations({ bank_letter: "A", name: "A0" }),
    createMockKitWithRelations({ bank_letter: "A", name: "A1" }),
    createMockKitWithRelations({ bank_letter: "B", name: "B0" }),
  ];

  const mockAllKitSamples: { [kit: string]: VoiceSamples } = {
    A0: { 1: ["kick.wav"], 2: [], 3: [], 4: [] },
    A1: { 1: ["snare.wav"], 2: [], 3: [], 4: [] },
    B0: { 1: ["hat.wav"], 2: [], 3: [], 4: [] },
  };

  const mockRefreshAllKitsAndSamples = vi.fn();

  beforeEach(() => {
    // Use fake timers to control timeout behavior
    vi.useFakeTimers();
  });

  afterEach(() => {
    // Clean up timers after each test
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  const renderKitNavigation = () =>
    renderHook(() =>
      useKitNavigation({
        allKitSamples: mockAllKitSamples,
        kits: mockKits,
        refreshAllKitsAndSamples: mockRefreshAllKitsAndSamples,
      }),
    );

  it("should initialize with no selected kit", () => {
    const { result } = renderKitNavigation();

    expect(result.current.selectedKit).toBeNull();
    expect(result.current.selectedKitSamples).toBeNull();
    expect(result.current.currentKitIndex).toBe(-1);
  });

  it("should select a kit", () => {
    const { result } = renderKitNavigation();

    act(() => {
      result.current.handleSelectKit("A0");
    });

    expect(result.current.selectedKit).toBe("A0");
    expect(result.current.currentKitIndex).toBe(0);
  });

  it.each([
    { from: "A0", step: "handleNextKit", to: "A1" },
    { from: "B0", step: "handleNextKit", to: "B0" },
    { from: "A1", step: "handlePrevKit", to: "A0" },
    { from: "A0", step: "handlePrevKit", to: "A0" },
  ] as const)("$step goes from $from to $to", ({ from, step, to }) => {
    const { result } = renderKitNavigation();
    act(() => result.current.handleSelectKit(from));

    act(() => result.current[step]());

    expect(result.current.selectedKit).toBe(to);
  });

  it("should sort kits correctly", () => {
    const { result } = renderKitNavigation();

    expect(result.current.sortedKits.map((k) => k.name)).toEqual([
      "A0",
      "A1",
      "B0",
    ]);
  });

  it("should handle empty kits array", () => {
    const { result } = renderHook(() =>
      useKitNavigation({
        allKitSamples: {},
        kits: [],
        refreshAllKitsAndSamples: mockRefreshAllKitsAndSamples,
      }),
    );

    expect(result.current.sortedKits).toEqual([]);
    expect(result.current.selectedKit).toBeNull();
  });

  it("should update selected kit samples when kit is selected", () => {
    const { result } = renderKitNavigation();

    act(() => {
      result.current.handleSelectKit("A0");
    });

    expect(result.current.selectedKitSamples).toEqual({
      1: ["kick.wav"],
      2: [],
      3: [],
      4: [],
    });
  });

  it("should handle selecting non-existent kit", () => {
    const { result } = renderKitNavigation();

    act(() => {
      result.current.handleSelectKit("NONEXISTENT");
    });

    expect(result.current.selectedKit).toBe("NONEXISTENT");
    // Non-existent kit gets default empty voice samples
    expect(result.current.selectedKitSamples).toEqual({
      1: [],
      2: [],
      3: [],
      4: [],
    });
    expect(result.current.currentKitIndex).toBe(-1);
  });

  it("should handle navigation with no selected kit", () => {
    const { result } = renderKitNavigation();

    // Initially no kit selected
    expect(result.current.selectedKit).toBeNull();
    expect(result.current.currentKitIndex).toBe(-1);

    act(() => {
      result.current.handleNextKit();
    });

    // With currentKitIndex -1 (-1 < 2), it selects the next kit (index 0)
    expect(result.current.selectedKit).toBe("A0");

    // Reset to no selection
    act(() => {
      result.current.handleBack();
    });

    act(() => {
      result.current.handlePrevKit();
    });

    // With currentKitIndex -1 (not > 0), prev navigation doesn't work
    expect(result.current.selectedKit).toBeNull();
  });

  it("should memoize sorted kits to prevent unnecessary re-sorts", () => {
    const { rerender, result } = renderHook(
      ({ kits }) =>
        useKitNavigation({
          allKitSamples: mockAllKitSamples,
          kits,
          refreshAllKitsAndSamples: mockRefreshAllKitsAndSamples,
        }),
      { initialProps: { kits: mockKits } },
    );

    const firstSortedKits = result.current.sortedKits;

    // Rerender with same kits - should return same reference
    rerender({ kits: mockKits });
    expect(result.current.sortedKits).toBe(firstSortedKits);

    // Rerender with different kits - should return new reference
    const newKits = [
      ...mockKits,
      {
        alias: null,
        bank_letter: "C",
        editable: false,
        name: "C0",
      } as KitWithRelations,
    ];
    rerender({ kits: newKits });
    expect(result.current.sortedKits).not.toBe(firstSortedKits);
  });

  describe("handleBack", () => {
    it.each([
      ["no parameters", undefined, 0],
      ["a kit to scroll to", "A0", 0],
      ["no refresh", { refresh: false, scrollToKit: "A1" }, 0],
      ["a refresh", { refresh: true, scrollToKit: null }, 1],
    ])("closes the open kit with %s", async (_case, options, refreshes) => {
      const { result } = renderKitNavigation();
      act(() => result.current.handleSelectKit("A0"));

      await act(async () => {
        await result.current.handleBack(options);
      });

      expect(result.current.selectedKit).toBeNull();
      expect(result.current.selectedKitSamples).toBeNull();
      expect(mockRefreshAllKitsAndSamples).toHaveBeenCalledTimes(refreshes);
    });

    it("should mark explicit navigation when going back", async () => {
      const { markExplicitNavigation } =
        await import("../../../../utils/hmrStateManager");

      const { result } = renderKitNavigation();

      await act(async () => {
        await result.current.handleBack();
      });

      expect(markExplicitNavigation).toHaveBeenCalled();
    });
  });

  describe("[UC-06] changing the local store (#568)", () => {
    const renderWithStore = (localStorePath: null | string) =>
      renderHook(
        ({ store }) =>
          useKitNavigation({
            allKitSamples: mockAllKitSamples,
            kits: mockKits,
            localStorePath: store,
            refreshAllKitsAndSamples: mockRefreshAllKitsAndSamples,
          }),
        { initialProps: { store: localStorePath } },
      );

    it("closes the open kit, back to the kit browser", () => {
      const { rerender, result } = renderWithStore("/stores/one");
      act(() => {
        result.current.handleSelectKit("A0");
      });
      expect(result.current.selectedKit).toBe("A0");

      rerender({ store: "/stores/two" });

      expect(result.current.selectedKit).toBeNull();
      expect(result.current.selectedKitSamples).toBeNull();
    });

    it("keeps the open kit while the store stays the same", () => {
      const { rerender, result } = renderWithStore("/stores/one");
      act(() => {
        result.current.handleSelectKit("A0");
      });

      rerender({ store: "/stores/one" });

      expect(result.current.selectedKit).toBe("A0");
    });

    it("lets you open a kit in the new store", () => {
      const { rerender, result } = renderWithStore("/stores/one");
      act(() => {
        result.current.handleSelectKit("A0");
      });
      rerender({ store: "/stores/two" });

      act(() => {
        result.current.handleSelectKit("A0");
      });

      expect(result.current.selectedKit).toBe("A0");
    });
  });
});

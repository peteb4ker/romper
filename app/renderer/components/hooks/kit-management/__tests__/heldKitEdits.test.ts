import type { KitEdit } from "@romper/shared/db/schema";

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../../../tests/factories/kit.factory";
import { setupElectronAPIMock } from "../../../../../../tests/mocks/electron/electronAPI";
import {
  createEmptySliceSteps,
  makeSliceStep,
} from "../../shared/sliceConstants";
import { createDefaultStepPattern } from "../../shared/stepPatternConstants";
import { useSliceSteps } from "../../shared/useSliceSteps";
import { useStepPattern } from "../../shared/useStepPattern";
import { useKitDataManager } from "../useKitDataManager";

/**
 * A slice save's kit is held until a burst of saves ends. The kit it holds
 * is everything about the kit as it was then, so showing it late must not
 * undo what was saved, or read, since.
 */
describe("[Q-02] [UC-30] [UC-33] a kit held back while later edits save", () => {
  // What main holds: each save changes it and returns it, as main does
  let stored: KitEdit;

  const useSequencer = () => {
    const data = useKitDataManager({
      isInitialized: true,
      isLocalStoreReady: true,
      localStorePath: "/store",
    });
    const kit = data.getKitByName("A0");
    const onSaved = (edited?: KitEdit) => {
      if (edited) data.applyKitEdit("A0", edited);
    };
    const steps = useStepPattern({
      initialPattern: kit?.step_pattern,
      kitName: "A0",
      onSaved,
    });
    const slices = useSliceSteps({
      initialDivision: kit?.slicer_division,
      initialSliceSteps: kit?.slice_steps,
      kitName: "A0",
      onSaved,
    });
    return { data, kit, slices, steps };
  };

  beforeEach(() => {
    vi.useFakeTimers();
    const kit = createMockKitWithRelations({
      name: "A0",
      slice_steps: createEmptySliceSteps(),
      step_pattern: createDefaultStepPattern(),
    });
    delete kit.samples;
    stored = kit;
    const save = (change: Partial<KitEdit>) => {
      stored = { ...stored, ...change };
      return Promise.resolve({ data: stored, success: true });
    };
    const read = () => structuredClone({ ...stored, samples: [] });
    setupElectronAPIMock({
      getKit: vi.fn(() => Promise.resolve({ data: read(), success: true })),
      getKits: vi.fn(() => Promise.resolve({ data: [read()], success: true })),
      updateSliceSteps: vi.fn((_kit, slice_steps) => save({ slice_steps })),
      updateStepPattern: vi.fn((_kit, step_pattern) => save({ step_pattern })),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  async function openSequencer() {
    const view = renderHook(useSequencer);
    await act(() => vi.advanceTimersByTimeAsync(0));
    return view;
  }

  function slicesWith(startSlice: number) {
    const slices = createEmptySliceSteps();
    slices[0][3] = makeSliceStep(startSlice, 1, 16);
    return slices;
  }

  it("keeps a step turned on right after a slice is assigned to it", async () => {
    const { result } = await openSequencer();
    const steps = createDefaultStepPattern();
    steps[0][3] = 127;

    await act(async () => {
      await result.current.slices.setSliceSteps(slicesWith(5));
      await result.current.steps.setStepPattern(steps);
    });
    expect(result.current.steps.stepPattern?.[0][3]).toBe(127);

    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(result.current.steps.stepPattern?.[0][3]).toBe(127);
    expect(result.current.slices.sliceSteps).toEqual(slicesWith(5));
  });

  it("keeps what a read brought back after a quick undo", async () => {
    const { result } = await openSequencer();

    await act(async () => {
      await result.current.slices.setSliceSteps(slicesWith(5));
    });
    // Undo: main puts the slices back and the kit is read again
    stored = { ...stored, slice_steps: createEmptySliceSteps() };
    await act(() => result.current.data.refreshKit("A0"));
    expect(result.current.slices.sliceSteps).toEqual(createEmptySliceSteps());

    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(result.current.slices.sliceSteps).toEqual(createEmptySliceSteps());
  });

  it("keeps a BPM saved since, and still shows the held kit", async () => {
    const { result } = await openSequencer();

    await act(async () => {
      await result.current.slices.setSliceSteps(slicesWith(5));
    });
    act(() => result.current.data.updateKit("A0", { bpm: 93 }));
    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(result.current.kit?.bpm).toBe(93);
    expect(result.current.kit?.slice_steps).toEqual(slicesWith(5));
  });
});

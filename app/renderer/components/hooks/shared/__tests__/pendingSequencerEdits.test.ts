import type { DbResult, KitEdit } from "@romper/shared/db/schema";

import { act, renderHook } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../../../tests/factories/kit.factory";
import { setupElectronAPIMock } from "../../../../../../tests/mocks/electron/electronAPI";
import { createDefaultStepPattern } from "../stepPatternConstants";
import { useStepPattern } from "../useStepPattern";

type Answer = () => void;

/**
 * Main as the sequencer sees it: each save is written when it's sent, in
 * order, and answered with the kit as that write left it (#777), but only
 * when the test answers it
 */
function fakeMain() {
  let kit: KitEdit = createMockKitWithRelations({
    name: "A0",
    step_pattern: createDefaultStepPattern(),
    step_pattern_b: createDefaultStepPattern(),
  });
  const answers: Answer[] = [];
  const write = (change: Partial<KitEdit>) => {
    kit = { ...kit, ...change };
    const returned = kit;
    return new Promise<DbResult<KitEdit>>((resolve) => {
      answers.push(() => resolve({ data: returned, success: true }));
    });
  };
  vi.mocked(globalThis.electronAPI.updateStepPattern).mockImplementation(
    (_kit, pattern, sequence) =>
      write(
        sequence === "B"
          ? { step_pattern_b: pattern }
          : { step_pattern: pattern },
      ) as never,
  );
  return { answers, initial: kit };
}

/** Sequences A and B of one kit, shown from what each save returns */
function useSequencer(initial: KitEdit) {
  const [kit, setKit] = React.useState(initial);
  const show = React.useCallback((edited?: KitEdit) => {
    if (edited) setKit(edited);
  }, []);
  const steps = useStepPattern({
    initialPattern: kit.step_pattern,
    kitName: "A0",
    onSaved: show,
  });
  const stepsB = useStepPattern({
    initialPattern: kit.step_pattern_b,
    kitName: "A0",
    onSaved: show,
    sequence: "B",
  });
  return { steps, stepsB };
}

function withStep(pattern: number[][], step: number) {
  return pattern.map((row, v) =>
    v === 0 ? row.map((velocity, s) => (s === step ? 127 : velocity)) : row,
  );
}

// Edits of one kit save in order; each save returns the kit, which can
// arrive while a later edit of the kit is still saving (#778)
describe("[UC-30] [UC-31] [Q-01] sequencer edits still saving stay on screen (#778)", () => {
  beforeEach(() => {
    setupElectronAPIMock();
  });

  it("keeps a step on while it saves, when sequence B's save returns the kit without it", async () => {
    const { answers, initial } = fakeMain();
    const { result } = renderHook(() => useSequencer(initial));

    // Step 1 on, B's step 3 on, then step 2 on: three saves
    act(() => {
      void result.current.steps.setStepPattern(
        withStep(result.current.steps.stepPattern ?? [], 0),
      );
    });
    act(() => {
      void result.current.stepsB.setStepPattern(
        withStep(result.current.stepsB.stepPattern ?? [], 2),
      );
    });
    act(() => {
      void result.current.steps.setStepPattern(
        withStep(result.current.steps.stepPattern ?? [], 1),
      );
    });

    // Step 1's save, then B's, which returns the kit without
    // step 2
    await act(async () => {
      answers[0]();
      answers[1]();
    });
    expect(result.current.steps.stepPattern?.[0].slice(0, 3)).toEqual([
      127, 127, 0,
    ]);
    expect(result.current.stepsB.stepPattern?.[0][2]).toBe(127);

    await act(async () => {
      answers[2]();
    });
    expect(result.current.steps.stepPattern?.[0].slice(0, 3)).toEqual([
      127, 127, 0,
    ]);
    expect(result.current.stepsB.stepPattern?.[0][2]).toBe(127);
  });

  it("keeps B's step while it saves, when A's save returns the kit without it", async () => {
    const { answers, initial } = fakeMain();
    const { result } = renderHook(() => useSequencer(initial));

    act(() => {
      void result.current.stepsB.setStepPattern(
        withStep(result.current.stepsB.stepPattern ?? [], 0),
      );
    });
    act(() => {
      void result.current.steps.setStepPattern(
        withStep(result.current.steps.stepPattern ?? [], 0),
      );
    });
    act(() => {
      void result.current.stepsB.setStepPattern(
        withStep(result.current.stepsB.stepPattern ?? [], 1),
      );
    });

    // A's save returns the kit with B's first step only
    await act(async () => {
      answers[0]();
      answers[1]();
    });
    expect(result.current.stepsB.stepPattern?.[0].slice(0, 2)).toEqual([
      127, 127,
    ]);

    await act(async () => {
      answers[2]();
    });
    expect(result.current.stepsB.stepPattern?.[0].slice(0, 2)).toEqual([
      127, 127,
    ]);
    expect(result.current.steps.stepPattern?.[0][0]).toBe(127);
  });
});

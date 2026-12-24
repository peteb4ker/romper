import type { SequenceSnapshot } from "@romper/shared/undoTypes";

import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  applySequenceEdit,
  createSequenceEditAction,
  mergeSequenceEdit,
  SEQUENCE_MERGE_WINDOW_MS,
  SEQUENCE_RESTORED_EVENT,
  writeSequenceSnapshot,
} from "../sequenceUndo";

/** Sequence A's first step at `step`, and B's at `stepB`; no B without it */
function snapshot(step = 0, stepB?: number): SequenceSnapshot {
  const pattern = (velocity: number) => {
    const rows = Array.from({ length: 4 }, () => new Array(16).fill(0));
    rows[0][0] = velocity;
    return rows;
  };
  const sliceSteps = Array.from({ length: 4 }, () => new Array(16).fill(null));
  return {
    sliceSteps,
    sliceStepsB: null,
    stepPattern: pattern(step),
    stepPatternB: stepB === undefined ? null : pattern(stepB),
  };
}

describe("mergeSequenceEdit", () => {
  const a = snapshot(0);
  const b = snapshot(127);
  const c = snapshot(127, 84);

  it("folds an edit with the same key into the previous one", () => {
    const first = createSequenceEditAction(
      "A0",
      "Edit",
      a,
      b,
      "A",
      "slice:0:0",
    );
    const second = createSequenceEditAction(
      "A0",
      "Edit",
      b,
      c,
      "A",
      "slice:0:0",
    );

    const merged = mergeSequenceEdit(first, second);

    expect(merged?.data.before).toBe(a);
    expect(merged?.data.after).toBe(c);
  });

  it("keeps edits apart without a key, with different keys, or too far apart", () => {
    const first = createSequenceEditAction(
      "A0",
      "Edit",
      a,
      b,
      "A",
      "slice:0:0",
    );
    expect(
      mergeSequenceEdit(
        first,
        createSequenceEditAction("A0", "Edit", b, c, "A"),
      ),
    ).toBeNull();
    expect(
      mergeSequenceEdit(
        first,
        createSequenceEditAction("A0", "Edit", b, c, "A", "slice:0:1"),
      ),
    ).toBeNull();

    const late = createSequenceEditAction("A0", "Edit", b, c, "A", "slice:0:0");
    late.timestamp = new Date(
      first.timestamp.getTime() + SEQUENCE_MERGE_WINDOW_MS + 1,
    );
    expect(mergeSequenceEdit(first, late)).toBeNull();
  });

  it("keeps edits of A and B apart", () => {
    const first = createSequenceEditAction("A0", "Edit", a, b, "A", "step");
    const second = createSequenceEditAction("A0", "Edit", b, c, "B", "step");
    expect(mergeSequenceEdit(first, second)).toBeNull();
  });

  it("never merges into a sample action", () => {
    const sampleAction = {
      ...createSequenceEditAction("A0", "Edit", a, b, "A", "k"),
      type: "ADD_SAMPLE",
    } as never;
    expect(
      mergeSequenceEdit(
        sampleAction,
        createSequenceEditAction("A0", "E", b, c, "A", "k"),
      ),
    ).toBeNull();
  });
});

describe("[UC-26] [UC-31] applySequenceEdit", () => {
  const edit = createSequenceEditAction(
    "A0",
    "Edit",
    snapshot(0, 0),
    snapshot(0, 84),
    "B",
  );
  const listen = () => {
    const restored = vi.fn();
    const onRestored = (e: Event) => restored((e as CustomEvent).detail);
    document.addEventListener(SEQUENCE_RESTORED_EVENT, onRestored);
    return {
      restored,
      stop: () =>
        document.removeEventListener(SEQUENCE_RESTORED_EVENT, onRestored),
    };
  };

  it.each([
    ["undo", edit.data.before],
    ["redo", edit.data.after],
  ] as const)("%s writes B and says B changed", async (direction, target) => {
    vi.mocked(globalThis.electronAPI.restoreKitSequence).mockResolvedValue({
      success: true,
    });
    const { restored, stop } = listen();
    await applySequenceEdit(edit, direction);
    stop();
    expect(globalThis.electronAPI.restoreKitSequence).toHaveBeenLastCalledWith(
      "A0",
      { stepPatternB: target.stepPatternB },
    );
    expect(restored).toHaveBeenCalledWith({ kitName: "A0", sequence: "B" });
  });

  it("says nothing when it isn't saved", async () => {
    vi.mocked(globalThis.electronAPI.restoreKitSequence).mockResolvedValue({
      error: "locked",
      success: false,
    });
    const { restored, stop } = listen();
    expect((await applySequenceEdit(edit, "undo")).success).toBe(false);
    stop();
    expect(restored).not.toHaveBeenCalled();
  });
});

describe("writeSequenceSnapshot", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(globalThis.electronAPI.restoreKitSequence).mockResolvedValue({
      success: true,
    });
  });

  it("writes only the parts that change", async () => {
    const target = snapshot(127);

    const result = await writeSequenceSnapshot("A0", target, snapshot(0));

    expect(result).toEqual({ success: true });
    expect(globalThis.electronAPI.restoreKitSequence).toHaveBeenCalledWith(
      "A0",
      { stepPattern: target.stepPattern },
    );
  });

  it("writes nothing when nothing changes", async () => {
    const result = await writeSequenceSnapshot("A0", snapshot(0), snapshot(0));

    expect(result).toEqual({ success: true });
    expect(globalThis.electronAPI.restoreKitSequence).not.toHaveBeenCalled();
  });

  // #570: three parallel saves could leave the kit part undone
  it("[UC-26] [Q-02] writes every changed part in one call, so a failure applies none", async () => {
    vi.mocked(globalThis.electronAPI.restoreKitSequence).mockResolvedValue({
      error: "disk full",
      success: false,
    });
    const target = snapshot(127, 84);
    target.sliceSteps[0][0] = {
      length: 24,
      locked: false,
      random: false,
      start: 0,
    };

    const result = await writeSequenceSnapshot("A0", target, snapshot(0));

    expect(result).toEqual({ error: "disk full", success: false });
    expect(globalThis.electronAPI.restoreKitSequence).toHaveBeenCalledTimes(1);
    // B's slices don't change, so they aren't written
    expect(globalThis.electronAPI.restoreKitSequence).toHaveBeenCalledWith(
      "A0",
      {
        sliceSteps: target.sliceSteps,
        stepPattern: target.stepPattern,
        stepPatternB: target.stepPatternB,
      },
    );
    expect(globalThis.electronAPI.updateStepPattern).not.toHaveBeenCalled();
    expect(globalThis.electronAPI.updateSliceSteps).not.toHaveBeenCalled();
  });

  it("reports no answer from main as a failure", async () => {
    vi.mocked(globalThis.electronAPI.restoreKitSequence).mockResolvedValue(
      undefined as never,
    );

    const result = await writeSequenceSnapshot(
      "A0",
      snapshot(0, 84),
      snapshot(0),
    );

    expect(result.success).toBe(false);
  });
});

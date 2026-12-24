import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  addSampleAction,
  deleteSampleAction,
} from "../../../../../../tests/factories/undoAction.factory";
import { createSequenceEditAction } from "../sequenceUndo";
import { useUndoRedoState } from "../useUndoRedoState";

const mockAction = addSampleAction();
// The history the actions above belong to
const owner = { kitName: "A0" };

describe("[UC-26] useUndoRedoState", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("initial state", () => {
    it("should initialize with empty stacks and no errors", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      expect(result.current.undoStack).toEqual([]);
      expect(result.current.redoStack).toEqual([]);
      expect(result.current.error).toBeNull();
      expect(result.current.isUndoing).toBe(false);
      expect(result.current.isRedoing).toBe(false);
      expect(result.current.canUndo).toBe(false);
      expect(result.current.canRedo).toBe(false);
      expect(result.current.undoCount).toBe(0);
      expect(result.current.redoCount).toBe(0);
    });
  });

  describe("addAction", () => {
    it("merges a sequencer edit that continues the previous one", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));
      const empty = {
        sliceSteps: [],
        sliceStepsB: null,
        stepPattern: [],
        stepPatternB: null,
      };
      const mid = { ...empty, stepPattern: [[1]] };
      const end = { ...empty, stepPattern: [[2]] };

      act(() => {
        result.current.addAction(
          createSequenceEditAction("A0", "Nudge", empty, mid, "A", "slice:0:0"),
        );
        result.current.addAction(
          createSequenceEditAction("A0", "Nudge", mid, end, "A", "slice:0:0"),
        );
      });

      expect(result.current.undoCount).toBe(1);
      const top = result.current.undoStack[0];
      expect(top.type === "SEQUENCE_EDIT" && top.data.before).toBe(empty);
      expect(top.type === "SEQUENCE_EDIT" && top.data.after).toBe(end);
    });

    it("should add action to undo stack", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      act(() => {
        result.current.addAction(mockAction);
      });

      expect(result.current.undoStack).toHaveLength(1);
      expect(result.current.undoStack[0]).toEqual(mockAction);
      expect(result.current.canUndo).toBe(true);
      expect(result.current.undoCount).toBe(1);
    });

    it("should clear redo stack when adding new action", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      // Add action, undo it, then add a new action
      act(() => {
        result.current.addAction(mockAction);
      });

      act(() => {
        result.current.handleUndoSuccess(mockAction, owner);
      });

      expect(result.current.redoStack).toHaveLength(1);

      act(() => {
        result.current.addAction(deleteSampleAction());
      });

      expect(result.current.redoStack).toHaveLength(0);
      expect(result.current.canRedo).toBe(false);
    });

    it("should clear error when adding action", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      // Set error first
      act(() => {
        result.current.setError("Test error");
      });

      expect(result.current.error).toBe("Test error");

      // Add action should clear error
      act(() => {
        result.current.addAction(mockAction);
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe("[UC-06] one stack per kit in one store (#568)", () => {
    const renderStack = (kitName: string, storePath: string) =>
      renderHook(
        (props: { kitName: string; storePath: string }) =>
          useUndoRedoState(props),
        { initialProps: { kitName, storePath } },
      );

    it("clears undo and redo when the store changes, for a kit of the same name", () => {
      const { rerender, result } = renderStack("A0", "/stores/one");
      act(() => {
        result.current.addAction(deleteSampleAction());
        result.current.addAction(mockAction);
        result.current.handleUndoSuccess(mockAction, {
          kitName: "A0",
          storePath: "/stores/one",
        });
      });
      expect(result.current.undoCount).toBe(1);
      expect(result.current.redoCount).toBe(1);

      rerender({ kitName: "A0", storePath: "/stores/two" });

      expect(result.current.undoCount).toBe(0);
      expect(result.current.redoCount).toBe(0);
      expect(result.current.canUndo).toBe(false);
      expect(result.current.canRedo).toBe(false);
    });

    it("keeps the stack while the kit and store stay the same", () => {
      const { rerender, result } = renderStack("A0", "/stores/one");
      act(() => {
        result.current.addAction(mockAction);
      });

      rerender({ kitName: "A0", storePath: "/stores/one" });

      expect(result.current.undoCount).toBe(1);
    });
  });

  describe("error handling", () => {
    it("should set and clear errors", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      act(() => {
        result.current.setError("Test error");
      });

      expect(result.current.error).toBe("Test error");

      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe("loading states", () => {
    it("should manage undoing state", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      act(() => {
        result.current.setUndoing(true);
      });

      expect(result.current.isUndoing).toBe(true);

      act(() => {
        result.current.setUndoing(false);
      });

      expect(result.current.isUndoing).toBe(false);
    });

    it("should manage redoing state", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      act(() => {
        result.current.setRedoing(true);
      });

      expect(result.current.isRedoing).toBe(true);

      act(() => {
        result.current.setRedoing(false);
      });

      expect(result.current.isRedoing).toBe(false);
    });

    it("should disable canUndo when undoing", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      // Add action to make canUndo true
      act(() => {
        result.current.addAction(mockAction);
      });

      expect(result.current.canUndo).toBe(true);

      // Set undoing state
      act(() => {
        result.current.setUndoing(true);
      });

      expect(result.current.canUndo).toBe(false);
    });

    it("should disable canRedo when redoing", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      // Add action and undo it to populate redo stack
      act(() => {
        result.current.addAction(mockAction);
      });

      act(() => {
        result.current.handleUndoSuccess(mockAction, owner);
      });

      expect(result.current.canRedo).toBe(true);

      // Set redoing state
      act(() => {
        result.current.setRedoing(true);
      });

      expect(result.current.canRedo).toBe(false);
    });
  });

  describe("handleUndoSuccess", () => {
    it("should move action from undo to redo stack", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      // Add action first
      act(() => {
        result.current.addAction(mockAction);
      });

      expect(result.current.undoStack).toHaveLength(1);
      expect(result.current.redoStack).toHaveLength(0);

      // Handle undo success
      act(() => {
        result.current.handleUndoSuccess(mockAction, owner);
      });

      expect(result.current.undoStack).toHaveLength(0);
      expect(result.current.redoStack).toHaveLength(1);
      expect(result.current.redoStack[0]).toEqual(mockAction);
      expect(result.current.canUndo).toBe(false);
      expect(result.current.canRedo).toBe(true);
    });

    it("keeps an edit made while the undo was running (#910)", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));
      const edit = deleteSampleAction();

      act(() => {
        result.current.addAction(mockAction);
        result.current.setUndoing(true);
        result.current.addAction(edit);
        result.current.handleUndoSuccess(mockAction, owner);
        result.current.setUndoing(false);
      });

      expect(result.current.undoStack).toEqual([edit]);
      // The undone action came before the edit, so it can't be redone
      expect(result.current.redoStack).toEqual([]);
    });

    it("doesn't merge an edit into the one being undone (#910)", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));
      const empty = {
        sliceSteps: [],
        sliceStepsB: null,
        stepPattern: [],
        stepPatternB: null,
      };
      const mid = { ...empty, stepPattern: [[1]] };
      const nudge = createSequenceEditAction(
        "A0",
        "N",
        empty,
        mid,
        "A",
        "slice",
      );
      const next = createSequenceEditAction(
        "A0",
        "N",
        empty,
        mid,
        "A",
        "slice",
      );

      act(() => {
        result.current.addAction(nudge);
        result.current.setUndoing(true);
        result.current.addAction(next);
        result.current.handleUndoSuccess(nudge, owner);
      });

      expect(result.current.undoStack).toEqual([next]);
    });

    it("should clear error on successful undo", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      // Add action first
      act(() => {
        result.current.addAction(mockAction);
      });

      // Then set error
      act(() => {
        result.current.setError("Test error");
      });

      expect(result.current.error).toBe("Test error");

      // Handle undo success should clear error
      act(() => {
        result.current.handleUndoSuccess(mockAction, owner);
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe("handleRedoSuccess", () => {
    it("should move action from redo to undo stack", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      // Set up redo stack
      act(() => {
        result.current.addAction(mockAction);
        result.current.handleUndoSuccess(mockAction, owner);
      });

      expect(result.current.undoStack).toHaveLength(0);
      expect(result.current.redoStack).toHaveLength(1);

      // Handle redo success
      act(() => {
        result.current.handleRedoSuccess(mockAction, owner);
      });

      expect(result.current.undoStack).toHaveLength(1);
      expect(result.current.redoStack).toHaveLength(0);
      expect(result.current.undoStack[0]).toEqual(mockAction);
      expect(result.current.canUndo).toBe(true);
      expect(result.current.canRedo).toBe(false);
    });

    it("should clear error on successful redo", () => {
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      // Set up redo stack and error
      act(() => {
        result.current.addAction(mockAction);
        result.current.handleUndoSuccess(mockAction, owner);
        result.current.setError("Test error");
      });

      expect(result.current.error).toBe("Test error");

      // Handle redo success should clear error
      act(() => {
        result.current.handleRedoSuccess(mockAction, owner);
      });

      expect(result.current.error).toBeNull();
    });
  });

  describe("emitRefreshEvent", () => {
    it("should dispatch custom event with kit name", () => {
      const dispatchEventSpy = vi.spyOn(document, "dispatchEvent");
      const { result } = renderHook(() => useUndoRedoState({ kitName: "A0" }));

      act(() => {
        result.current.emitRefreshEvent("A0");
      });

      expect(dispatchEventSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          detail: { kitName: "A0", refreshAll: true },
          type: "romper:refresh-samples",
        }),
      );

      dispatchEventSpy.mockRestore();
    });
  });

  describe("kit name changes", () => {
    it("should clear stacks when kit name changes", () => {
      const { rerender, result } = renderHook(
        ({ kitName }) => useUndoRedoState({ kitName }),
        { initialProps: { kitName: "A0" } },
      );

      // Add some state
      act(() => {
        result.current.addAction(mockAction);
        result.current.handleUndoSuccess(mockAction, owner);
        result.current.setError("Test error");
      });

      expect(result.current.undoStack).toHaveLength(0);
      expect(result.current.redoStack).toHaveLength(1);
      expect(result.current.error).toBe("Test error");

      // Change kit name
      rerender({ kitName: "B0" });

      expect(result.current.undoStack).toHaveLength(0);
      expect(result.current.redoStack).toHaveLength(0);
      expect(result.current.error).toBeNull();
      expect(result.current.canUndo).toBe(false);
      expect(result.current.canRedo).toBe(false);
    });
  });
});

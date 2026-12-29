import type {
  AnyUndoAction,
  SequenceEditAction,
} from "@romper/shared/undoTypes";

import { fireEvent, renderHook } from "@testing-library/react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import { addSampleAction } from "../../../../../../tests/factories/undoAction.factory";
import { useGlobalKeyboardShortcuts } from "../useGlobalKeyboardShortcuts";
import { useUndoRedo } from "../useUndoRedo";

type UndoRedo = ReturnType<typeof useUndoRedo>;

// Mock the useUndoRedo hook
vi.mock("../useUndoRedo");

describe("useGlobalKeyboardShortcuts - Basic Tests", () => {
  // Create fresh mocks for each test
  let mockUndo: Mock<UndoRedo["undo"]>;
  let mockRedo: Mock<UndoRedo["redo"]>;
  let mockAddAction: Mock<UndoRedo["addAction"]>;
  let mockOnBackNavigation: Mock<() => void>;

  /** useUndoRedo's value: something to undo and redo, nothing running */
  const undoRedoState = (overrides: Partial<UndoRedo> = {}): UndoRedo => ({
    addAction: mockAddAction,
    canRedo: true,
    canUndo: true,
    clearError: vi.fn(),
    error: null,
    isRedoing: false,
    isUndoing: false,
    nextRedo: addSampleAction(),
    nextUndo: addSampleAction(),
    redo: mockRedo,
    redoCount: 0,
    redoDescription: "Redo last action",
    undo: mockUndo,
    undoCount: 1,
    undoDescription: "Undo last action",
    ...overrides,
  });

  const renderGlobalKeyboardShortcuts = () =>
    renderHook(() =>
      useGlobalKeyboardShortcuts({
        currentKitName: "A0",
        isEditMode: true,
      }),
    );

  const renderOutsideEditMode = () =>
    renderHook(() =>
      useGlobalKeyboardShortcuts({
        currentKitName: "A0",
        isEditMode: false,
      }),
    );

  beforeEach(() => {
    // Create fresh mocks for each test
    mockUndo = vi.fn();
    mockRedo = vi.fn();
    mockAddAction = vi.fn();
    mockOnBackNavigation = vi.fn();

    vi.mocked(useUndoRedo).mockReturnValue(undoRedoState());
  });

  describe("basic functionality", () => {
    it("should expose hook state correctly", () => {
      const { result } = renderGlobalKeyboardShortcuts();

      expect(result.current.canUndo).toBe(true);
      expect(result.current.canRedo).toBe(true);
      expect(result.current.undoDescription).toBe("Undo last action");
      expect(result.current.redoDescription).toBe("Redo last action");
      expect(result.current.addUndoAction).toBe(mockAddAction);
    });

    it("should handle empty kit name", () => {
      const { result } = renderHook(() =>
        useGlobalKeyboardShortcuts({
          currentKitName: "",
          isEditMode: true,
        }),
      );

      expect(result.current.addUndoAction).toBe(mockAddAction);
    });
  });

  describe("[UC-26] undo and redo keys", () => {
    const undoKey = { key: "z", metaKey: true };
    const redoKey = { key: "z", metaKey: true, shiftKey: true };

    it.each([
      ["Cmd+Z", undoKey, 1, 0],
      ["Ctrl+Z", { ctrlKey: true, key: "z" }, 1, 0],
      ["Cmd+Shift+Z", redoKey, 0, 1],
      ["Cmd+Y", { key: "y", metaKey: true }, 0, 1],
      ["Ctrl+Y", { ctrlKey: true, key: "y" }, 0, 1],
      ["Z alone", { key: "z" }, 0, 0],
    ])("%s", (_keys, event, undos, redos) => {
      renderGlobalKeyboardShortcuts();

      fireEvent.keyDown(document, event);

      expect(mockUndo).toHaveBeenCalledTimes(undos);
      expect(mockRedo).toHaveBeenCalledTimes(redos);
    });

    it.each([
      ["undo with nothing to undo", { canUndo: false }, undoKey],
      ["undo during an undo", { isUndoing: true }, undoKey],
      ["redo with nothing to redo", { canRedo: false }, redoKey],
      ["redo during a redo", { isRedoing: true }, redoKey],
    ])("doesn't %s", (_case, state, event) => {
      vi.mocked(useUndoRedo).mockReturnValue(undoRedoState(state));
      renderGlobalKeyboardShortcuts();

      fireEvent.keyDown(document, event);

      expect(mockUndo).not.toHaveBeenCalled();
      expect(mockRedo).not.toHaveBeenCalled();
    });
  });

  describe("escape key navigation", () => {
    it("should handle escape key for back navigation", () => {
      renderHook(() =>
        useGlobalKeyboardShortcuts({
          currentKitName: "A0",
          isEditMode: false,
          onBackNavigation: mockOnBackNavigation,
        }),
      );

      fireEvent.keyDown(document, {
        key: "Escape",
      });

      expect(mockOnBackNavigation).toHaveBeenCalledTimes(1);
    });

    it("should not handle escape when no onBackNavigation provided", () => {
      renderOutsideEditMode();

      fireEvent.keyDown(document, {
        key: "Escape",
      });

      expect(mockOnBackNavigation).not.toHaveBeenCalled();
    });

    it("should not handle escape when no currentKitName", () => {
      renderHook(() =>
        useGlobalKeyboardShortcuts({
          isEditMode: false,
          onBackNavigation: mockOnBackNavigation,
        }),
      );

      fireEvent.keyDown(document, {
        key: "Escape",
      });

      expect(mockOnBackNavigation).not.toHaveBeenCalled();
    });
  });

  describe("edit mode restrictions", () => {
    it("should not handle undo/redo when not in edit mode", () => {
      renderOutsideEditMode();

      fireEvent.keyDown(document, {
        key: "z",
        metaKey: true,
        shiftKey: false,
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });

    it("should not handle undo/redo when no currentKitName", () => {
      renderHook(() =>
        useGlobalKeyboardShortcuts({
          isEditMode: true,
        }),
      );

      fireEvent.keyDown(document, {
        key: "z",
        metaKey: true,
        shiftKey: false,
      });

      expect(mockUndo).not.toHaveBeenCalled();
    });
  });

  describe("key ownership", () => {
    const sequenceEdit: SequenceEditAction = {
      data: {
        after: {
          sliceSteps: [],
          sliceStepsB: null,
          stepPattern: [],
          stepPatternB: null,
        },
        before: {
          sliceSteps: [],
          sliceStepsB: null,
          stepPattern: [],
          stepPatternB: null,
        },
        kitName: "A0",
        sequence: "A",
      },
      description: "Turn step 1 on voice 1 on",
      id: "seq-1",
      timestamp: new Date(),
      type: "SEQUENCE_EDIT",
    };

    function mockNextUndo(nextUndo: AnyUndoAction) {
      vi.mocked(useUndoRedo).mockReturnValue(undoRedoState({ nextUndo }));
    }

    it("undoes a sequencer edit in a locked kit", () => {
      mockNextUndo(sequenceEdit);
      renderOutsideEditMode();

      fireEvent.keyDown(document, { key: "z", metaKey: true });

      expect(mockUndo).toHaveBeenCalledTimes(1);
    });

    it("does not undo a sample edit in a locked kit", () => {
      mockNextUndo(addSampleAction());
      renderOutsideEditMode();

      fireEvent.keyDown(document, { key: "z", metaKey: true });

      expect(mockUndo).not.toHaveBeenCalled();
    });

    it("[UC-05] undoes and redoes Remove missing samples in a read-only kit, or with no kit open (#822, D5)", () => {
      const removal: AnyUndoAction = {
        data: { kitName: "B0", samples: 2, voicesBefore: [] },
        description: "Remove 2 missing samples from B0",
        id: "remove-1",
        timestamp: new Date(),
        type: "REMOVE_MISSING_SAMPLES",
      };
      vi.mocked(useUndoRedo).mockReturnValue(
        undoRedoState({ nextRedo: removal, nextUndo: removal }),
      );
      const readOnly = renderOutsideEditMode();
      const noKit = renderHook(() =>
        useGlobalKeyboardShortcuts({ isEditMode: false }),
      );

      expect(readOnly.result.current.undoIfAllowed()).toBe(true);
      expect(noKit.result.current.undoIfAllowed()).toBe(true);
      expect(noKit.result.current.redoIfAllowed()).toBe(true);

      expect(mockUndo).toHaveBeenCalledTimes(2);
      expect(mockRedo).toHaveBeenCalledTimes(1);
    });

    it("[UC-05] undoes a found file put back in a read-only kit, or with no kit open (#823)", () => {
      const restore: AnyUndoAction = {
        data: {
          kitName: "B0",
          restored: {
            fileName: "kick.wav",
            foundPath: "/Samples/kick.wav",
            kind: "copy",
            path: "/store/B0/kick.wav",
            sampleId: 1,
          },
        },
        description: "Copy back kick.wav",
        id: "restore-1",
        timestamp: new Date(),
        type: "RESTORE_MISSING_FILE",
      };
      vi.mocked(useUndoRedo).mockReturnValue(
        undoRedoState({ nextRedo: restore, nextUndo: restore }),
      );
      const readOnly = renderOutsideEditMode();
      const noKit = renderHook(() =>
        useGlobalKeyboardShortcuts({ isEditMode: false }),
      );

      expect(readOnly.result.current.undoIfAllowed()).toBe(true);
      expect(noKit.result.current.redoIfAllowed()).toBe(true);
    });

    it("leaves Cmd+Z in a text field to the field", () => {
      renderGlobalKeyboardShortcuts();
      const input = document.createElement("input");
      document.body.appendChild(input);

      fireEvent.keyDown(input, { key: "z", metaKey: true });

      expect(mockUndo).not.toHaveBeenCalled();
      input.remove();
    });

    // #500: Escape in a dialog closes the dialog, not the kit behind it,
    // and Cmd+Z there doesn't undo a kit edit
    it("[UC-07] leaves Escape and Cmd+Z to an open modal dialog", () => {
      renderHook(() =>
        useGlobalKeyboardShortcuts({
          currentKitName: "A0",
          isEditMode: true,
          onBackNavigation: mockOnBackNavigation as () => void,
        }),
      );
      const modal = document.createElement("div");
      modal.setAttribute("role", "dialog");
      modal.setAttribute("aria-modal", "true");
      document.body.appendChild(modal);

      fireEvent.keyDown(document.body, { key: "Escape" });
      fireEvent.keyDown(document.body, { key: "z", metaKey: true });

      expect(mockOnBackNavigation).not.toHaveBeenCalled();
      expect(mockUndo).not.toHaveBeenCalled();
      modal.remove();
    });

    it("does not go back on an Escape a component already handled", () => {
      renderHook(() =>
        useGlobalKeyboardShortcuts({
          currentKitName: "A0",
          isEditMode: true,
          onBackNavigation: mockOnBackNavigation as () => void,
        }),
      );
      const button = document.createElement("button");
      button.addEventListener("keydown", (e) => e.preventDefault());
      document.body.appendChild(button);

      fireEvent.keyDown(button, { key: "Escape" });

      expect(mockOnBackNavigation).not.toHaveBeenCalled();
      button.remove();
    });
  });

  describe("Edit menu undo and redo", () => {
    it("undoes and redoes under the same rules as the keys", () => {
      const { result } = renderGlobalKeyboardShortcuts();

      expect(result.current.undoIfAllowed()).toBe(true);
      expect(result.current.redoIfAllowed()).toBe(true);

      expect(mockUndo).toHaveBeenCalledTimes(1);
      expect(mockRedo).toHaveBeenCalledTimes(1);
    });

    it("does nothing in a locked kit, or with no kit open", () => {
      const locked = renderOutsideEditMode();
      const noKit = renderHook(() =>
        useGlobalKeyboardShortcuts({ isEditMode: true }),
      );

      expect(locked.result.current.undoIfAllowed()).toBe(false);
      expect(locked.result.current.redoIfAllowed()).toBe(false);
      expect(noKit.result.current.undoIfAllowed()).toBe(false);

      expect(mockUndo).not.toHaveBeenCalled();
      expect(mockRedo).not.toHaveBeenCalled();
    });

    describe("[UC-26] [Q-06] with a modal dialog open (#890)", () => {
      let modal: HTMLElement;

      beforeEach(() => {
        modal = document.createElement("div");
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        document.body.appendChild(modal);
      });

      afterEach(() => {
        modal.remove();
      });

      it("undoes and redoes nothing from the menu", () => {
        const { result } = renderGlobalKeyboardShortcuts();

        expect(result.current.undoIfAllowed()).toBe(false);
        expect(result.current.redoIfAllowed()).toBe(false);

        expect(mockUndo).not.toHaveBeenCalled();
        expect(mockRedo).not.toHaveBeenCalled();
      });

      it("also leaves an entry that names its own kit alone", () => {
        const removal: AnyUndoAction = {
          data: { kitName: "B0", samples: 2, voicesBefore: [] },
          description: "Remove 2 missing samples from B0",
          id: "remove-1",
          timestamp: new Date(),
          type: "REMOVE_MISSING_SAMPLES",
        };
        vi.mocked(useUndoRedo).mockReturnValue(
          undoRedoState({ nextRedo: removal, nextUndo: removal }),
        );
        const { result } = renderHook(() =>
          useGlobalKeyboardShortcuts({ isEditMode: false }),
        );

        expect(result.current.undoIfAllowed()).toBe(false);
        expect(result.current.redoIfAllowed()).toBe(false);
        modal.remove();
        expect(result.current.undoIfAllowed()).toBe(true);

        expect(mockRedo).not.toHaveBeenCalled();
        expect(mockUndo).toHaveBeenCalledTimes(1);
      });

      it("undoes again once the dialog closes", () => {
        const { result } = renderGlobalKeyboardShortcuts();
        expect(result.current.undoIfAllowed()).toBe(false);

        modal.remove();

        expect(result.current.undoIfAllowed()).toBe(true);
        expect(mockUndo).toHaveBeenCalledTimes(1);
      });
    });

    it("marks a handled Cmd+Z so the menu's accelerator doesn't undo again", () => {
      renderGlobalKeyboardShortcuts();
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "z",
        metaKey: true,
      });

      document.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(mockUndo).toHaveBeenCalledTimes(1);
    });

    it("leaves an unhandled Cmd+Z unmarked, for the menu to handle", () => {
      renderOutsideEditMode();
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "z",
        metaKey: true,
      });

      document.dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
    });

    it("treats Shift+Cmd+Z reported as an uppercase Z as redo", () => {
      renderGlobalKeyboardShortcuts();

      fireEvent.keyDown(document, { key: "Z", metaKey: true, shiftKey: true });

      expect(mockRedo).toHaveBeenCalledTimes(1);
      expect(mockUndo).not.toHaveBeenCalled();
    });
  });

  describe("[UC-06] [UC-26] undo per store and kit (#568)", () => {
    it("keys undo by the local store as well as the kit", () => {
      renderHook(() =>
        useGlobalKeyboardShortcuts({
          currentKitName: "A0",
          isEditMode: true,
          localStorePath: "/stores/two",
        }),
      );

      expect(useUndoRedo).toHaveBeenCalledWith("A0", undefined, "/stores/two");
    });
  });

  describe("cleanup", () => {
    it("should remove event listeners on unmount", () => {
      const removeEventListenerSpy = vi.spyOn(document, "removeEventListener");

      const { unmount } = renderGlobalKeyboardShortcuts();

      unmount();

      expect(removeEventListenerSpy).toHaveBeenCalledWith(
        "keydown",
        expect.any(Function),
      );

      removeEventListenerSpy.mockRestore();
    });
  });
});

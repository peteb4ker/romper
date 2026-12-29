import type { AnyUndoAction } from "@romper/shared/undoTypes";

import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  addSampleAction,
  deleteSampleAction,
  moveSampleAction,
  moveSampleBetweenKitsAction,
  reindexSamplesAction,
} from "../../../../../../tests/factories/undoAction.factory";
import { useRedoActionHandlers } from "../useRedoActionHandlers";

// Use centralized mock from vitest.setup.ts

// An action from outside AnyUndoAction, to reach the handler's defensive
// default branch: the type mismatch is what the test is about.
function unknownAction(): AnyUndoAction {
  return {
    ...addSampleAction(),
    type: "UNKNOWN_ACTION",
  } as unknown as AnyUndoAction;
}

describe("useRedoActionHandlers", () => {
  const testKitName = "A0";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("executeRedoAction", () => {
    it("[UC-05] redoes REMOVE_MISSING_SAMPLES by removing the action's kit's missing samples again, keeping what this removal returned for the next undo (#822)", async () => {
      const voicesBefore = [{ samples: [], voice: 2 }];
      vi.mocked(globalThis.electronAPI.removeMissingSamples).mockResolvedValue({
        data: { samples: 3, voicesBefore },
        success: true,
      });
      const { result } = renderHook(() => useRedoActionHandlers());
      const action: AnyUndoAction = {
        data: { kitName: "B0", samples: 1, voicesBefore: [] },
        description: "Remove 1 missing sample from B0",
        id: "remove-id",
        timestamp: new Date(),
        type: "REMOVE_MISSING_SAMPLES",
      };

      const redone = await result.current.executeRedoAction(action);

      expect(redone).toMatchObject({ success: true });
      expect(globalThis.electronAPI.removeMissingSamples).toHaveBeenCalledWith(
        "B0",
      );
      expect(action.data).toEqual({ kitName: "B0", samples: 3, voicesBefore });
    });

    it("[UC-05] redoes RESTORE_MISSING_FILE by putting the same found file back, keeping what this restore did for the next undo (#823)", async () => {
      const again = {
        fileName: "loop.wav",
        from: "/old/loop.wav",
        kind: "repoint" as const,
        sampleId: 9,
        to: "/Samples/loop.wav",
      };
      vi.mocked(globalThis.electronAPI.restoreMissingFile).mockResolvedValue({
        data: { changed: false, restored: again },
        success: true,
      });
      const { result } = renderHook(() => useRedoActionHandlers());
      const action: AnyUndoAction = {
        data: { kitName: "A0", restored: { ...again, from: "/older" } },
        description: "Use this file for loop.wav",
        id: "restore-id",
        timestamp: new Date(),
        type: "RESTORE_MISSING_FILE",
      };

      const redone = await result.current.executeRedoAction(action);

      expect(redone).toMatchObject({ success: true });
      expect(globalThis.electronAPI.restoreMissingFile).toHaveBeenCalledWith(
        "A0",
        { foundPath: "/Samples/loop.wav", kind: "restore", sampleId: 9 },
      );
      expect(action.data).toEqual({ kitName: "A0", restored: again });
    });

    it("[UC-05] redoes RESTORE_MISSING_FILES, keeping the files that went back for the next undo", async () => {
      const entry = (kitName: string, sampleId: number) => ({
        kitName,
        restored: {
          fileName: "loop.wav",
          from: "/old/loop.wav",
          kind: "repoint" as const,
          sampleId,
          to: "/Samples/loop.wav",
        },
      });
      const action: AnyUndoAction = {
        data: { kitName: "A0", restores: [entry("A0", 1), entry("B0", 2)] },
        description: "Fix 2 missing samples",
        id: "fix-id",
        timestamp: new Date(),
        type: "RESTORE_MISSING_FILES",
      };
      vi.mocked(globalThis.electronAPI.restoreMissingFile)
        .mockResolvedValueOnce({ error: "Gone", success: false })
        .mockResolvedValue({
          data: { changed: false, restored: entry("B0", 2).restored },
          success: true,
        });
      const { result } = renderHook(() => useRedoActionHandlers());

      expect(await result.current.executeRedoAction(action)).toEqual({
        success: true,
      });
      expect(action.data).toEqual({
        kitName: "A0",
        restores: [entry("B0", 2)],
      });

      vi.mocked(globalThis.electronAPI.restoreMissingFile).mockResolvedValue({
        error: "Gone",
        success: false,
      });
      expect(await result.current.executeRedoAction(action)).toEqual({
        error: "Gone",
        success: false,
      });
    });

    it("should handle ADD_SAMPLE redo action", async () => {
      const { result } = renderHook(() => useRedoActionHandlers());

      const addAction = addSampleAction({
        addedSample: {
          filename: "sample.wav",
          source_path: "/path/to/sample.wav",
        },
        slot: 0,
        voice: 1,
      });

      vi.mocked(globalThis.electronAPI.addSampleToSlot).mockResolvedValue({
        success: true,
      });

      const redoResult = await result.current.executeRedoAction(addAction);

      expect(globalThis.electronAPI.addSampleToSlot).toHaveBeenCalledWith(
        testKitName,
        1,
        0,
        "/path/to/sample.wav",
      );
      expect(redoResult).toEqual({ success: true });
    });

    it("should handle DELETE_SAMPLE redo action", async () => {
      const { result } = renderHook(() => useRedoActionHandlers());

      const deleteAction = deleteSampleAction({ slot: 0, voice: 1 });

      vi.mocked(globalThis.electronAPI.deleteSampleFromSlot).mockResolvedValue({
        success: true,
      });

      const redoResult = await result.current.executeRedoAction(deleteAction);

      expect(globalThis.electronAPI.deleteSampleFromSlot).toHaveBeenCalledWith(
        testKitName,
        1,
        0,
      );
      expect(redoResult).toEqual({ success: true });
    });

    it("should handle REINDEX_SAMPLES redo action", async () => {
      const { result } = renderHook(() => useRedoActionHandlers());

      const reindexAction = reindexSamplesAction({ deletedSlot: 2, voice: 1 });

      vi.mocked(globalThis.electronAPI.deleteSampleFromSlot).mockResolvedValue({
        success: true,
      });

      const redoResult = await result.current.executeRedoAction(reindexAction);

      expect(globalThis.electronAPI.deleteSampleFromSlot).toHaveBeenCalledWith(
        testKitName,
        1,
        2,
      );
      expect(redoResult).toEqual({ success: true });
    });

    it("[UC-38] makes a trim or tuning again", async () => {
      const change = (tuneCents: number) => ({
        edit: {
          trimEndFrames: null,
          trimStartFrames: null,
          tuneCents,
          tuneKey: null,
        },
        slotNumber: 0,
        voiceNumber: 1,
      });
      const action = {
        data: { after: [change(200)], before: [change(0)], kitName: "A0" },
        description: "Tune kick",
        id: "edit",
        timestamp: new Date(),
        type: "EDIT_SAMPLES" as const,
      };
      const { result } = renderHook(() => useRedoActionHandlers());

      await result.current.executeRedoAction(action);

      expect(globalThis.electronAPI.updateSampleEdits).toHaveBeenCalledWith(
        "A0",
        [change(200)],
      );
    });

    it("should handle MOVE_SAMPLE redo action", async () => {
      const { result } = renderHook(() => useRedoActionHandlers());

      const moveAction = moveSampleAction({
        fromSlot: 0,
        fromVoice: 1,
        mode: "insert",
        toSlot: 1,
        toVoice: 2,
      });

      vi.mocked(globalThis.electronAPI.moveSampleInKit).mockResolvedValue({
        success: true,
      });

      const redoResult = await result.current.executeRedoAction(moveAction);

      expect(globalThis.electronAPI.moveSampleInKit).toHaveBeenCalledWith(
        testKitName,
        1,
        0,
        2,
        1,
      );
      expect(redoResult).toEqual({ success: true });
    });

    it("should handle MOVE_SAMPLE_BETWEEN_KITS redo action", async () => {
      const { result } = renderHook(() => useRedoActionHandlers());

      const moveAction = moveSampleBetweenKitsAction({
        fromKit: "From Kit",
        fromSlot: 0,
        fromVoice: 1,
        mode: "insert",
        toKit: "To Kit",
        toSlot: 1,
        toVoice: 2,
      });

      vi.mocked(globalThis.electronAPI.moveSampleBetweenKits).mockResolvedValue(
        {
          success: true,
        },
      );

      const redoResult = await result.current.executeRedoAction(moveAction);

      expect(globalThis.electronAPI.moveSampleBetweenKits).toHaveBeenCalledWith(
        "From Kit",
        1,
        0,
        "To Kit",
        2,
        1,
        "insert",
      );
      expect(redoResult).toEqual({ success: true });
    });

    it("should handle unknown action type", async () => {
      const { result } = renderHook(() => useRedoActionHandlers());

      await expect(
        result.current.executeRedoAction(unknownAction()),
      ).rejects.toThrow("Unknown action type: UNKNOWN_ACTION");
    });

    it("should handle missing electronAPI gracefully", async () => {
      vi.stubGlobal("electronAPI", undefined);

      const { result } = renderHook(() => useRedoActionHandlers());

      const addAction = addSampleAction({
        addedSample: {
          filename: "sample.wav",
          source_path: "/path/to/sample.wav",
        },
        slot: 0,
        voice: 1,
      });

      const redoResult = await result.current.executeRedoAction(addAction);

      expect(redoResult).toBeUndefined();
    });

    it("should handle missing specific API method", async () => {
      vi.stubGlobal("electronAPI", {
        ...globalThis.electronAPI,
        addSampleToSlot: undefined,
      }); // Missing addSampleToSlot

      const { result } = renderHook(() => useRedoActionHandlers());

      const addAction = addSampleAction({
        addedSample: {
          filename: "sample.wav",
          source_path: "/path/to/sample.wav",
        },
        slot: 0,
        voice: 1,
      });

      const redoResult = await result.current.executeRedoAction(addAction);

      expect(redoResult).toBeUndefined();
    });

    it("should handle API call failures", async () => {
      const { result } = renderHook(() => useRedoActionHandlers());

      const deleteAction = deleteSampleAction({ slot: 0, voice: 1 });

      vi.mocked(globalThis.electronAPI.deleteSampleFromSlot).mockResolvedValue({
        error: "Delete failed",
        success: false,
      });

      const redoResult = await result.current.executeRedoAction(deleteAction);

      expect(redoResult).toEqual({
        error: "Delete failed",
        success: false,
      });
    });

    it("should handle API call exceptions", async () => {
      const { result } = renderHook(() => useRedoActionHandlers());

      const moveAction = moveSampleAction({
        fromSlot: 0,
        fromVoice: 1,
        mode: "insert",
        toSlot: 1,
        toVoice: 2,
      });

      vi.mocked(globalThis.electronAPI.moveSampleInKit).mockRejectedValue(
        new Error("Network error"),
      );

      await expect(
        result.current.executeRedoAction(moveAction),
      ).rejects.toThrow("Network error");
    });
  });
});

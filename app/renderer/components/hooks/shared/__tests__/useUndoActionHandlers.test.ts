import type {
  AddSampleAction,
  AnyUndoAction,
  DeleteSampleAction,
  MoveSampleAction,
  MoveSampleBetweenKitsAction,
  ReindexSamplesAction,
  RemoveMissingSamplesAction,
  RestoreMissingFilesAction,
  VoiceSnapshot,
} from "@romper/shared/undoTypes";

import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createSequenceEditAction } from "../sequenceUndo";
import { useUndoActionHandlers } from "../useUndoActionHandlers";

// Use centralized mocks from vitest.setup.ts

// An action from outside AnyUndoAction, to reach the handler's defensive
// default branch: the type mismatch is what the test is about.
function unknownAction(): AnyUndoAction {
  return {
    data: {},
    description: "Unknown action",
    id: "test-id",
    timestamp: new Date(),
    type: "UNKNOWN_ACTION",
  } as unknown as AnyUndoAction;
}

describe("useUndoActionHandlers", () => {
  /** Voice 1 as it was before an edit: full rows, gain included */
  const voiceOne: VoiceSnapshot = {
    samples: [
      {
        filename: "kick.wav",
        gain_db: -6,
        slot_number: 0,
        source_mtime_ms: null,
        source_path: "/kick.wav",
        source_size: null,
        source_status: "readable",
        trim_end_frames: null,
        trim_start_frames: null,
        tune_cents: 0,
        tune_key: null,
        wav_bit_depth: 24,
        wav_bitrate: 2304000,
        wav_channels: 2,
        wav_format_tag: 1,
        wav_frames: null,
        wav_sample_rate: 48000,
      },
    ],
    voice: 1,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Use centralized mocks - they should be accessible via window.electronAPI
    if (window.electronAPI) {
      if (window.electronAPI.getAllSamplesForKit) {
        vi.mocked(window.electronAPI.getAllSamplesForKit).mockResolvedValue({
          data: [],
          success: true,
        });
      }
      if (window.electronAPI.addSampleToSlot) {
        vi.mocked(window.electronAPI.addSampleToSlot).mockResolvedValue({
          success: true,
        });
      }
      if (window.electronAPI.deleteSampleFromSlot) {
        vi.mocked(window.electronAPI.deleteSampleFromSlot).mockResolvedValue({
          success: true,
        });
      }
      vi.mocked(window.electronAPI.restoreKitVoices).mockResolvedValue({
        success: true,
      });
      if (window.electronAPI.moveSampleBetweenKits) {
        vi.mocked(window.electronAPI.moveSampleBetweenKits).mockResolvedValue({
          success: true,
        });
      }
    }
  });

  describe("hook initialization", () => {
    it("should initialize without error", () => {
      const { result } = renderHook(() => useUndoActionHandlers());
      expect(result.current).toBeDefined();
    });

    it("should provide executeUndoAction function", () => {
      const { result } = renderHook(() => useUndoActionHandlers());
      expect(result.current).toHaveProperty("executeUndoAction");
      expect(typeof result.current.executeUndoAction).toBe("function");
    });
  });

  describe("executeUndoAction", () => {
    describe("ADD_SAMPLE undo", () => {
      it("should delete sample when undoing ADD_SAMPLE", async () => {
        const { result } = renderHook(() => useUndoActionHandlers());

        const action: AddSampleAction = {
          data: {
            addedSample: {
              filename: "test.wav",
              source_path: "/path/to/test.wav",
            },
            kitName: "A0",
            slot: 0,
            voice: 1,
          },
          description: "Add sample",
          id: "test-id",
          timestamp: new Date(),
          type: "ADD_SAMPLE",
        };

        const consoleSpy = vi
          .spyOn(console, "log")
          .mockImplementation(() => {});

        await result.current.executeUndoAction(action);

        expect(window.electronAPI?.deleteSampleFromSlot).toHaveBeenCalledWith(
          "A0",
          1,
          0,
        );

        consoleSpy.mockRestore();
      });
    });

    describe("DELETE_SAMPLE undo", () => {
      it("should restore sample when undoing DELETE_SAMPLE", async () => {
        const { result } = renderHook(() => useUndoActionHandlers());

        const action: DeleteSampleAction = {
          data: {
            deletedSample: {
              filename: "test.wav",
              source_path: "/path/to/test.wav",
            },
            kitName: "A0",
            slot: 0,
            voice: 1,
          },
          description: "Delete sample",
          id: "test-id",
          timestamp: new Date(),
          type: "DELETE_SAMPLE",
        };

        const consoleSpy = vi
          .spyOn(console, "log")
          .mockImplementation(() => {});

        await result.current.executeUndoAction(action);

        expect(window.electronAPI?.addSampleToSlot).toHaveBeenCalledWith(
          "A0",
          1,
          0,
          "/path/to/test.wav",
        );

        consoleSpy.mockRestore();
      });
    });

    describe("[Q-02] MOVE_SAMPLE undo", () => {
      const action: MoveSampleAction = {
        data: {
          affectedSamples: [],
          fromSlot: 0,
          fromVoice: 1,
          kitName: "A0",
          movedSample: { filename: "kick.wav", source_path: "/kick.wav" },
          toSlot: 0,
          toVoice: 2,
          voicesBefore: [voiceOne, { samples: [], voice: 2 }],
        },
        description: "Move sample",
        id: "test-id",
        timestamp: new Date(),
        type: "MOVE_SAMPLE",
      };

      it("restores both voices in one call", async () => {
        const { result } = renderHook(() => useUndoActionHandlers());

        await result.current.executeUndoAction(action);

        expect(window.electronAPI?.restoreKitVoices).toHaveBeenCalledTimes(1);
        expect(window.electronAPI?.restoreKitVoices).toHaveBeenCalledWith(
          "A0",
          action.data.voicesBefore,
        );
        expect(window.electronAPI?.addSampleToSlot).not.toHaveBeenCalled();
      });

      it("passes a failed restore back", async () => {
        vi.mocked(window.electronAPI!.restoreKitVoices).mockResolvedValueOnce({
          error: "Database error",
          success: false,
        });
        const { result } = renderHook(() => useUndoActionHandlers());

        expect(await result.current.executeUndoAction(action)).toEqual({
          error: "Database error",
          success: false,
        });
      });
    });

    describe("MOVE_SAMPLE_BETWEEN_KITS undo", () => {
      it("should move sample back between kits", async () => {
        const { result } = renderHook(() => useUndoActionHandlers());

        const action: MoveSampleBetweenKitsAction = {
          data: {
            affectedSamples: [],
            fromKit: "SourceKit",
            fromSlot: 0,
            fromVoice: 1,
            mode: "insert",
            movedSample: {
              filename: "moved.wav",
              source_path: "/path/to/moved.wav",
            },
            toKit: "TargetKit",
            toSlot: 1,
            toVoice: 2,
          },
          description: "Move sample between kits",
          id: "test-id",
          timestamp: new Date(),
          type: "MOVE_SAMPLE_BETWEEN_KITS",
        };

        await result.current.executeUndoAction(action);

        expect(window.electronAPI?.moveSampleBetweenKits).toHaveBeenCalledWith(
          "TargetKit", // from
          2, // fromVoice
          1, // fromSlot
          "SourceKit", // to
          1, // toVoice
          0, // toSlot
          "insert",
        );
      });

      it("should handle errors during cross-kit move undo", async () => {
        const { result } = renderHook(() => useUndoActionHandlers());

        if (window.electronAPI?.moveSampleBetweenKits) {
          vi.mocked(window.electronAPI.moveSampleBetweenKits).mockRejectedValue(
            new Error("Cross-kit error"),
          );
        }

        const action: MoveSampleBetweenKitsAction = {
          data: {
            affectedSamples: [],
            fromKit: "SourceKit",
            fromSlot: 0,
            fromVoice: 1,
            mode: "insert",
            movedSample: {
              filename: "moved.wav",
              source_path: "/path/to/moved.wav",
            },
            toKit: "TargetKit",
            toSlot: 1,
            toVoice: 2,
          },
          description: "Move sample between kits",
          id: "test-id",
          timestamp: new Date(),
          type: "MOVE_SAMPLE_BETWEEN_KITS",
        };

        const result_data = await result.current.executeUndoAction(action);

        expect(result_data).toEqual({
          error: "Cross-kit error",
          success: false,
        });
      });
    });

    it("[UC-38] puts back every trim and tuning of an edit in one call", async () => {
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
      const { result } = renderHook(() => useUndoActionHandlers());

      await result.current.executeUndoAction(action);

      expect(globalThis.electronAPI.updateSampleEdits).toHaveBeenCalledWith(
        "A0",
        [change(0)],
      );
    });

    describe("[Q-02] REINDEX_SAMPLES undo", () => {
      it("restores the voice as it was before the delete, in one call", async () => {
        const { result } = renderHook(() => useUndoActionHandlers());
        const action: ReindexSamplesAction = {
          data: {
            affectedSamples: [],
            deletedSample: { filename: "kick.wav", source_path: "/kick.wav" },
            deletedSlot: 0,
            kitName: "A0",
            voice: 1,
            voicesBefore: [voiceOne],
          },
          description: "Delete sample",
          id: "test-id",
          timestamp: new Date(),
          type: "REINDEX_SAMPLES",
        };

        await result.current.executeUndoAction(action);

        expect(window.electronAPI?.restoreKitVoices).toHaveBeenCalledTimes(1);
        expect(window.electronAPI?.restoreKitVoices).toHaveBeenCalledWith(
          "A0",
          [voiceOne],
        );
        expect(window.electronAPI?.addSampleToSlot).not.toHaveBeenCalled();
      });
    });

    describe("[UC-05] RESTORE_MISSING_FILE undo (#823)", () => {
      const restored = {
        fileName: "loop.wav",
        from: "/old/loop.wav",
        kind: "repoint" as const,
        sampleId: 9,
        to: "/Samples/loop.wav",
      };
      const action: AnyUndoAction = {
        data: { kitName: "A0", restored },
        description: "Use this file for loop.wav",
        id: "restore-id",
        timestamp: new Date(),
        type: "RESTORE_MISSING_FILE",
      };

      it("undoes the restore on the action's own kit and reloads that kit", async () => {
        vi.mocked(window.electronAPI.restoreMissingFile).mockResolvedValue({
          data: { changed: false, restored: null },
          success: true,
        });
        const refreshed = vi.fn();
        const onRefresh = (e: Event) => refreshed((e as CustomEvent).detail);
        document.addEventListener("romper:refresh-samples", onRefresh);
        try {
          const { result } = renderHook(() => useUndoActionHandlers());

          const undone = await result.current.executeUndoAction(action);

          expect(undone).toEqual({
            data: { changed: false, restored: null },
            success: true,
          });
          expect(window.electronAPI.restoreMissingFile).toHaveBeenCalledWith(
            "A0",
            { kind: "undo", restored },
          );
          expect(refreshed).toHaveBeenCalledWith({
            kitName: "A0",
            refreshAll: true,
          });
        } finally {
          document.removeEventListener("romper:refresh-samples", onRefresh);
        }
      });

      it("passes main's failure on", async () => {
        vi.mocked(window.electronAPI.restoreMissingFile).mockResolvedValue({
          error: "Kit A0 isn't editable.",
          success: false,
        });
        const { result } = renderHook(() => useUndoActionHandlers());

        expect(await result.current.executeUndoAction(action)).toEqual({
          error: "Kit A0 isn't editable.",
          success: false,
        });
      });
    });

    describe("[UC-05] RESTORE_MISSING_FILES undo", () => {
      const copy = (kitName: string, sampleId: number) => ({
        kitName,
        restored: {
          fileName: `${sampleId}.wav`,
          foundPath: `/Samples/${sampleId}.wav`,
          kind: "copy" as const,
          path: `/store/${kitName}/${sampleId}.wav`,
          sampleId,
        },
      });
      const createAction = (): RestoreMissingFilesAction => ({
        data: { kitName: "A0", restores: [copy("A0", 1), copy("B0", 2)] },
        description: "Fix 2 missing samples",
        id: "fix-id",
        timestamp: new Date(),
        type: "RESTORE_MISSING_FILES",
      });
      const done = (changed: boolean) => ({
        data: { changed, restored: null },
        success: true,
      });

      it("undoes every file in its own kit, and says which copies stayed", async () => {
        vi.mocked(window.electronAPI.restoreMissingFile)
          .mockResolvedValueOnce(done(false))
          .mockResolvedValueOnce(done(true));
        const { result } = renderHook(() => useUndoActionHandlers());

        const undone = await result.current.executeUndoAction(createAction());

        expect(
          vi
            .mocked(window.electronAPI.restoreMissingFile)
            .mock.calls.map(([kit]) => kit),
        ).toEqual(["A0", "B0"]);
        expect(undone).toEqual({
          notice:
            "2.wav has changed since Romper copied it, so it wasn't removed.",
          success: true,
        });
      });

      it("keeps only the files it couldn't undo, for another try", async () => {
        vi.mocked(window.electronAPI.restoreMissingFile)
          .mockResolvedValueOnce(done(false))
          .mockResolvedValueOnce({ error: "No", success: false });
        const { result } = renderHook(() => useUndoActionHandlers());
        const action = createAction();

        const undone = await result.current.executeUndoAction(action);

        expect(undone).toEqual({ error: "No", success: false });
        expect(action.data.restores).toEqual([copy("B0", 2)]);
      });
    });

    describe("[UC-05] REMOVE_MISSING_SAMPLES undo (#822)", () => {
      const action: RemoveMissingSamplesAction = {
        data: { kitName: "B0", samples: 1, voicesBefore: [voiceOne] },
        description: "Remove 1 missing sample from B0",
        id: "test-id",
        timestamp: new Date(),
        type: "REMOVE_MISSING_SAMPLES",
      };

      it("puts the action's own kit back through its channel, not the open kit's restore, and reloads that kit", async () => {
        vi.mocked(window.electronAPI.removeMissingSamples).mockResolvedValue({
          data: { samples: 1, voicesBefore: [] },
          success: true,
        });
        const refreshed = vi.fn();
        const onRefresh = (e: Event) => refreshed((e as CustomEvent).detail);
        document.addEventListener("romper:refresh-samples", onRefresh);
        try {
          // Another kit is open (or none): the action names its own
          const { result } = renderHook(() => useUndoActionHandlers());

          const undone = await result.current.executeUndoAction(action);

          expect(undone).toMatchObject({ success: true });
          expect(window.electronAPI.removeMissingSamples).toHaveBeenCalledWith(
            "B0",
            [voiceOne],
          );
          expect(window.electronAPI.restoreKitVoices).not.toHaveBeenCalled();
          expect(refreshed).toHaveBeenCalledWith({
            kitName: "B0",
            refreshAll: true,
          });
        } finally {
          document.removeEventListener("romper:refresh-samples", onRefresh);
        }
      });

      it("passes a refusal back and reloads nothing", async () => {
        vi.mocked(window.electronAPI.removeMissingSamples).mockResolvedValue({
          error:
            "Voice 1 of kit B0 changed since its missing samples were removed",
          success: false,
        });
        const refreshed = vi.fn();
        document.addEventListener("romper:refresh-samples", refreshed);
        try {
          const { result } = renderHook(() => useUndoActionHandlers());

          const undone = await result.current.executeUndoAction(action);

          expect(undone).toMatchObject({ success: false });
          expect(refreshed).not.toHaveBeenCalled();
        } finally {
          document.removeEventListener("romper:refresh-samples", refreshed);
        }
      });
    });

    describe("unknown action type", () => {
      it("should throw error for unknown action type", async () => {
        const { result } = renderHook(() => useUndoActionHandlers());

        await expect(
          result.current.executeUndoAction(unknownAction()),
        ).rejects.toThrow("Unknown action type: UNKNOWN_ACTION");
      });
    });
  });

  describe("sequencer edits", () => {
    it("undo writes the before-state back", async () => {
      const before = {
        sliceSteps: [[null]],
        sliceStepsB: null,
        stepPattern: [[0]],
        stepPatternB: null,
      };
      const after = { ...before, stepPattern: [[127]] };
      const { result } = renderHook(() => useUndoActionHandlers());

      const outcome = await result.current.executeUndoAction(
        createSequenceEditAction(
          "A0",
          "Turn step 1 on voice 1 on",
          before,
          after,
          "A",
        ),
      );

      expect(outcome).toEqual({ success: true });
      expect(window.electronAPI.restoreKitSequence).toHaveBeenCalledWith("A0", {
        stepPattern: [[0]],
      });
    });
  });
});

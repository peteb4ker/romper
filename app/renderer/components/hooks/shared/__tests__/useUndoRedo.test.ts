import type { VoiceSnapshot } from "@romper/shared/undoTypes";

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  addSampleAction,
  deleteSampleAction,
  moveSampleAction,
} from "../../../../../../tests/factories/undoAction.factory";
import { useUndoRedo } from "../useUndoRedo";

// The electronAPI calls undo and redo make (default mock from vitest.setup.ts)
const undoMethods = [
  "addSampleToSlot",
  "deleteSampleFromSlot",
  "getAllSamplesForKit",
  "moveSampleInKit",
  "restoreKitVoices",
] as const;

beforeEach(() => {
  // Every call succeeds by default
  const api = vi.mocked(globalThis.electronAPI);
  api.addSampleToSlot.mockResolvedValue({ success: true });
  api.deleteSampleFromSlot.mockResolvedValue({ success: true });
  api.getAllSamplesForKit.mockResolvedValue({ data: [], success: true });
  api.moveSampleInKit.mockResolvedValue({ success: true });
  api.restoreKitVoices.mockResolvedValue({ success: true });
});

/** Adds the sample in voice 1, slot 1 of kit A0 */
const ADD = addSampleAction({
  addedSample: { filename: "test.wav", source_path: "/path/to/test.wav" },
  slot: 0,
  voice: 1,
});

/** Deletes the sample in voice 2, slot 4 of kit A0 */
const DELETE = deleteSampleAction({
  deletedSample: { filename: "gone.wav", source_path: "/path/to/gone.wav" },
  slot: 3,
  voice: 2,
});

describe("[UC-26] useUndoRedo", () => {
  it.each([
    {
      action: ADD,
      description: "Undo add sample to voice 1, slot 1",
      redone: ["addSampleToSlot", "A0", 1, 0, "/path/to/test.wav"],
      undone: ["deleteSampleFromSlot", "A0", 1, 0],
    },
    {
      action: DELETE,
      description: "Undo delete sample from voice 2, slot 4",
      redone: ["deleteSampleFromSlot", "A0", 2, 3],
      undone: ["addSampleToSlot", "A0", 2, 3, "/path/to/gone.wav"],
    },
  ] as const)(
    "undoes and redoes $action.type, reloading the samples each time",
    async ({ action, description, redone, undone }) => {
      const onRefresh = vi.fn();
      document.addEventListener("romper:refresh-samples", onRefresh);
      const { result } = renderHook(() => useUndoRedo("A0"));
      expect(result.current).toMatchObject({
        canRedo: false,
        canUndo: false,
        error: null,
        redoCount: 0,
        undoCount: 0,
      });

      act(() => result.current.addAction(action));
      expect(result.current).toMatchObject({
        canUndo: true,
        undoCount: 1,
        undoDescription: description,
      });

      await act(() => result.current.undo());
      const [undoMethod, ...undoArgs] = undone;
      expect(
        globalThis.electronAPI[undoMethod],
      ).toHaveBeenCalledExactlyOnceWith(...undoArgs);
      expect(result.current).toMatchObject({
        canRedo: true,
        canUndo: false,
        redoCount: 1,
        redoDescription: description,
      });
      expect(onRefresh).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          detail: { kitName: "A0", refreshAll: true },
        }),
      );

      await act(() => result.current.redo());
      const [redoMethod, ...redoArgs] = redone;
      expect(
        globalThis.electronAPI[redoMethod],
      ).toHaveBeenCalledExactlyOnceWith(...redoArgs);
      expect(result.current).toMatchObject({ canRedo: false, canUndo: true });
      expect(onRefresh).toHaveBeenCalledTimes(2);

      document.removeEventListener("romper:refresh-samples", onRefresh);
    },
  );

  it("[UC-05] undoes and redoes Remove missing samples with no kit open, on the action's own kit (#822)", async () => {
    const api = vi.mocked(globalThis.electronAPI);
    api.removeMissingSamples.mockResolvedValue({
      data: { samples: 2, voicesBefore: [] },
      success: true,
    });
    // The kit grid: no kit open
    const { result } = renderHook(() => useUndoRedo(""));

    act(() => {
      result.current.addAction({
        data: { kitName: "B0", samples: 2, voicesBefore: [] },
        description: "Remove 2 missing samples from B0",
        id: "remove-1",
        timestamp: new Date(),
        type: "REMOVE_MISSING_SAMPLES",
      });
    });
    expect(result.current.undoDescription).toBe(
      "Undo remove 2 missing samples from B0",
    );

    await act(() => result.current.undo());
    expect(api.removeMissingSamples).toHaveBeenLastCalledWith("B0", []);
    expect(result.current.canRedo).toBe(true);

    await act(() => result.current.redo());
    expect(api.removeMissingSamples).toHaveBeenLastCalledWith("B0");
    expect(result.current.canUndo).toBe(true);
  });

  it("[UC-05] undoes a found file put back with no kit open, and says when the copy had changed and was left (#823)", async () => {
    const api = vi.mocked(globalThis.electronAPI);
    api.restoreMissingFile.mockResolvedValue({
      data: { changed: true, restored: null },
      success: true,
    });
    const onMessage = vi.fn();
    const { result } = renderHook(() => useUndoRedo("", onMessage));
    const restored = {
      fileName: "kick.wav",
      foundPath: "/Samples/kick.wav",
      kind: "copy" as const,
      path: "/store/B0/kick.wav",
      sampleId: 4,
    };

    act(() => {
      result.current.addAction({
        data: { kitName: "B0", restored },
        description: "Copy back kick.wav",
        id: "restore-1",
        timestamp: new Date(),
        type: "RESTORE_MISSING_FILE",
      });
    });
    expect(result.current.undoDescription).toBe("Undo copy back kick.wav");

    await act(() => result.current.undo());

    expect(api.restoreMissingFile).toHaveBeenCalledWith("B0", {
      kind: "undo",
      restored,
    });
    expect(onMessage).toHaveBeenCalledWith(
      "kick.wav has changed since Romper copied it, so it wasn't removed.",
      "warning",
    );
    expect(result.current.canRedo).toBe(true);
  });

  it("does nothing with no kit open for an action that belongs to a kit", async () => {
    const { result } = renderHook(() => useUndoRedo(""));
    act(() => {
      result.current.addAction(addSampleAction());
    });

    await act(() => result.current.undo());

    expect(globalThis.electronAPI.deleteSampleFromSlot).not.toHaveBeenCalled();
    // A0's action doesn't go on the history with no kit open (#887)
    expect(result.current.canUndo).toBe(false);
  });

  it("should clear stacks when kit changes", () => {
    const { rerender, result } = renderHook(
      ({ kitName }) => useUndoRedo(kitName),
      {
        initialProps: { kitName: "A0" },
      },
    );

    // Add some actions
    act(() => result.current.addAction(ADD));

    expect(result.current.undoCount).toBe(1);

    // Change kit
    rerender({ kitName: "B0" });

    expect(result.current.undoCount).toBe(0);
    expect(result.current.redoCount).toBe(0);
  });

  it("[UC-06] undo changes nothing in another store's kit of the same name (#568)", async () => {
    const { rerender, result } = renderHook(
      ({ storePath }) => useUndoRedo("A0", undefined, storePath),
      { initialProps: { storePath: "/stores/one" } },
    );
    act(() => result.current.addAction(ADD));

    rerender({ storePath: "/stores/two" });
    await act(() => result.current.undo());

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    for (const method of undoMethods) {
      expect(globalThis.electronAPI[method]).not.toHaveBeenCalled();
    }
  });

  describe("[Q-02] Move undo restores the voice exactly", () => {
    it("move 1.12→1.9 then undo puts all twelve rows back, gain included, in one call", async () => {
      // Voice 1 before the move: full rows, as undo keeps them
      const voicesBefore: VoiceSnapshot[] = [
        {
          samples: Array.from({ length: 12 }, (_, slot) => ({
            filename: `sample${slot + 1}.wav`,
            gain_db: -slot,
            slot_number: slot,
            source_mtime_ms: null,
            source_path: `/path/${slot + 1}.wav`,
            source_size: null,
            source_status: "readable" as const,
            trim_end_frames: null,
            trim_start_frames: null,
            tune_cents: 0,
            tune_key: null,
            wav_bit_depth: 16,
            wav_bitrate: 705600,
            wav_channels: 1,
            wav_format_tag: 1,
            wav_frames: null,
            wav_sample_rate: 44100,
          })),
          voice: 1,
        },
      ];
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => {
        result.current.addAction(
          moveSampleAction({
            affectedSamples: [],
            fromSlot: 11,
            fromVoice: 1,
            movedSample: {
              filename: "sample12.wav",
              source_path: "/path/12.wav",
            },
            toSlot: 8,
            toVoice: 1,
            voicesBefore,
          }),
        );
      });

      await act(() => result.current.undo());

      expect(globalThis.electronAPI.restoreKitVoices).toHaveBeenCalledTimes(1);
      expect(globalThis.electronAPI.restoreKitVoices).toHaveBeenCalledWith(
        "A0",
        voicesBefore,
      );
      expect(globalThis.electronAPI.addSampleToSlot).not.toHaveBeenCalled();
      expect(
        globalThis.electronAPI.deleteSampleFromSlot,
      ).not.toHaveBeenCalled();
      expect(result.current.error).toBe(null);
    });
  });

  describe("Redo Operations", () => {
    it("should handle redo failure gracefully", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => result.current.addAction(ADD));

      await act(() => result.current.undo());

      // Mock failure
      vi.mocked(globalThis.electronAPI.addSampleToSlot).mockResolvedValue({
        error: "Redo failed",
        success: false,
      });

      await act(() => result.current.redo());

      expect(result.current.error).toBe("Redo failed");
      expect(result.current.canRedo).toBe(true); // Should still have redo action
    });
  });

  describe("Error Handling", () => {
    it("should clear error when clearError is called", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      // Trigger an error: the undo's IPC call throws
      vi.mocked(globalThis.electronAPI.deleteSampleFromSlot).mockRejectedValue(
        new Error("IPC channel closed"),
      );
      act(() => {
        result.current.addAction(addSampleAction());
      });

      await act(() => result.current.undo());

      expect(result.current.error).toBeTruthy();

      // Clear error
      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBe(null);
    });

    it("should not undo when already undoing", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => result.current.addAction(ADD));

      // Start undo but don't await
      act(() => {
        result.current.undo();
      });

      expect(result.current.isUndoing).toBe(true);

      // Try to undo again while already undoing - should be ignored
      await act(() => result.current.undo());

      // Should only be called once
      expect(globalThis.electronAPI.deleteSampleFromSlot).toHaveBeenCalledTimes(
        1,
      );
    });

    it("should not redo when already redoing", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => result.current.addAction(ADD));

      await act(() => result.current.undo());

      // Start redo but don't await
      act(() => {
        result.current.redo();
      });

      expect(result.current.isRedoing).toBe(true);

      // Try to redo again while already redoing - should be ignored
      await act(() => result.current.redo());

      // Should only be called once
      expect(globalThis.electronAPI.addSampleToSlot).toHaveBeenCalledTimes(1);
    });
  });
});

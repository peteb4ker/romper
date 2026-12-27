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
  "moveSampleBetweenKits",
  "moveSampleInKit",
  "restoreKitVoices",
] as const;

beforeEach(() => {
  vi.clearAllMocks();

  // Every call succeeds by default
  const api = vi.mocked(globalThis.electronAPI);
  api.addSampleToSlot.mockResolvedValue({ success: true });
  api.deleteSampleFromSlot.mockResolvedValue({ success: true });
  api.getAllSamplesForKit.mockResolvedValue({ data: [], success: true });
  api.moveSampleBetweenKits.mockResolvedValue({ success: true });
  api.moveSampleInKit.mockResolvedValue({ success: true });
  api.restoreKitVoices.mockResolvedValue({ success: true });
});

describe("[UC-26] useUndoRedo - Basic Tests", () => {
  it("should initialize with empty stacks", () => {
    const { result } = renderHook(() => useUndoRedo("A0"));

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.undoCount).toBe(0);
    expect(result.current.redoCount).toBe(0);
    expect(result.current.error).toBe(null);
  });

  it("should add actions to undo stack", () => {
    const { result } = renderHook(() => useUndoRedo("A0"));

    act(() => {
      result.current.addAction(
        addSampleAction({
          addedSample: {
            filename: "test.wav",
            source_path: "/path/to/test.wav",
          },
          slot: 0,
          voice: 1,
        }),
      );
    });

    expect(result.current.canUndo).toBe(true);
    expect(result.current.undoCount).toBe(1);
    expect(result.current.undoDescription).toBe(
      "Undo add sample to voice 1, slot 1",
    );
  });

  it("should perform basic undo operation", async () => {
    const { result } = renderHook(() => useUndoRedo("A0"));

    act(() => {
      result.current.addAction(
        addSampleAction({
          addedSample: {
            filename: "test.wav",
            source_path: "/path/to/test.wav",
          },
          slot: 2,
          voice: 1,
        }),
      );
    });

    await act(async () => {
      await result.current.undo();
    });

    expect(globalThis.electronAPI.deleteSampleFromSlot).toHaveBeenCalledWith(
      "A0",
      1,
      2,
    );
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
  });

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

    await act(async () => {
      await result.current.undo();
    });
    expect(api.removeMissingSamples).toHaveBeenLastCalledWith("B0", []);
    expect(result.current.canRedo).toBe(true);

    await act(async () => {
      await result.current.redo();
    });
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

    await act(async () => {
      await result.current.undo();
    });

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

    await act(async () => {
      await result.current.undo();
    });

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
    act(() => {
      result.current.addAction(
        addSampleAction({
          addedSample: {
            filename: "test.wav",
            source_path: "/path/to/test.wav",
          },
          slot: 0,
          voice: 1,
        }),
      );
    });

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
    act(() => {
      result.current.addAction(
        addSampleAction({
          addedSample: {
            filename: "test.wav",
            source_path: "/stores/one/test.wav",
          },
          slot: 0,
          voice: 1,
        }),
      );
    });

    rerender({ storePath: "/stores/two" });
    await act(async () => {
      await result.current.undo();
    });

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

      await act(async () => {
        await result.current.undo();
      });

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
    it("should perform basic redo operation", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      // Add action
      act(() => {
        result.current.addAction(
          addSampleAction({
            addedSample: {
              filename: "test.wav",
              source_path: "/path/to/test.wav",
            },
            slot: 0,
            voice: 1,
          }),
        );
      });

      // Undo it
      await act(async () => {
        await result.current.undo();
      });

      expect(result.current.canRedo).toBe(true);
      expect(result.current.redoCount).toBe(1);
      expect(result.current.redoDescription).toBe(
        "Undo add sample to voice 1, slot 1",
      );

      // Now redo
      await act(async () => {
        await result.current.redo();
      });

      expect(globalThis.electronAPI.addSampleToSlot).toHaveBeenCalledWith(
        "A0",
        1,
        0,
        "/path/to/test.wav",
      );
      expect(result.current.canRedo).toBe(false);
      expect(result.current.canUndo).toBe(true);
    });

    it("should handle redo for DELETE_SAMPLE action", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => {
        result.current.addAction(
          deleteSampleAction({
            deletedSample: {
              filename: "deleted.wav",
              source_path: "/path/to/deleted.wav",
            },
            slot: 1,
            voice: 2,
          }),
        );
      });

      await act(async () => {
        await result.current.undo();
      });

      await act(async () => {
        await result.current.redo();
      });

      expect(globalThis.electronAPI.deleteSampleFromSlot).toHaveBeenCalledWith(
        "A0",
        2,
        1,
      );
    });

    it("should handle redo failure gracefully", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => {
        result.current.addAction(
          addSampleAction({
            addedSample: {
              filename: "test.wav",
              source_path: "/path/to/test.wav",
            },
            slot: 0,
            voice: 1,
          }),
        );
      });

      await act(async () => {
        await result.current.undo();
      });

      // Mock failure
      vi.mocked(globalThis.electronAPI.addSampleToSlot).mockResolvedValue({
        error: "Redo failed",
        success: false,
      });

      await act(async () => {
        await result.current.redo();
      });

      expect(result.current.error).toBe("Redo failed");
      expect(result.current.canRedo).toBe(true); // Should still have redo action
    });
  });

  describe("DELETE_SAMPLE Undo Operations", () => {
    it("should undo DELETE_SAMPLE by restoring the sample", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => {
        result.current.addAction(
          deleteSampleAction({
            deletedSample: {
              filename: "deleted.wav",
              source_path: "/path/to/deleted.wav",
            },
            slot: 3,
            voice: 2,
          }),
        );
      });

      await act(async () => {
        await result.current.undo();
      });

      expect(globalThis.electronAPI.addSampleToSlot).toHaveBeenCalledWith(
        "A0",
        2,
        3,
        "/path/to/deleted.wav",
      );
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

      await act(async () => {
        await result.current.undo();
      });

      expect(result.current.error).toBeTruthy();

      // Clear error
      act(() => {
        result.current.clearError();
      });

      expect(result.current.error).toBe(null);
    });

    it("should not undo when already undoing", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => {
        result.current.addAction(
          addSampleAction({
            addedSample: {
              filename: "test.wav",
              source_path: "/path/to/test.wav",
            },
            slot: 0,
            voice: 1,
          }),
        );
      });

      // Start undo but don't await
      act(() => {
        result.current.undo();
      });

      expect(result.current.isUndoing).toBe(true);

      // Try to undo again while already undoing - should be ignored
      await act(async () => {
        await result.current.undo();
      });

      // Should only be called once
      expect(globalThis.electronAPI.deleteSampleFromSlot).toHaveBeenCalledTimes(
        1,
      );
    });

    it("should not redo when already redoing", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      act(() => {
        result.current.addAction(
          addSampleAction({
            addedSample: {
              filename: "test.wav",
              source_path: "/path/to/test.wav",
            },
            slot: 0,
            voice: 1,
          }),
        );
      });

      await act(async () => {
        await result.current.undo();
      });

      // Clear mocks to count fresh calls
      vi.clearAllMocks();

      // Start redo but don't await
      act(() => {
        result.current.redo();
      });

      expect(result.current.isRedoing).toBe(true);

      // Try to redo again while already redoing - should be ignored
      await act(async () => {
        await result.current.redo();
      });

      // Should only be called once
      expect(globalThis.electronAPI.addSampleToSlot).toHaveBeenCalledTimes(1);
    });

    it("should emit refresh event after successful operations", async () => {
      const { result } = renderHook(() => useUndoRedo("A0"));

      const eventListener = vi.fn();
      document.addEventListener("romper:refresh-samples", eventListener);

      act(() => {
        result.current.addAction(
          addSampleAction({
            addedSample: {
              filename: "test.wav",
              source_path: "/path/to/test.wav",
            },
            slot: 0,
            voice: 1,
          }),
        );
      });

      await act(async () => {
        await result.current.undo();
      });

      expect(eventListener).toHaveBeenCalledWith(
        expect.objectContaining({
          detail: { kitName: "A0", refreshAll: true },
        }),
      );

      document.removeEventListener("romper:refresh-samples", eventListener);
    });
  });
});

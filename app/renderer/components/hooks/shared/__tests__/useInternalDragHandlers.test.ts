import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useInternalDragHandlers } from "../useInternalDragHandlers";

type Options = Parameters<typeof useInternalDragHandlers>[0];

const SAMPLE_TYPE = "application/x-romper-sample";

// jsdom has no DataTransfer, and the hook reads only these fields and the
// two propagation methods, so a partial event is enough
function dragEvent(types: string[] = [SAMPLE_TYPE]) {
  return {
    dataTransfer: {
      dropEffect: "copy",
      effectAllowed: "uninitialized",
      setData: vi.fn(),
      types,
    },
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as React.DragEvent;
}

/** The handlers for voice 1, with two samples in it */
function setup(options: Partial<Options> = {}) {
  const onSampleMove = vi.fn<NonNullable<Options["onSampleMove"]>>();
  const { result } = renderHook(() =>
    useInternalDragHandlers({
      isEditable: true,
      onSampleMove,
      samples: ["sample1.wav", "sample2.wav"],
      voice: 1,
      ...options,
    }),
  );
  const start = (slot: number) => {
    const event = dragEvent();
    act(() =>
      result.current.handleSampleDragStart(event, slot, `slot ${slot}.wav`),
    );
    return event;
  };
  const over = (slot: number, event = dragEvent()) => {
    act(() => result.current.handleSampleDragOver(event, slot));
    return event;
  };
  const drop = async (slot: number, event = dragEvent()) => {
    await act(() => result.current.handleSampleDrop(event, slot));
    return event;
  };
  return { drop, onSampleMove, over, result, start };
}

const IDLE = {
  draggedSample: null,
  internalDragOverSlot: null,
  internalDropZone: null,
};

describe("useInternalDragHandlers", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("starting a drag", () => {
    it.each([1, 3])("picks up a sample of voice %d", (voice) => {
      const { result, start } = setup({ voice });
      expect(result.current).toMatchObject(IDLE);

      const event = start(2);

      expect(result.current.draggedSample).toEqual({
        sampleName: "slot 2.wav",
        slot: 2,
        voice,
      });
      expect(event.dataTransfer.setData).toHaveBeenCalledWith(
        SAMPLE_TYPE,
        "true",
      );
      expect(event.dataTransfer.effectAllowed).toBe("move");
    });

    it("does nothing in a kit that isn't editable", () => {
      const { result, start } = setup({ isEditable: false });

      const event = start(0);

      expect(result.current.draggedSample).toBeNull();
      expect(event.dataTransfer.setData).not.toHaveBeenCalled();
    });
  });

  describe("dragging over a slot", () => {
    it.each([
      { mode: "insert", slot: 1 },
      { mode: "append", slot: 2 },
    ])("marks slot $slot to $mode at", (zone) => {
      const { over, result, start } = setup();
      start(0);

      const event = over(zone.slot);

      expect(event.preventDefault).toHaveBeenCalled();
      expect(event.stopPropagation).toHaveBeenCalled();
      expect(event.dataTransfer.dropEffect).toBe("move");
      expect(result.current.internalDragOverSlot).toBe(zone.slot);
      expect(result.current.internalDropZone).toEqual(zone);
    });

    it("refuses the slot the sample came from", () => {
      const { over, result, start } = setup();
      start(0);
      over(1);

      expect(over(0).dataTransfer.dropEffect).toBe("none");
      expect(result.current.internalDragOverSlot).toBeNull();
      expect(result.current.internalDropZone).toBeNull();
    });

    it("leaves a drag that isn't a Romper sample alone", () => {
      const { over, result, start } = setup();
      start(0);

      const event = over(1, dragEvent(["Files"]));

      expect(event.dataTransfer.dropEffect).toBe("copy");
      expect(result.current.internalDropZone).toBeNull();
    });

    it.each([
      ["nothing was picked up", {}],
      ["the kit isn't editable", { isEditable: false }],
    ])("does nothing when %s", (_why, options) => {
      const { over } = setup(options);
      expect(over(1).preventDefault).not.toHaveBeenCalled();
    });

    it("unmarks the slot when the drag leaves it, and keeps the sample", () => {
      const { over, result, start } = setup();
      start(0);
      over(1);

      act(() => result.current.handleSampleDragLeave());

      expect(result.current).toMatchObject({
        ...IDLE,
        draggedSample: { slot: 0 },
      });
    });

    it("clears everything when the drag ends", () => {
      const { over, result, start } = setup();
      start(0);
      over(1);

      act(() => result.current.handleSampleDragEnd(dragEvent()));

      expect(result.current).toMatchObject(IDLE);
    });
  });

  describe("[UC-21] dropping", () => {
    it.each([
      ["an occupied slot", 1],
      ["an empty slot", 2],
    ])("moves the sample to %s, then clears the drag", async (_label, slot) => {
      const { drop, onSampleMove, over, result, start } = setup();
      start(0);
      over(slot);

      await drop(slot);

      // From voice 1, slot 0, to voice 1 and this slot
      expect(onSampleMove).toHaveBeenCalledExactlyOnceWith(1, 0, 1, slot);
      expect(result.current).toMatchObject(IDLE);
    });

    it("moves a sample dragged from another voice, even to the same slot", async () => {
      const { drop, onSampleMove } = setup({
        sharedDraggedSample: { sampleName: "kick.wav", slot: 1, voice: 3 },
      });

      await drop(1);

      expect(onSampleMove).toHaveBeenCalledWith(3, 1, 1, 1);
    });

    it("clears the drag when the move fails", async () => {
      const { drop, onSampleMove, result, start } = setup();
      onSampleMove.mockRejectedValue(new Error("Move failed"));
      start(0);

      await drop(1);

      expect(console.error).toHaveBeenCalledWith(
        "Failed to move sample:",
        "Move failed",
      );
      expect(result.current).toMatchObject(IDLE);
    });

    it("moves nothing onto the slot the sample came from", async () => {
      const { drop, onSampleMove, start } = setup();
      start(1);
      await drop(1);
      expect(onSampleMove).not.toHaveBeenCalled();
    });

    it("moves nothing for a drag that isn't a Romper sample", async () => {
      const { drop, onSampleMove, start } = setup();
      start(0);
      await drop(1, dragEvent(["Files"]));
      expect(onSampleMove).not.toHaveBeenCalled();
    });

    it("moves nothing when nothing was picked up", async () => {
      const { drop, onSampleMove } = setup();
      await drop(1);
      expect(onSampleMove).not.toHaveBeenCalled();
    });

    it("moves nothing in a kit that isn't editable", async () => {
      const { drop, onSampleMove } = setup({
        isEditable: false,
        sharedDraggedSample: { sampleName: "kick.wav", slot: 0, voice: 3 },
      });
      await drop(1);
      expect(onSampleMove).not.toHaveBeenCalled();
    });

    it("takes the drop without a way to move samples", async () => {
      const { drop, start } = setup({ onSampleMove: undefined });
      start(0);
      expect((await drop(1)).preventDefault).toHaveBeenCalled();
    });
  });

  describe("getSampleDragHandlers", () => {
    it("gives a slot none in a kit that isn't editable", () => {
      const { result } = setup({ isEditable: false });
      expect(result.current.getSampleDragHandlers(0, "kick.wav")).toEqual({});
    });

    it("gives a slot handlers for its own sample and slot", async () => {
      const { onSampleMove, result } = setup();
      const slot = (n: number) =>
        result.current.getSampleDragHandlers(n, `slot ${n}.wav`);

      act(() => slot(1).onDragStart!(dragEvent()));
      expect(result.current.draggedSample).toEqual({
        sampleName: "slot 1.wav",
        slot: 1,
        voice: 1,
      });
      act(() => slot(0).onDragOver!(dragEvent()));
      expect(result.current.internalDragOverSlot).toBe(0);
      act(() => slot(0).onDragLeave!());
      expect(result.current.internalDragOverSlot).toBeNull();
      await act(() => slot(0).onDrop!(dragEvent()));
      expect(onSampleMove).toHaveBeenCalledWith(1, 1, 1, 0);

      act(() => slot(1).onDragStart!(dragEvent()));
      act(() => slot(1).onDragEnd!(dragEvent()));
      expect(result.current.draggedSample).toBeNull();
    });
  });
});

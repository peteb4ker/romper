import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type AnyUndoAction,
  createActionId,
  getActionDescription,
} from "../undoTypes";

describe("createActionId", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("makes a new ID each time", () => {
    expect(createActionId()).not.toBe(createActionId());
  });

  // #669: the suffix came from Math.random().toString(36), which drops
  // trailing zeros, so its length varied
  it.each(["4fa2c9e1", "00000000"])(
    "[Q-07] is the time and 8 characters of a random UUID, such as %s",
    (suffix) => {
      vi.spyOn(Date, "now").mockReturnValue(1000000000000);
      vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue(
        `${suffix}-7b3d-4c8e-9a1f-2d3e4f5a6b7c`,
      );

      expect(createActionId()).toBe(`1000000000000-${suffix}`);
    },
  );
});

describe("getActionDescription", () => {
  // Slots are counted from 0 in the data and from 1 in the text
  it.each([
    ["ADD_SAMPLE", { slot: 7, voice: 3 }, "Undo add sample to voice 3, slot 8"],
    [
      "DELETE_SAMPLE",
      { slot: 1, voice: 4 },
      "Undo delete sample from voice 4, slot 2",
    ],
    [
      "MOVE_SAMPLE",
      { fromSlot: 15, fromVoice: 1, toSlot: 7, toVoice: 2 },
      "Undo move sample from voice 1, slot 16 to voice 2, slot 8",
    ],
    [
      "REINDEX_SAMPLES",
      { deletedSlot: 9, voice: 4 },
      "Undo reindex samples in voice 4 after deleting slot 10",
    ],
    ["UNKNOWN_ACTION", {}, "Undo last action"],
  ])("describes %s %j as '%s'", (type, data, description) => {
    expect(getActionDescription({ data, type } as AnyUndoAction)).toBe(
      description,
    );
  });
});

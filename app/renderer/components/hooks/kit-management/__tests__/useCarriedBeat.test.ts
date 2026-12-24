import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { type Beat, useCarriedBeat } from "../useCarriedBeat";

const beatWith = (step: number, bpm = 120): Beat => ({
  bpm,
  stepPattern: [Array.from({ length: 16 }, (_, s) => (s === step ? 84 : 0))],
  swing: 50,
  triggerConditions: [new Array(16).fill(null)],
});
const EMPTY = beatWith(-1);
const A0 = beatWith(0, 90);
const A1 = beatWith(1, 140);

function setup(keepBeat: boolean, own = A0) {
  return renderHook((props) => useCarriedBeat(props), {
    initialProps: { keepBeat, kitName: "A0", own },
  });
}

describe("[UC-30] [UC-18] useCarriedBeat", () => {
  it("shows each kit's own beat while the setting is off", () => {
    const { rerender, result } = setup(false);
    rerender({ keepBeat: false, kitName: "A1", own: A1 });
    expect(result.current.beat).toBe(A1);
    expect(result.current.carriedFrom).toBeNull();
  });

  it("carries the beat on, and shows the first kit's own when back", () => {
    const { rerender, result } = setup(true);
    rerender({ keepBeat: true, kitName: "A1", own: A1 });
    expect(result.current.beat).toBe(A0);
    expect(result.current.carriedFrom).toBe("A0");
    rerender({ keepBeat: true, kitName: "A2", own: EMPTY });
    expect(result.current.beat).toBe(A0);
    expect(result.current.carriedFrom).toBe("A0");
    rerender({ keepBeat: true, kitName: "A0", own: A0 });
    expect(result.current.carriedFrom).toBeNull();
  });

  it("carries the beat as it was last edited", () => {
    const { rerender, result } = setup(true);
    const edited = beatWith(5);
    rerender({ keepBeat: true, kitName: "A0", own: edited });
    rerender({ keepBeat: true, kitName: "A1", own: A1 });
    expect(result.current.beat).toBe(edited);
  });

  it("doesn't carry an empty beat", () => {
    const { rerender, result } = setup(true, EMPTY);
    rerender({ keepBeat: true, kitName: "A1", own: A1 });
    expect(result.current.beat).toBe(A1);
  });

  it("changes a carried tempo without touching the kit's, and drops it", () => {
    const { rerender, result } = setup(true);
    rerender({ keepBeat: true, kitName: "A1", own: A1 });
    act(() => result.current.adjust({ bpm: 100 }));
    expect(result.current.beat.bpm).toBe(100);
    act(() => result.current.drop());
    expect(result.current.beat).toBe(A1);
  });

  it("goes back to the kit's own beat when the setting is turned off", () => {
    const { rerender, result } = setup(true);
    rerender({ keepBeat: true, kitName: "A1", own: A1 });
    rerender({ keepBeat: false, kitName: "A1", own: A1 });
    expect(result.current.beat).toBe(A1);
  });
});

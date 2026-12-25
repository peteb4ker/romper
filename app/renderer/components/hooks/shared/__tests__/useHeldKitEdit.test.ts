import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../../../tests/factories/kit.factory";
import { useHeldKitEdit } from "../useHeldKitEdit";

const kits = new Map(
  ["A0 100", "A0 110", "A1 110"].map((key) => {
    const [name, bpm] = key.split(" ");
    return [key, createMockKitWithRelations({ bpm: Number(bpm), name })];
  }),
);
const kit = (name: string, bpm: number) => kits.get(`${name} ${bpm}`);

describe("[Q-02] useHeldKitEdit", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes on the last kit of a burst once it pauses", () => {
    const onSaved = vi.fn();
    const { result } = renderHook(() => useHeldKitEdit(onSaved, 400));
    result.current(kit("A0", 100));
    vi.advanceTimersByTime(300);
    result.current(kit("A0", 110));
    vi.advanceTimersByTime(300);
    expect(onSaved).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(kit("A0", 110));
  });

  it("passes on the held kit at once when it unmounts, and only once", () => {
    const onSaved = vi.fn();
    const { result, unmount } = renderHook(() => useHeldKitEdit(onSaved, 400));
    result.current(kit("A0", 100));
    unmount();
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(kit("A0", 100));
    vi.advanceTimersByTime(1000);
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("passes on a save that finishes after the unmount", () => {
    const onSaved = vi.fn();
    const { result, unmount } = renderHook(() => useHeldKitEdit(onSaved, 400));
    unmount();
    result.current(kit("A0", 100));
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(kit("A0", 100));
  });

  it("passes on one kit's save when another kit's arrives", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender, result } = renderHook(
      ({ onSaved }) => useHeldKitEdit(onSaved, 400),
      { initialProps: { onSaved: first } },
    );
    result.current(kit("A0", 100));
    rerender({ onSaved: second });
    result.current(kit("A1", 110));
    expect(first).toHaveBeenCalledExactlyOnceWith(kit("A0", 100));
    expect(second).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    expect(second).toHaveBeenCalledExactlyOnceWith(kit("A1", 110));
  });
});

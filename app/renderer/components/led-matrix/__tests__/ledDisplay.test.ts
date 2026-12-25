import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  endBeat,
  getLedDisplay,
  type LedBeat,
  resetLedDisplay,
  showBeat,
  showKit,
  showSearch,
  showWrite,
} from "../ledDisplay";

const beat = (change: Partial<LedBeat> = {}): LedBeat => ({
  bpm: 120,
  kitName: "A0",
  playing: false,
  step: 0,
  steps: [],
  stop: vi.fn(),
  ...change,
});
const progress = { currentFile: "", filesCompleted: 0, totalFiles: 0 };

describe("[UC-37] what the LED matrix shows", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetLedDisplay();
  });
  afterEach(() => vi.useRealTimers());

  it("shows a kit until it closes, unless another took its place", () => {
    const closeFirst = showKit("A0", "One");
    const closeSecond = showKit("A1", "Two");
    closeFirst();
    expect(getLedDisplay().kit?.name).toBe("A1");
    closeSecond();
    expect(getLedDisplay().kit).toBeNull();
  });

  it("notices a tempo change, but not another kit's tempo", () => {
    showBeat(beat());
    showBeat(beat({ bpm: 90, kitName: "A1" }));
    showBeat(beat({ bpm: 91, kitName: "A1" }));
    expect(getLedDisplay().tempoAt).toBe(-Infinity);
    vi.advanceTimersByTime(1000);
    showBeat(beat({ bpm: 92, kitName: "A1" }));
    expect(getLedDisplay().tempoAt).toBe(performance.now() / 1000);
  });

  it("keeps the last beat, stopped, once its kit closes", () => {
    endBeat();
    expect(getLedDisplay().beat).toBeNull();
    showBeat(beat({ playing: true, step: 5 }));
    endBeat();
    expect(getLedDisplay().beat).toMatchObject({ playing: false, step: 0 });
  });

  it("starts one game for as long as the search says snake", () => {
    showSearch(" Snake ");
    const since = getLedDisplay().snakeSince;
    expect(since).not.toBeNull();
    vi.advanceTimersByTime(1000);
    showSearch("snake");
    expect(getLedDisplay().snakeSince).toBe(since);
    showSearch("snakes");
    expect(getLedDisplay().snakeSince).toBeNull();
  });

  it("[UC-23] follows a write to its end", () => {
    showWrite({ ...progress, status: "preparing" });
    expect(getLedDisplay().write).toEqual({ doneAt: null, progress: 0 });
    showWrite({
      ...progress,
      filesCompleted: 5,
      status: "copying",
      totalFiles: 20,
    });
    expect(getLedDisplay().write?.progress).toBe(0.25);
    showWrite({ ...progress, status: "completed" });
    expect(getLedDisplay().write?.doneAt).not.toBeNull();
  });

  it.each(["cancelled", "error"] as const)(
    "[UC-23] doesn't call a write that ended as %s done",
    (status) => {
      showWrite({ ...progress, status: "copying" });
      showWrite({ ...progress, status });
      expect(getLedDisplay().write).toBeNull();
      showWrite({ ...progress, status: "completed" });
      expect(getLedDisplay().write).toBeNull();
      showWrite(null);
      expect(getLedDisplay().write).toBeNull();
    },
  );
});

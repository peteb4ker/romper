import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toContextTime } from "../audioClock";

describe("[UC-30] audioClock (#900)", () => {
  let now = 0;
  beforeEach(() => {
    now = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const context = (currentTime: number) => {
    const ctx = { currentTime };
    return ctx as unknown as { currentTime: number } & BaseAudioContext;
  };

  it("maps a time ahead, and gives now for none or a past one", () => {
    const ctx = context(5);
    expect(toContextTime(ctx)).toBe(5);
    expect(toContextTime(ctx, 1300)).toBeCloseTo(5.3, 6);
    expect(toContextTime(ctx, 900)).toBe(5);
  });

  it("keeps steps evenly spaced though currentTime moves in jumps", () => {
    const ctx = context(5);
    const first = toContextTime(ctx, 1300);
    now = 1125;
    ctx.currentTime = 5.11; // 15 ms behind
    expect(toContextTime(ctx, 1425) - first).toBeCloseTo(0.125, 3);
  });

  it("starts over after the context stopped for a while", () => {
    const ctx = context(5);
    toContextTime(ctx, 1300);
    now = 11000; // asleep for 10 s
    expect(toContextTime(ctx, 11300)).toBeCloseTo(5.3, 6);
  });
});

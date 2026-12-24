import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startSound } from "../sampleSound";

function setup(currentTime = 5) {
  const gain = {
    cancelScheduledValues: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    setValueAtTime: vi.fn(),
  };
  const envelope = { connect: vi.fn(), disconnect: vi.fn(), gain };
  const source = {
    buffer: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    onended: null as (() => void) | null,
    start: vi.fn(),
    stop: vi.fn(),
  };
  const ctx = {
    createBufferSource: () => source,
    createGain: () => envelope,
    currentTime,
  };
  const onEnded = vi.fn();
  const onReleased = vi.fn();
  const start = (
    options: Partial<Parameters<typeof startSound>[0]> = {},
  ): ReturnType<typeof startSound> =>
    startSound({
      buffer: {} as AudioBuffer,
      ctx: ctx as unknown as BaseAudioContext,
      destination: {} as AudioNode,
      onEnded,
      onReleased,
      startTime: 5,
      ...options,
    });
  return { ctx, envelope, gain, onEnded, onReleased, source, start };
}

describe("[UC-29] [UC-30] startSound", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("plays a whole sample with no fade of its own", () => {
    const { gain, onEnded, onReleased, source, start } = setup();
    start();
    expect(source.start).toHaveBeenCalledWith();
    expect(gain.setValueAtTime).not.toHaveBeenCalled();
    expect(gain.linearRampToValueAtTime).not.toHaveBeenCalled();

    source.onended?.();
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(onReleased).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a whole sample", undefined],
    ["a slice", { offset: 0, playLength: 1 }],
  ])("fades %s from full level when it's cut off (#909)", (_name, region) => {
    const { ctx, gain, source, start } = setup();
    const sound = start({ region });
    ctx.currentTime = 5.5;
    sound.stop();

    expect(gain.cancelScheduledValues).toHaveBeenLastCalledWith(5.5);
    expect(gain.setValueAtTime).toHaveBeenLastCalledWith(1, 5.5);
    expect(gain.linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 5.502);
    expect(source.stop).toHaveBeenLastCalledWith(5.502);
  });

  it("fades a slice from the level it has reached in its fade in (#909)", () => {
    const { ctx, gain, start } = setup();
    const sound = start({ region: { offset: 0, playLength: 1 } });
    ctx.currentTime = 5.001;
    sound.stop();
    const [level, at] = gain.setValueAtTime.mock.lastCall!;
    expect(level).toBeCloseTo(0.5, 5);
    expect(at).toBe(5.001);
  });

  it("can be silenced before a stop that's still to come, but not put off (#908)", () => {
    const { source, start } = setup();
    const sound = start();
    sound.stop(5.08);
    sound.stop(6);
    expect(source.stop).toHaveBeenCalledTimes(1);
    sound.stop();
    expect(source.stop).toHaveBeenLastCalledWith(5.002);
  });

  it("releases its nodes once when stopped, even if the browser never says it ended", () => {
    const { envelope, onEnded, onReleased, source, start } = setup();
    start().stop();
    expect(onReleased).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    source.onended?.();

    expect(onReleased).toHaveBeenCalledTimes(1);
    expect(source.disconnect).toHaveBeenCalledTimes(1);
    expect(envelope.disconnect).toHaveBeenCalledTimes(1);
    expect(onEnded).not.toHaveBeenCalled();
  });
});

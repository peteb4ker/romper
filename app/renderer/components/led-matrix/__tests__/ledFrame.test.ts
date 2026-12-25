import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createFrame,
  drawFrame,
  fadeFrame,
  light,
  lightColumns,
  readVoiceColors,
} from "../ledFrame";

const fakeContext = () => ({
  arc: vi.fn(),
  beginPath: vi.fn(),
  clearRect: vi.fn(),
  createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  fill: vi.fn(),
  fillStyle: "",
});

describe("[UC-37] LED frame", () => {
  afterEach(() => document.documentElement.removeAttribute("style"));

  it("keeps the brighter of two lights, and ignores one off the grid", () => {
    const frame = createFrame(2, 1);
    light(frame, 0, 0, [200, 100, 0]);
    light(frame, 0, 0, [100, 200, 0]);
    light(frame, 2, 0, [255, 255, 255]);
    light(frame, 0, -1, [255, 255, 255]);
    expect([...frame.pixels]).toEqual([200, 200, 0, 0, 0, 0]);
  });

  it("lights columns from the top bit down, and fades them", () => {
    const frame = createFrame(1, 2);
    lightColumns(frame, [0b10], 0, [100, 100, 100]);
    expect([...frame.pixels]).toEqual([0, 0, 0, 100, 100, 100]);
    fadeFrame(frame, 1, 1);
    expect(frame.pixels[3]).toBeCloseTo(100 / Math.E);
  });

  it("draws every LED, with a glow around the lit ones", () => {
    const frame = createFrame(3, 1);
    light(frame, 1, 0, [255, 0, 0]);
    const small = fakeContext();
    drawFrame(small as unknown as CanvasRenderingContext2D, frame, 12, 4);
    expect(small.arc).toHaveBeenCalledTimes(4);
    expect(small.createRadialGradient).not.toHaveBeenCalled();
    const big = fakeContext();
    drawFrame(big as unknown as CanvasRenderingContext2D, frame, 120, 40);
    expect(big.createRadialGradient).toHaveBeenCalledTimes(1);
  });

  it("takes the voices' colors from the theme", () => {
    document.documentElement.style.setProperty("--voice-2", "#010203");
    const colors = readVoiceColors();
    expect(colors).toHaveLength(4);
    expect(colors[1]).toEqual([1, 2, 3]);
  });
});

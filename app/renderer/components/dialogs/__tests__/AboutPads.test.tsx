import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetLedDisplay, showBeat } from "../../led-matrix/ledDisplay";
import {
  loadPadSounds,
  type PadSound,
  playPad,
} from "../../led-matrix/padSounds";
import AboutPads from "../AboutPads";

vi.mock("../../led-matrix/padSounds", () => ({
  loadPadSounds: vi.fn(),
  PAD_ROWS: 8,
  playPad: vi.fn(),
}));

const EMPTY = Array.from({ length: 4 }, () => new Array<number>(16).fill(0));
const withStep = (voice: number, step: number) =>
  EMPTY.map((row, v) =>
    row.map((_, s) => (v === voice && s === step ? 127 : 0)),
  );

describe("[UC-37] AboutPads", () => {
  let frames: FrameRequestCallback[];
  /** Lets `ms` pass in 60 frames a second */
  const run = (ms: number) => {
    for (let t = 0; t < ms; t += 16) {
      vi.advanceTimersByTime(16);
      frames.splice(0).forEach((draw) => draw(0));
    }
  };
  /** The pointer event's position, on a grid with 10 px pads */
  const pad = (col: number, row: number) => ({
    clientX: col * 10 + 5,
    clientY: row * 10 + 5,
    pointerId: 1,
  });
  const open = async () => {
    render(<AboutPads />);
    await act(async () => {});
    const grid = screen.getByTestId("about-pads");
    grid.getBoundingClientRect = () =>
      ({ height: 80, left: 0, top: 0, width: 160 }) as DOMRect;
    return grid;
  };
  const heard = () =>
    vi.mocked(playPad).mock.calls.map(([sound]) => sound.gain);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetLedDisplay();
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) =>
      frames.push(draw),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    // The row stands for the sound, in its gain
    vi.mocked(loadPadSounds).mockResolvedValue(
      Array.from(
        { length: 8 },
        (_, row) => ({ gain: row, voice: Math.floor(row / 2) + 1 }) as PadSound,
      ),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("stays quiet until it's touched, then loops the open kit's beat", async () => {
    const stop = vi.fn();
    showBeat({
      bpm: 120, // two seconds a bar
      kitName: "A0",
      playing: true,
      step: 0,
      steps: withStep(1, 0),
      stop,
    });
    const grid = await open();
    run(500);
    expect(playPad).not.toHaveBeenCalled();

    // The kit's beat gives way to this one
    fireEvent.pointerDown(grid, pad(8, 7));
    fireEvent.pointerUp(grid, pad(8, 7));
    expect(stop).toHaveBeenCalledOnce();
    run(3800);
    expect(heard()).toEqual([2, 7, 2, 7]);
  });

  it("draws along a drag, and erases from a lit light", async () => {
    showBeat({
      bpm: 120,
      kitName: "A0",
      playing: false,
      step: 0,
      steps: withStep(0, 0),
      stop: vi.fn(),
    });
    const grid = await open();
    fireEvent.pointerDown(grid, pad(1, 6));
    fireEvent.pointerMove(grid, pad(2, 6));
    fireEvent.pointerMove(grid, pad(3, 6));
    fireEvent.pointerUp(grid, pad(3, 6));
    fireEvent.pointerMove(grid, pad(4, 6));
    run(1000);
    expect(heard()).toEqual([0, 6, 6, 6]);

    // Erase them all: nothing is left to loop
    fireEvent.pointerDown(grid, pad(1, 6));
    fireEvent.pointerMove(grid, pad(2, 6));
    fireEvent.pointerMove(grid, pad(3, 6));
    fireEvent.pointerMove(grid, pad(0, 0));
    fireEvent.pointerCancel(grid);
    vi.mocked(playPad).mockClear();
    run(3000);
    expect(playPad).not.toHaveBeenCalled();
  });

  it("plays one sound for each voice", async () => {
    showBeat({
      bpm: 120,
      kitName: "A0",
      playing: false,
      step: 0,
      steps: withStep(0, 0),
      stop: vi.fn(),
    });
    const grid = await open();
    fireEvent.pointerDown(grid, pad(0, 1));
    run(500);
    expect(heard()).toEqual([1]);
  });
});

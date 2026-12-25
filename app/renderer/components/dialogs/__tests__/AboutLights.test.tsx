import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type LedBeat,
  resetLedDisplay,
  showBeat,
} from "../../led-matrix/ledDisplay";
import { dropIn } from "../../led-matrix/ledPond";
import AboutLights from "../AboutLights";

vi.mock("../../led-matrix/ledPond", async (importActual) => {
  const actual =
    await importActual<typeof import("../../led-matrix/ledPond")>();
  return { ...actual, dropIn: vi.fn(actual.dropIn) };
});

const kitBeat = (change: Partial<LedBeat>): LedBeat => ({
  bpm: 120,
  kitName: "A0",
  playing: true,
  step: 0,
  steps: [
    [127, 0],
    [0, 0],
    [0, 60],
    [127, 60],
  ],
  ...change,
});

describe("[UC-37] AboutLights", () => {
  let frames: FrameRequestCallback[];
  const run = (ms: number) => {
    for (let t = 0; t < ms; t += 16) {
      vi.advanceTimersByTime(16);
      frames.splice(0).forEach((draw) => draw(0));
    }
  };
  /** Opens the lights, past the ring that lights the name */
  const open = () => {
    render(
      <div data-testid="box">
        <AboutLights />
        <button type="button">Link</button>
      </div>,
    );
    screen.getByTestId("about-lights").getBoundingClientRect = () =>
      ({ height: 300, left: 0, top: 0, width: 390 }) as DOMRect;
    run(32);
    expect(dropIn).toHaveBeenCalledOnce();
    vi.mocked(dropIn).mockClear();
    return screen.getByTestId("box");
  };
  const drops = () => vi.mocked(dropIn).mock.calls;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetLedDisplay();
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) =>
      frames.push(draw),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("drops a ring in the next voice's color on each click", () => {
    const box = open();
    fireEvent.pointerDown(box, { clientX: 105, clientY: 50 });
    fireEvent.pointerDown(box, { clientX: 205, clientY: 50 });
    run(16);
    expect(drops().map(([, at]) => at.x)).toEqual([10, 20]);
    expect(drops()[0][2]).not.toEqual(drops()[1][2]);

    // A click on a link is only that
    fireEvent.pointerDown(screen.getByRole("button"), { clientX: 105 });
    run(16);
    expect(drops()).toHaveLength(2);
  });

  it("leaves a wake behind the pointer, until it goes", () => {
    const box = open();
    fireEvent.pointerMove(box, { clientX: 100, clientY: 50 });
    fireEvent.pointerMove(box, { clientX: 130, clientY: 50 });
    fireEvent.pointerLeave(box);
    fireEvent.pointerMove(box, { clientX: 300, clientY: 50 });
    run(16);
    expect(drops()).toHaveLength(1);
  });

  it("drops one for each hit of the kit that's playing", () => {
    open();
    showBeat(kitBeat({}));
    run(100);
    expect(drops()).toHaveLength(2);
    showBeat(kitBeat({ step: 1 }));
    run(100);
    expect(drops()).toHaveLength(4);
    // The louder the hit, the bigger the drop
    expect(drops()[0][3]).toBeGreaterThan(drops()[2][3] ?? 1);
  });

  it("rains now and then when nothing else happens", () => {
    open();
    run(10_000);
    expect(drops().length).toBeGreaterThanOrEqual(2);
  });

  it("drops nothing with reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(
      <div data-testid="box">
        <AboutLights />
      </div>,
    );
    fireEvent.pointerDown(screen.getByTestId("box"));
    run(5000);
    expect(dropIn).not.toHaveBeenCalled();
  });
});

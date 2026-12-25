import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createFrame, drawFrame } from "../ledFrame";
import { useCanvasFrames } from "../useCanvasFrames";

vi.mock("../ledFrame", async (importActual) => ({
  ...(await importActual<typeof import("../ledFrame")>()),
  drawFrame: vi.fn(),
}));

describe("[UC-37] useCanvasFrames", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("draws a frame only when it looks different", () => {
    let frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) =>
      frames.push(draw),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const nextFrame = () => {
      const due = frames;
      frames = [];
      due.forEach((draw) => draw(0));
    };
    const canvas = document.createElement("canvas");
    vi.spyOn(canvas, "getContext").mockReturnValue({
      setTransform: vi.fn(),
    } as unknown as null);
    const frame = createFrame(2, 1);
    renderHook(() => useCanvasFrames({ current: canvas }, () => frame));

    nextFrame();
    nextFrame();
    expect(drawFrame).toHaveBeenCalledOnce();
    frame.pixels[0] = 100;
    nextFrame();
    expect(drawFrame).toHaveBeenCalledTimes(2);
  });
});

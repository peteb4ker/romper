import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetLedDisplay, showSearch } from "../ledDisplay";
import LedMatrix from "../LedMatrix";
import { loadFoodSounds, playFood } from "../snakeSounds";

vi.mock("../snakeSounds", () => ({
  loadFoodSounds: vi.fn(async () => []),
  playFood: vi.fn(),
}));

describe("[UC-37] LedMatrix", () => {
  let frames: FrameRequestCallback[];
  /** An idle matrix waits a while before it asks for a frame */
  const nextFrame = () => {
    vi.advanceTimersByTime(100);
    frames.splice(0).forEach((draw) => draw(0));
  };

  beforeEach(() => {
    resetLedDisplay();
    vi.clearAllMocks();
    frames = [];
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) =>
      frames.push(draw),
    );
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("opens About, from the pointer or the keyboard", () => {
    const onAbout = vi.fn();
    globalThis.addEventListener("menu-about", onAbout);
    render(<LedMatrix />);
    const button = screen.getByRole("button", { name: "About Romper" });
    fireEvent.click(button, { clientX: 5, clientY: 5, detail: 1 });
    fireEvent.click(button, { detail: 0 });
    nextFrame();
    globalThis.removeEventListener("menu-about", onAbout);
    expect(onAbout).toHaveBeenCalledTimes(2);
  });

  it("takes the arrow keys only while the snake runs", () => {
    render(<LedMatrix />);
    nextFrame();
    // fireEvent returns false when the key's default was prevented
    expect(fireEvent.keyDown(document.body, { key: "ArrowUp" })).toBe(true);

    showSearch("snake");
    nextFrame();
    expect(loadFoodSounds).toHaveBeenCalledOnce();
    expect(fireEvent.keyDown(document.body, { key: "ArrowUp" })).toBe(false);
    expect(fireEvent.keyDown(document.body, { key: "a" })).toBe(true);
    nextFrame();
    expect(loadFoodSounds).toHaveBeenCalledOnce();
    expect(playFood).not.toHaveBeenCalled();
  });

  it("leaves the arrow keys to an open dialog", () => {
    render(
      <>
        <LedMatrix />
        <div aria-modal="true" role="dialog" />
      </>,
    );
    showSearch("snake");
    nextFrame();
    expect(fireEvent.keyDown(document.body, { key: "ArrowUp" })).toBe(true);
  });

  it("asks for fewer frames while nothing happens", () => {
    render(<LedMatrix />);
    frames.splice(0).forEach((draw) => draw(0));
    expect(frames).toHaveLength(0);
    vi.advanceTimersByTime(100);
    expect(frames).toHaveLength(1);

    fireEvent.mouseMove(screen.getByRole("button"), { clientX: 5 });
    frames.splice(0).forEach((draw) => draw(0));
    expect(frames).toHaveLength(1);
  });
});

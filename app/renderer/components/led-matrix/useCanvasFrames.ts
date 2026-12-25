import React, { useEffect } from "react";

import { useAppliedTheme } from "../../utils/appliedTheme";
import { useLatestRef } from "../hooks/shared/useLatestRef";
import {
  drawFrame,
  type LedFrame,
  readVoiceColors,
  type Rgb,
} from "./ledFrame";

/** Longest step between frames, so a window that was hidden doesn't jump */
const LONGEST_FRAME = 0.1;
/** Between frames while nothing quick is on show, to save power */
const IDLE_FRAME_MS = 1000 / 15;

/** Whether the system asks for less motion */
export function prefersLessMotion(): boolean {
  return (
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

/**
 * Draws a grid of LEDs on a canvas for as long as it's on screen. `paint`
 * lights a frame, given the time and the seconds since the last (both in
 * seconds) and the voices' colors. While `isIdle` says so, frames come less
 * often; one that looks like the last isn't drawn again.
 */
export function useCanvasFrames(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  paint: (now: number, dt: number, colors: Rgb[]) => LedFrame,
  isIdle: () => boolean = () => false,
): void {
  const paintRef = useLatestRef(paint);
  const isIdleRef = useLatestRef(isIdle);
  // Read when the theme changes, not on every frame (#767)
  const theme = useAppliedTheme();

  useEffect(() => {
    const colors = readVoiceColors();
    let last = performance.now() / 1000;
    let request = 0;
    let wait: ReturnType<typeof setTimeout> | undefined;
    let drawn: Float32Array | null = null;
    const askForNext = () => {
      request = requestAnimationFrame(draw);
    };
    const draw = () => {
      const now = performance.now() / 1000;
      const frame = paintRef.current(
        now,
        Math.min(LONGEST_FRAME, now - last),
        colors,
      );
      last = now;
      if (isIdleRef.current()) wait = setTimeout(askForNext, IDLE_FRAME_MS);
      else askForNext();

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      const scale = window.devicePixelRatio || 1;
      const { clientHeight, clientWidth } = canvas;
      const width = Math.round(clientWidth * scale);
      const height = Math.round(clientHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        drawn = null;
      }
      if (drawn && looksSame(drawn, frame.pixels)) return;
      drawn = frame.pixels.slice();
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawFrame(ctx, frame, clientWidth, clientHeight);
    };
    askForNext();
    return () => {
      clearTimeout(wait);
      cancelAnimationFrame(request);
    };
  }, [canvasRef, isIdleRef, paintRef, theme]);
}

/** Whether no color differs by enough to see */
function looksSame(drawn: Float32Array, pixels: Float32Array): boolean {
  return (
    drawn.length === pixels.length &&
    drawn.every((value, i) => Math.abs(value - pixels[i]) < 0.5)
  );
}

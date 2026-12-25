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
const LONGEST_FRAME = 0.05;

/** Whether the system asks for less motion */
export function prefersLessMotion(): boolean {
  return (
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false
  );
}

/**
 * Draws a grid of LEDs on a canvas for as long as it's on screen. `paint`
 * lights a frame, given the time and the seconds since the last (both in
 * seconds) and the voices' colors.
 */
export function useCanvasFrames(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  paint: (now: number, dt: number, colors: Rgb[]) => LedFrame,
): void {
  const paintRef = useLatestRef(paint);
  // Read when the theme changes, not on every frame (#767)
  const theme = useAppliedTheme();

  useEffect(() => {
    const colors = readVoiceColors();
    let last = performance.now() / 1000;
    let request = 0;
    const draw = () => {
      request = requestAnimationFrame(draw);
      const now = performance.now() / 1000;
      const frame = paintRef.current(
        now,
        Math.min(LONGEST_FRAME, now - last),
        colors,
      );
      last = now;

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
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawFrame(ctx, frame, clientWidth, clientHeight);
    };
    request = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(request);
  }, [canvasRef, paintRef, theme]);
}

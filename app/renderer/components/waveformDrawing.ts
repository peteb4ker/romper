import { type RefObject, useCallback, useEffect, useRef } from "react";

import { type AppliedTheme, useAppliedTheme } from "../utils/appliedTheme";
import { sampleAudioVersion } from "../utils/sampleAudioCache";
import { useLatestRef } from "./hooks/shared/useLatestRef";

/** The playhead line's color (orange-400) */
export const PLAYHEAD_COLOR = "#f59e42";

/** How many samples' outlines are kept: about 1 KB each */
const MAX_OUTLINES = 4096;

/** The sample's highest and lowest value (-1..1) in each column */
interface Outline {
  highs: Float32Array;
  lows: Float32Array;
}

/**
 * Outlines by file version and width, least recently used first. A long
 * sample takes a while to scan and its audio may be too big to stay in the
 * audio cache, so its outline is kept apart from it: a kit you come back to
 * draws its waveforms without scanning its samples again.
 */
const outlines = new Map<string, Outline>();

/** A sample's envelope, drawn once for its buffer, color and size */
interface EnvelopeImage {
  buffer: AudioBuffer;
  color: string;
  height: number;
  image: HTMLCanvasElement;
  width: number;
}

/** Forget the kept outlines (for tests) */
export function clearWaveformOutlines(): void {
  outlines.clear();
}

/** Draw a sample's envelope (top/bottom outline with fill) */
export function drawEnvelope(
  ctx: CanvasRenderingContext2D,
  buffer: AudioBuffer,
  color: string,
  w: number,
  h: number,
): void {
  const amp = h / 2;
  const { highs, lows } = outlineOf(buffer, w);
  const tops = highs.map((high) => (1 + high) * amp);
  const bottoms = lows.map((low) => (1 + low) * amp);

  // Draw filled envelope
  ctx.beginPath();
  tracePath(ctx, tops);
  for (let i = w - 1; i >= 0; i--) {
    ctx.lineTo(i, bottoms[i]);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.28;
  ctx.fill();

  // Draw edge strokes
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 1;
  ctx.beginPath();
  tracePath(ctx, tops);
  ctx.stroke();
  ctx.beginPath();
  tracePath(ctx, bottoms);
  ctx.stroke();

  ctx.globalAlpha = 1;
}

// Resolve a color value that may be a CSS var() reference into a raw color
// string usable by canvas APIs. Falls back to accent-primary or a default blue.
export function resolveWaveformColor(voiceColor?: string): string {
  if (voiceColor) {
    const varMatch = /^var\((.+)\)$/.exec(voiceColor);
    if (varMatch) {
      const resolved = getComputedStyle(document.documentElement)
        .getPropertyValue(varMatch[1])
        .trim();
      if (resolved) return resolved;
    }
    return voiceColor;
  }
  const style = getComputedStyle(document.documentElement);
  return style.getPropertyValue("--accent-primary").trim() || "#2889be";
}

/** Find the sample's highest and lowest value in each of `width` columns */
export function scanOutline(data: Float32Array, width: number): Outline {
  const highs = new Float32Array(width);
  const lows = new Float32Array(width);
  if (data.length === 0) return { highs, lows };
  const step = data.length / width;
  for (let i = 0; i < width; i++) {
    // The columns share the sample evenly, so a point on the drawing is
    // that point in the sample: trimming places its handles by it
    const from = Math.floor(i * step);
    const end = Math.max(from + 1, Math.floor((i + 1) * step));
    let max = -1;
    let min = 1;
    for (let j = from; j < end; j++) {
      const datum = data[j];
      if (datum < min) min = datum;
      if (datum > max) max = datum;
    }
    highs[i] = max;
    lows[i] = min;
  }
  return { highs, lows };
}

/**
 * Draws a slot's waveform: the sample's envelope and, while it plays, the
 * playhead. The envelope is drawn once per sample, color and size into an
 * offscreen canvas of the same size, and each frame copies it and draws the
 * playhead line over it, so a playing frame neither rebuilds the envelope
 * nor reads computed styles.
 *
 * `paint(buffer, null)` (stopped) resolves the voice color first, and
 * `paint(buffer, position)` (playing, 0..1) uses the last one resolved,
 * unless the theme has changed since. The waveform paints stopped when it
 * loads, starts playing and stops, and the painter repaints its last frame
 * when the theme changes (#760), so colors are read then; never per frame.
 */
export function useWaveformPainter(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  voiceColor?: string,
): (buffer: AudioBuffer, playhead: null | number) => void {
  const theme = useAppliedTheme();
  const themeRef = useLatestRef(theme);
  // The resolved color, and the voice color and theme it was resolved for
  const colorRef = useRef<{
    for?: string;
    theme: AppliedTheme;
    value: string;
  } | null>(null);
  const envelopeRef = useRef<EnvelopeImage | null>(null);
  // What was painted last, to paint again in another theme's colors
  const lastPaintRef = useRef<{
    buffer: AudioBuffer;
    playhead: null | number;
  } | null>(null);

  const paint = useCallback(
    (buffer: AudioBuffer, playhead: null | number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      lastPaintRef.current = { buffer, playhead };
      const w = canvas.width;
      const h = canvas.height;
      let resolved = colorRef.current;
      if (
        !resolved ||
        playhead === null ||
        resolved.for !== voiceColor ||
        resolved.theme !== themeRef.current
      ) {
        resolved = {
          for: voiceColor,
          theme: themeRef.current,
          value: resolveWaveformColor(voiceColor),
        };
        colorRef.current = resolved;
      }
      const color = resolved.value;
      let envelope = envelopeRef.current;
      if (
        envelope?.buffer !== buffer ||
        envelope.color !== color ||
        envelope.width !== w ||
        envelope.height !== h
      ) {
        envelope = renderEnvelope(buffer, color, w, h);
        envelopeRef.current = envelope;
      }

      ctx.clearRect(0, 0, w, h);
      if (envelope) ctx.drawImage(envelope.image, 0, 0);
      if (playhead === null) return;
      ctx.strokeStyle = PLAYHEAD_COLOR;
      ctx.beginPath();
      const x = Math.floor(playhead * w);
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    },
    [canvasRef, themeRef, voiceColor],
  );

  // Another theme: paint the last frame again in its colors, playing or
  // not, rather than waiting for the next load, start or stop (#760)
  useEffect(() => {
    const last = lastPaintRef.current;
    if (last && colorRef.current?.theme !== theme) {
      paint(last.buffer, last.playhead);
    }
  }, [paint, theme]);

  return paint;
}

/** A buffer's outline, scanned once per file version and width */
function outlineOf(buffer: AudioBuffer, width: number): Outline {
  const version = sampleAudioVersion(buffer);
  if (version === undefined)
    return scanOutline(buffer.getChannelData(0), width);
  const key = `${width}:${version}`;
  const outline =
    outlines.get(key) ?? scanOutline(buffer.getChannelData(0), width);
  outlines.delete(key);
  outlines.set(key, outline);
  if (outlines.size > MAX_OUTLINES) {
    const [oldest] = outlines.keys();
    outlines.delete(oldest);
  }
  return outline;
}

/** Draw the envelope into a new offscreen canvas of the waveform's size */
function renderEnvelope(
  buffer: AudioBuffer,
  color: string,
  width: number,
  height: number,
): EnvelopeImage | null {
  const image = document.createElement("canvas");
  image.width = width;
  image.height = height;
  const ctx = image.getContext("2d");
  if (!ctx) return null;
  drawEnvelope(ctx, buffer, color, width, height);
  return { buffer, color, height, image, width };
}

// Trace a canvas path through an array of y-values
function tracePath(ctx: CanvasRenderingContext2D, values: Float32Array): void {
  for (let i = 0; i < values.length; i++) {
    if (i === 0) ctx.moveTo(i, values[i]);
    else ctx.lineTo(i, values[i]);
  }
}

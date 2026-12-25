/** One picture on a grid of LEDs, and drawing it on a canvas */

export interface LedFrame {
  cols: number;
  /** Red, green and blue of each LED, row by row, 0 to 255 */
  pixels: Float32Array;
  rows: number;
}

export type Rgb = readonly [number, number, number];

const UNLIT: Rgb = [29, 25, 24];
/** The glow around an LED starts at this brightness, 0 to 1 */
const GLOW_FROM = 0.35;
/** Up to this radius a flat glow looks the same as a soft one, for less work */
const SMALL_LED = 4;

export function createFrame(cols: number, rows: number): LedFrame {
  return { cols, pixels: new Float32Array(cols * rows * 3), rows };
}

/** Draw the frame to fill a canvas `width` by `height` CSS pixels */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  frame: LedFrame,
  width: number,
  height: number,
): void {
  const { cols, pixels, rows } = frame;
  const pitch = Math.min(width / (cols + 0.5), height / (rows + 0.5));
  const left = (width - pitch * cols) / 2;
  const top = (height - pitch * rows) / 2;
  const radius = pitch * 0.4;
  const circle = (
    x: number,
    y: number,
    r: number,
    fill: CanvasGradient | string,
  ) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  ctx.clearRect(0, 0, width, height);
  for (let i = 0; i < cols * rows; i++) {
    const x = left + ((i % cols) + 0.5) * pitch;
    const y = top + (Math.floor(i / cols) + 0.5) * pitch;
    const color = [0, 1, 2].map((c) => pixels[i * 3 + c]);
    const brightness = Math.min(1, Math.max(...color) / 200);
    if (brightness > GLOW_FROM) {
      const glow = color.map(Math.round).join(",");
      const inner = `rgba(${glow},${brightness * 0.35})`;
      if (radius > SMALL_LED) {
        const fill = ctx.createRadialGradient(x, y, radius, x, y, radius * 2);
        fill.addColorStop(0, inner);
        fill.addColorStop(1, `rgba(${glow},0)`);
        circle(x, y, radius * 2, fill);
      } else circle(x, y, radius * 1.6, inner);
    }
    const lit = color.map((value, c) =>
      Math.min(255, Math.round(UNLIT[c] * (1 - brightness) + value)),
    );
    circle(x, y, radius, `rgb(${lit.join(",")})`);
  }
}

/** Dim every LED, as `rate` per second, so what was lit leaves a trail */
export function fadeFrame(frame: LedFrame, dt: number, rate: number): void {
  const keep = Math.exp(-dt * rate);
  for (let i = 0; i < frame.pixels.length; i++) frame.pixels[i] *= keep;
}

/** Light an LED at `level` (0 to 1), unless it's already brighter */
export function light(
  frame: LedFrame,
  col: number,
  row: number,
  color: Rgb,
  level = 1,
): void {
  if (col < 0 || row < 0 || col >= frame.cols || row >= frame.rows) return;
  const at = (row * frame.cols + col) * 3;
  for (let c = 0; c < 3; c++) {
    frame.pixels[at + c] = Math.max(frame.pixels[at + c], color[c] * level);
  }
}

/** Light a word's columns from `left` on */
export function lightColumns(
  frame: LedFrame,
  columns: number[],
  left: number,
  color: Rgb,
  level = 1,
): void {
  columns.forEach((bits, i) => {
    for (let row = 0; row < frame.rows; row++) {
      if ((bits >> row) & 1) light(frame, left + i, row, color, level);
    }
  });
}

// Voice colors: red, yellow, green, blue. Matching the module is unverified
// on hardware.
const VOICE_COLORS: readonly Rgb[] = [
  [224, 90, 96],
  [232, 200, 70],
  [61, 170, 120],
  [58, 159, 212],
];

/** The four voices' colors, from the theme's `--voice-N` tokens */
export function readVoiceColors(): Rgb[] {
  const style = getComputedStyle(document.documentElement);
  return VOICE_COLORS.map((fallback, i) => {
    const hex = /^#([\da-f]{6})$/i.exec(
      style.getPropertyValue(`--voice-${i + 1}`).trim(),
    )?.[1];
    if (!hex) return fallback;
    const value = Number.parseInt(hex, 16);
    return [value >> 16, (value >> 8) & 255, value & 255];
  });
}

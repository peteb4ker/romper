import type { Point } from "./ledScenes";

import { textColumns } from "./ledFont";
import { createFrame, type LedFrame, type Rgb } from "./ledFrame";

/**
 * The About box's lights: a pond of LEDs behind the text, with ROMPER lit in
 * it. Each row drifts at its own pace, and a drop sends out a ring of colored
 * light that crosses the others and comes back off the edges. No DOM, so it
 * can be tested as numbers.
 */

export const POND_COLS = 39;
const NAME = textColumns("ROMPER");
const NAME_LEFT = (POND_COLS - NAME.length) / 2;
export const NAME_TOP = 4;
const NAME_ROWS = 7;
/** The lights are dimmer behind the text: below the name, off the sides */
const TEXT_FROM = NAME_TOP + NAME_ROWS + 1;
const TEXT_HALF_WIDTH = 14;
const TEXT_DIM = 0.3;
/** However high a wave, behind the text its light stops here, so the text
 * over it stays readable */
export const TEXT_MAX_LIGHT = 90;

/** The water moves in steps of this length, whatever the frame rate */
const WATER_SECONDS = 1 / 60;
/** How hard neighbors pull on an LED: the square of the LEDs a wave crosses
 * in a step */
const PULL = 0.055;
const FADE_PER_SECOND = 1.5;
/** How bright a wave of height 1 is */
const WAVE_LEVEL = 4.5;
const DROP_RADIUS = 1.6;

/** The name lights up from the middle, as the first ring crosses it */
const NAME_LEDS_PER_SECOND = 22;
const NAME_FLASH_SECONDS = 0.5;
const NAME_COLOR: Rgb = [240, 236, 228];
const GLOW_RADIUS = 3.5;

export interface Pond {
  /** Height of the water at each LED, for each color */
  before: Float32Array;
  frame: LedFrame;
  now: Float32Array;
  openedAt: number;
  /** Time the water hasn't moved for yet */
  owed: number;
}

export interface PondInput {
  /** Reduced motion: nothing moves but the glow under the pointer */
  calm: boolean;
  colors: Rgb[];
  dt: number;
  now: number;
  /** The pointer, in LEDs; null while it's elsewhere */
  pointer: null | Point;
}

/** Each row's own wave: how fast it moves, how long it is, and its shape */
const ROWS: readonly [speed: number, length: number, shape: Shape][] = [
  [0.12, 0.05, "sine"],
  [0.18, 0.04, "triangle"],
  [0.09, 0.06, "saw"],
  [0.22, 0.03, "sine"],
  [0.15, 0.07, "triangle"],
  [0.1, 0.03, "sine"],
  [0.25, 0.05, "saw"],
  [0.08, 0.05, "triangle"],
  [0.2, 0.04, "sine"],
  [0.14, 0.06, "saw"],
  [0.3, 0.03, "triangle"],
];

type Shape = "saw" | "sine" | "triangle";

export function createPond(rows: number, now: number): Pond {
  const size = POND_COLS * rows * 3;
  return {
    before: new Float32Array(size),
    frame: createFrame(POND_COLS, rows),
    now: new Float32Array(size),
    openedAt: now,
    owed: 0,
  };
}

/** Let a drop of `color` fall, `size` 1 for a full one */
export function dropIn(pond: Pond, at: Point, color: Rgb, size = 1): void {
  forEachLed(pond, (col, row, i) => {
    const distance = Math.hypot(col - at.x, row - at.y);
    if (distance > DROP_RADIUS * 3) return;
    const height = Math.exp(-((distance / DROP_RADIUS) ** 2)) * size;
    for (let c = 0; c < 3; c++) {
      pond.now[i * 3 + c] += (height * color[c]) / 255;
      pond.before[i * 3 + c] += (height * color[c]) / 255;
    }
  });
}

export function renderPond(pond: Pond, input: PondInput): LedFrame {
  const { calm, colors, dt, now, pointer } = input;
  const { frame } = pond;
  if (!calm) moveWater(pond, dt);
  const time = calm ? 0 : now;

  forEachLed(pond, (col, row, i) => {
    const glow = pointer ? glowAt(col - pointer.x, row - pointer.y) : 0;
    const level = drift(col, row, time) + glow;
    const behind = behindText(col, row);
    const dim = 1 - behind * (1 - TEXT_DIM);
    const most = 255 - behind * (255 - TEXT_MAX_LIGHT);
    const lit = [0, 1, 2].map((c) => {
      const wave = Math.max(0, pond.now[i * 3 + c]) * WAVE_LEVEL * 255;
      return Math.min(255, (colors[0][c] * level + wave) * dim);
    });
    // Scaled, not cut off, so a bright ring keeps its color
    const scale = Math.min(1, most / Math.max(...lit, 1));
    for (let c = 0; c < 3; c++) frame.pixels[i * 3 + c] = lit[c] * scale;
  });
  paintName(pond, calm ? Infinity : now - pond.openedAt);
  return frame;
}

/** 1 for an LED behind the text, 0 away from it, and between the two around
 * the edge */
function behindText(col: number, row: number): number {
  const down = clamp01((row - TEXT_FROM + 3) / 3);
  const fromMiddle = Math.abs(col - (POND_COLS - 1) / 2);
  const across = clamp01((TEXT_HALF_WIDTH + 4 - fromMiddle) / 4);
  return down * across;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** A row's wave at this LED: its light where nothing else happens */
function drift(col: number, row: number, time: number): number {
  const [speed, length, shape] = ROWS[row % ROWS.length];
  const at = shapeAt(shape, time * speed + row * 0.17 + col * length);
  const isByName = row >= NAME_TOP - 1 && row <= NAME_TOP + NAME_ROWS;
  return 0.05 + at * (isByName ? 0.2 : 0.5);
}

function forEachLed(
  { frame: { cols, rows } }: Pond,
  visit: (col: number, row: number, i: number) => void,
): void {
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) visit(col, row, row * cols + col);
  }
}

function glowAt(dx: number, dy: number): number {
  const distance = Math.hypot(dx, dy) / GLOW_RADIUS;
  return distance > 2 ? 0 : 0.7 * Math.exp(-(distance ** 2) * 2);
}

function moveWater(pond: Pond, dt: number): void {
  pond.owed += dt;
  while (pond.owed >= WATER_SECONDS) {
    pond.owed -= WATER_SECONDS;
    stepWater(pond);
  }
}

function paintName(pond: Pond, age: number): void {
  const { frame } = pond;
  const middle = (NAME.length - 1) / 2;
  NAME.forEach((column, i) => {
    const litFor = age - Math.abs(i - middle) / NAME_LEDS_PER_SECOND;
    if (litFor < 0) return;
    const flash = clamp01(1 - litFor / NAME_FLASH_SECONDS);
    for (let y = 0; y < NAME_ROWS; y++) {
      if (!((column >> y) & 1)) continue;
      const at = ((NAME_TOP + y) * frame.cols + NAME_LEFT + i) * 3;
      const wave = [0, 1, 2].map((c) => Math.max(0, pond.now[at + c]));
      const height = Math.max(...wave);
      // A wave lends the letters it crosses its color
      const tint = clamp01(height * WAVE_LEVEL * 1.5);
      for (let c = 0; c < 3; c++) {
        const own = NAME_COLOR[c] * (0.8 + 0.2 * Math.max(flash, tint));
        const wash = height > 0 ? (wave[c] / height) * 255 : 0;
        frame.pixels[at + c] = own + (wash - own) * tint * 0.75;
      }
    }
  });
}

function shapeAt(shape: Shape, at: number): number {
  const part = ((at % 1) + 1) % 1;
  if (shape === "saw") return part;
  if (shape === "sine") return (Math.sin(part * Math.PI * 2) + 1) / 2;
  return part < 0.5 ? part * 2 : 2 - part * 2;
}

/** The wave equation. The edges have no neighbor to pull, so rings bounce. */
function stepWater(pond: Pond): void {
  const { before, now } = pond;
  const { cols, rows } = pond.frame;
  const keep = Math.exp(-WATER_SECONDS * FADE_PER_SECOND);
  forEachLed(pond, (col, row, led) => {
    const up = row > 0 ? -cols * 3 : 0;
    const down = row < rows - 1 ? cols * 3 : 0;
    const left = col > 0 ? -3 : 0;
    const right = col < cols - 1 ? 3 : 0;
    for (let i = led * 3; i < led * 3 + 3; i++) {
      const height = now[i];
      const pull = now[i + up] + now[i + down] + now[i + left] + now[i + right];
      // What `before` holds isn't needed after its LED has moved
      before[i] =
        height +
        (height - before[i]) * keep +
        (pull - 4 * height) * PULL -
        height * (1 - keep) * 0.5;
    }
  });
  pond.before = now;
  pond.now = before;
}

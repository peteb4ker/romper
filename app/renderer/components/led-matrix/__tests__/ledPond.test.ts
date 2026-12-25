import { describe, expect, it } from "vitest";

import type { Rgb } from "../ledFrame";

import {
  createPond,
  dropIn,
  type Pond,
  POND_COLS,
  type PondInput,
  renderPond,
  TEXT_MAX_LIGHT,
} from "../ledPond";

const RED: Rgb = [255, 0, 0];
const BLUE: Rgb = [0, 0, 255];
const ROWS = 32;

/** Lets `seconds` pass at 60 frames a second, and gives the last frame */
const run = (pond: Pond, seconds: number, change: Partial<PondInput> = {}) => {
  for (let t = 0; t <= seconds; t += 1 / 60) {
    renderPond(pond, {
      calm: false,
      colors: [RED, RED, RED, BLUE],
      dt: 1 / 60,
      now: t,
      pointer: null,
      ...change,
    });
  }
  return pond.frame.pixels;
};
const led = (pixels: Float32Array, col: number, row: number) =>
  Array.from(pixels.slice((row * POND_COLS + col) * 3).slice(0, 3));
/** LEDs of the name: the only ones with all three colors */
const nameLeds = (pixels: Float32Array) => {
  let lit = 0;
  for (let i = 0; i < pixels.length; i += 3) {
    if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 100) lit++;
  }
  return lit;
};

describe("[UC-37] LED pond", () => {
  it("lights the name from the middle out", () => {
    const pond = createPond(ROWS, 0);
    const early = nameLeds(run(pond, 0.3));
    expect(early).toBeGreaterThan(0);
    expect(nameLeds(run(pond, 2))).toBeGreaterThan(early * 1.5);
  });

  it("sends a drop's color outward, then settles", () => {
    const pond = createPond(ROWS, 0);
    dropIn(pond, { x: 19, y: 22 }, BLUE, 2);
    expect(led(run(pond, 0), 19, 22)[2]).toBeGreaterThan(50);
    expect(led(pond.frame.pixels, 28, 22)[2]).toBe(0);

    let furthest = 0;
    for (let i = 0; i < 90; i++) {
      furthest = Math.max(furthest, led(run(pond, 0), 28, 22)[2]);
    }
    expect(furthest).toBeGreaterThan(10);
    run(pond, 12);
    expect(Math.max(...pond.now.map(Math.abs))).toBeLessThan(0.01);
  });

  it("never runs away, however many drops fall", () => {
    const pond = createPond(ROWS, 0);
    for (let i = 0; i < 40; i++) {
      dropIn(pond, { x: i % POND_COLS, y: (i * 7) % ROWS }, RED, 2.6);
      run(pond, 0.05);
    }
    expect(Math.max(...pond.now.map(Math.abs))).toBeLessThan(8);
  });

  it("stays dim enough behind the text to read it, whatever falls there", () => {
    const pond = createPond(ROWS, 0);
    let brightest = 0;
    for (let i = 0; i < 20; i++) {
      dropIn(pond, { x: 10 + i, y: 14 + (i % 12) }, BLUE, 2.6);
      run(pond, 0.05);
      for (let row = 12; row < ROWS; row++) {
        for (let col = 5; col <= 33; col++) {
          const pixel = led(pond.frame.pixels, col, row);
          brightest = Math.max(brightest, ...pixel);
        }
      }
    }
    expect(brightest).toBeGreaterThan(TEXT_MAX_LIGHT * 0.9);
    expect(brightest).toBeLessThanOrEqual(TEXT_MAX_LIGHT + 0.01);
  });

  it("lends a letter it crosses its color", () => {
    const pond = createPond(ROWS, 0);
    // The top left LED of the R
    const before = led(run(pond, 2), 2, 4);
    dropIn(pond, { x: 2, y: 4 }, BLUE, 1);
    const after = led(run(pond, 0), 2, 4);
    expect(after[2]).toBeGreaterThan(before[2]);
    expect(after[0]).toBeLessThan(before[0]);
  });

  it("glows under the pointer", () => {
    const pond = createPond(ROWS, 0);
    const [dark] = led(run(pond, 0), 10, 20);
    const [glowing] = led(run(pond, 0, { pointer: { x: 10, y: 20 } }), 10, 20);
    expect(glowing).toBeGreaterThan(dark + 40);
  });

  it("holds still with reduced motion, its name already lit", () => {
    const pond = createPond(ROWS, 0);
    dropIn(pond, { x: 5, y: 20 }, BLUE, 0);
    const first = Array.from(run(pond, 0, { calm: true }));
    expect(nameLeds(pond.frame.pixels)).toBeGreaterThan(50);
    expect(Array.from(run(pond, 1, { calm: true }))).toEqual(first);
  });
});

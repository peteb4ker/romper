import { describe, expect, it, vi } from "vitest";

import type { LedBeat, LedDisplay } from "../ledDisplay";
import type { Rgb } from "../ledFrame";

import { textColumns } from "../ledFont";
import {
  createScene,
  isNewYear,
  LED_COLS,
  LED_ROWS,
  type LedScene,
  LIFE_AFTER_SECONDS,
  renderScene,
  type SceneInput,
} from "../ledScenes";

// One channel can't be told from another's color, so each voice gets its own
const COLORS: Rgb[] = [
  [200, 0, 0],
  [200, 200, 0],
  [0, 200, 0],
  [0, 0, 200],
];
const NOW = 1000;

const beat = (change: Partial<LedBeat> = {}): LedBeat => ({
  bpm: 120,
  kitName: "A0",
  playing: false,
  step: 0,
  steps: [0, 1, 2, 3].map((voice) =>
    Array.from({ length: 16 }, (_, step) => (step === voice ? 127 : 0)),
  ),
  ...change,
});
const kit = { name: "A0", openedAt: 0, title: "Starter" };

function render(
  display: Partial<LedDisplay>,
  input: Partial<SceneInput> = {},
  scene = createScene(),
): LedScene {
  renderScene(scene, {
    calm: false,
    colors: COLORS,
    date: new Date(2026, 5, 1),
    display: {
      beat: null,
      kit: null,
      snakeSince: null,
      sounds: null,
      tempoAt: -Infinity,
      write: null,
      ...display,
    },
    dt: 1 / 60,
    lastInputAt: NOW,
    levels: new Map(),
    now: NOW,
    pointer: null,
    random: () => 0.5,
    ripples: [],
    ...input,
  });
  return scene;
}

const at = ({ frame }: LedScene, col: number, row: number) => [
  ...frame.pixels.slice(
    (row * LED_COLS + col) * 3,
    (row * LED_COLS + col) * 3 + 3,
  ),
];
const brightest = (scene: LedScene, col: number, row: number) =>
  Math.max(...at(scene, col, row));
/** The LEDs brighter than `level`, as "column,row" */
const lit = (scene: LedScene, level = 60) => {
  const cells: string[] = [];
  for (let row = 0; row < LED_ROWS; row++) {
    for (let col = 0; col < LED_COLS; col++) {
      if (brightest(scene, col, row) > level) cells.push(`${col},${row}`);
    }
  }
  return cells;
};

describe("[UC-37] LED matrix scenes", () => {
  it("shows the open kit's beat, a row for each voice in its color", () => {
    const scene = render({ beat: beat(), kit });
    expect(lit(scene).filter((cell) => Number.parseInt(cell) >= 12)).toEqual([
      "12,0",
      "13,2",
      "14,4",
      "15,6",
    ]);
    expect(at(scene, 15, 6)[0]).toBe(0);
    expect(at(scene, 15, 6)[2]).toBeGreaterThan(100);
  });

  it("runs the playhead down the beat, and brightens what it hits", () => {
    const still = render({ beat: beat(), kit });
    const scene = render({ beat: beat({ playing: true, step: 1 }), kit });
    expect(brightest(scene, 13, 2)).toBeGreaterThan(brightest(still, 13, 2));
    expect(brightest(scene, 13, 0)).toBeGreaterThan(brightest(scene, 14, 0));
  });

  it("doesn't show another kit's beat", () => {
    const scene = render({ beat: beat({ kitName: "B1" }), kit });
    expect(brightest(scene, 12, 0)).toBeLessThan(60);
  });

  it("scrolls the kit's name as it opens, but not over a playing beat", () => {
    const opening = { ...kit, openedAt: NOW - 0.5 };
    const isBeatShown = (scene: LedScene) =>
      brightest(scene, 13, 2) > 60 && at(scene, 13, 2)[1] > 60;
    expect(isBeatShown(render({ beat: beat(), kit: opening }))).toBe(false);
    expect(
      isBeatShown(render({ beat: beat({ playing: true }), kit: opening })),
    ).toBe(true);
    expect(
      isBeatShown(render({ beat: beat(), kit: opening }, { calm: true })),
    ).toBe(true);
  });

  it("shows a new tempo on the right", () => {
    const scene = render({ beat: beat({ bpm: 97 }), kit, tempoAt: NOW - 1 });
    const digits = textColumns("97");
    const left = LED_COLS - digits.length;
    const shown = digits.map((_, i) =>
      Array.from({ length: LED_ROWS }, (_, row) =>
        brightest(scene, left + i, row) > 200 ? 1 << row : 0,
      ).reduce((bits, bit) => bits | bit),
    );
    expect(shown).toEqual(digits);
  });

  it("shows a sample played on its own along its voice's row", () => {
    const levels = new Map([[3, { isStereo: false, left: 0.3, right: 0 }]]);
    const open = render({ kit }, { levels });
    expect(brightest(open, 12, 4)).toBeGreaterThan(100);
    expect(brightest(open, 12, 2)).toBeLessThan(60);
    const closed = render({}, { levels });
    expect(brightest(closed, 0, 4)).toBeGreaterThan(100);
  });

  it("[UC-23] fills as the card is written, then says so", () => {
    const half = render({ kit, write: { doneAt: null, progress: 0.5 } });
    expect(brightest(half, 13, 3)).toBeGreaterThan(100);
    expect(brightest(half, 14, 3)).toBeLessThan(60);
    const done = { doneAt: NOW - 1, progress: 1 };
    expect(at(render({ write: done }), 4, 0)[1]).toBeGreaterThan(150);
    const over = render({ kit, write: { ...done, doneAt: NOW - 10 } });
    expect(brightest(over, 20, 1)).toBe(0);
  });

  it("evolves the beat when Romper is left alone, until it's used", () => {
    const left = { lastInputAt: NOW - LIFE_AFTER_SECONDS - 1 };
    const scene = render({ beat: beat(), kit }, left);
    expect(scene.life?.cells.some(Boolean)).toBe(true);
    const before = scene.life?.cells;
    render({ beat: beat(), kit }, { ...left, now: NOW + 1 }, scene);
    expect(scene.life?.cells).not.toEqual(before);
    render({ beat: beat(), kit }, {}, scene);
    expect(scene.life).toBeNull();
    expect(
      render({ beat: beat({ playing: true }), kit }, left).life,
    ).toBeNull();
    expect(
      render({ beat: beat(), kit }, { ...left, calm: true }).life,
    ).toBeNull();
  });

  it("plays the snake's food, and shows the score once it's over", () => {
    const onEat = vi.fn();
    const display = { snakeSince: NOW };
    const scene = render(display, { onEat });
    const game = scene.snake;
    if (!game) throw new Error("no game");
    game.state.food = { at: [game.state.body[0][0] + 1, 3], voice: 4 };
    render(display, { now: NOW + 0.2, onEat }, scene);
    expect(onEat).toHaveBeenCalledExactlyOnceWith(4);

    game.state = { ...game.state, over: true };
    game.endedAt = NOW + 0.2;
    render(display, { calm: true, now: NOW + 1 }, scene);
    expect(lit(scene, 150).length).toBeGreaterThan(3);
    // Another search for it starts over
    render({ snakeSince: NOW + 5 }, { now: NOW + 5 }, scene);
    expect(scene.snake?.state.score).toBe(0);
  });

  it("lets off fireworks at New Year only", () => {
    const eve = new Date(2026, 11, 31, 20);
    const scene = render({}, { date: eve, random: () => 0 });
    expect(scene.bursts).toHaveLength(1);
    expect(render({}, { random: () => 0 }).bursts).toHaveLength(0);
    expect(isNewYear(new Date(2027, 0, 1, 1, 30))).toBe(true);
    expect(isNewYear(new Date(2027, 0, 1, 9))).toBe(false);
    expect(isNewYear(new Date(2026, 11, 30))).toBe(false);
  });

  it("holds still with reduced motion, whatever the time", () => {
    const pixels = (now: number) =>
      render({}, { calm: true, now, ripples: [{ startedAt: now, x: 5, y: 3 }] })
        .frame.pixels;
    expect(pixels(NOW)).toEqual(pixels(NOW + 7));
  });

  it("glows under the pointer, and rings out from a click", () => {
    const pointed = render({ kit }, { pointer: { x: 24, y: 3 } });
    expect(brightest(pointed, 24, 3)).toBeGreaterThan(150);
    const ripple = { startedAt: NOW - 0.25, x: 20, y: 3 };
    const clicked = render({ kit }, { ripples: [ripple] });
    expect(brightest(clicked, 24, 3)).toBeGreaterThan(100);
  });

  it("is idle until something quick is on show", () => {
    expect(render({}).isIdle).toBe(true);
    expect(render({ beat: beat(), kit }).isIdle).toBe(true);
    expect(render({ beat: beat({ playing: true }), kit }).isIdle).toBe(false);
    expect(render({}, { pointer: { x: 1, y: 1 } }).isIdle).toBe(false);
    expect(render({ snakeSince: NOW }).isIdle).toBe(false);
  });
});

import type { VoiceLevel } from "./audioLevels";
import type { LedBeat, LedDisplay } from "./ledDisplay";

import { kitIdColumns, textColumns } from "./ledFont";
import {
  createFrame,
  fadeFrame,
  type LedFrame,
  light,
  lightColumns,
  type Rgb,
} from "./ledFrame";
import { type Snake, startSnake, stepLife, stepSnake } from "./ledGames";

/**
 * Paints each frame of the LED matrix: works out what's worth showing from
 * the display, and lights it. No DOM, so it can all be tested as numbers.
 */

export const LED_COLS = 28;
export const LED_ROWS = 7;

export interface LedScene {
  bursts: ({ color: Rgb; startedAt: number } & Point)[];
  frame: LedFrame;
  /** Nothing quick is on show, so frames can come less often */
  isIdle: boolean;
  /** Each voice's level, falling slowly */
  levels: number[];
  life: { age: number; cells: Uint8Array; steppedAt: number } | null;
  snake: {
    endedAt: null | number;
    /** The search that started it */
    since: number;
    state: Snake;
    steppedAt: number;
  } | null;
}

export interface Point {
  x: number;
  y: number;
}

export type Ripple = { startedAt: number } & Point;

export interface SceneInput {
  /** Reduced motion: nothing drifts, scrolls or bursts */
  calm: boolean;
  /** The four voices' colors */
  colors: Rgb[];
  date: Date;
  display: Readonly<LedDisplay>;
  /** Seconds since the last frame */
  dt: number;
  /** When a key or the pointer was last used */
  lastInputAt: number;
  levels: ReadonlyMap<number, VoiceLevel>;
  now: number;
  /** The snake ate this voice's food */
  onEat?: (voice: number) => void;
  /** The pointer, in LEDs; null while it's elsewhere */
  pointer: null | Point;
  random?: () => number;
  ripples: Ripple[];
}

const WHITE: Rgb = [240, 236, 228];
const AMBER: Rgb = [245, 158, 11];
const GREEN: Rgb = [90, 200, 130];

/** The beat's 16 columns, right of the kit's ID */
const BEAT_LEFT = 12;
const BEAT_STEPS = 16;
const SCROLL_LEDS_PER_SECOND = 32;
const LONGEST_NAME = 24;
export const TEMPO_SECONDS = 2;
export const DONE_SECONDS = 2.5;
/** Nothing touched for this long, and the beat starts evolving */
export const LIFE_AFTER_SECONDS = 60;
const LIFE_STEP_SECONDS = 0.16;
const LIFE_FEWEST = 9;
const LIFE_STIR_STEPS = 60;
const SNAKE_STEP_SECONDS = 0.13;
export const RIPPLE_SECONDS = 1;

type Painter = (scene: LedScene, input: SceneInput) => void;

export function createScene(): LedScene {
  return {
    bursts: [],
    frame: createFrame(LED_COLS, LED_ROWS),
    isIdle: false,
    levels: [0, 0, 0, 0],
    life: null,
    snake: null,
  };
}

/** Whether to let off fireworks: New Year's Eve, and until 2 am */
export function isNewYear(date: Date): boolean {
  const day = date.getDate();
  return date.getMonth() === 11
    ? day === 31
    : date.getMonth() === 0 && day === 1 && date.getHours() < 2;
}

export function renderScene(scene: LedScene, input: SceneInput): void {
  const { dt, levels } = input;
  scene.levels = scene.levels.map((held, i) => {
    const level = levels.get(i + 1);
    const heard = level ? Math.max(level.left, level.right) : 0;
    return Math.max(heard, held * Math.exp(-dt * 4.5));
  });

  const paint = pickPainter(scene, input);
  // Moving letters need a short trail to stay readable
  fadeFrame(scene.frame, dt, paint === paintKitName ? 38 : 13);
  if (paint !== paintLife) scene.life = null;
  if (paint !== paintSnake) scene.snake = null;
  paint(scene, input);
  scene.isIdle =
    SLOW_PAINTERS.has(paint) &&
    isQuiet(input) &&
    scene.levels.every((level) => level < 0.02) &&
    input.pointer === null &&
    input.ripples.length === 0;

  if (paint === paintSnake) return;
  paintPointer(scene.frame, input);
}

/** How many of `leds` a level (RMS, 0 to 1) lights; quiet sounds count */
function barLength(level: number, leds: number): number {
  if (level < 0.02) return 0;
  return Math.round(Math.min(1, Math.pow(level * 2.5, 0.55)) * leds);
}

function isQuiet({ display, levels }: SceneInput): boolean {
  return !display.beat?.playing && levels.size === 0;
}

function kitText(kit: NonNullable<LedDisplay["kit"]>): string {
  return `${kit.name} ${kit.title.slice(0, LONGEST_NAME)}`.trim();
}

function lightRing(
  frame: LedFrame,
  center: Point,
  radius: number,
  width: number,
  color: Rgb,
  level: number,
): void {
  for (let row = 0; row < LED_ROWS; row++) {
    for (let col = 0; col < LED_COLS; col++) {
      const from = Math.hypot(col - center.x, row - center.y);
      const off = Math.abs(from - radius);
      if (off < width) light(frame, col, row, color, (1 - off / width) * level);
    }
  }
}

function nameEndsAt(kit: NonNullable<LedDisplay["kit"]>): number {
  const leds = LED_COLS + textColumns(kitText(kit)).length;
  return kit.openedAt + leds / SCROLL_LEDS_PER_SECOND;
}

function paintDone({ frame }: LedScene): void {
  const columns = textColumns("DONE");
  const left = Math.floor((LED_COLS - columns.length) / 2);
  lightColumns(frame, columns, left, GREEN);
}

/** Nothing open: a slow red drift, stopped with reduced motion */
function paintDrift({ frame }: LedScene, input: SceneInput): void {
  const { colors } = input;
  const now = input.calm ? 0 : input.now;
  for (let row = 0; row < LED_ROWS; row++) {
    for (let col = 0; col < LED_COLS; col++) {
      const wave =
        Math.sin(col * 0.33 + now * 0.7 + Math.sin(row * 0.8 + now * 0.4)) +
        Math.sin(row * 0.9 - now * 0.5 + col * 0.12);
      light(frame, col, row, colors[0], 0.08 + Math.max(0, wave * 0.3));
    }
  }
}

function paintFireworks(scene: LedScene, input: SceneInput): void {
  const { colors, dt, now, random = Math.random } = input;
  if (random() < dt * 2.5) {
    scene.bursts.push({
      color: colors[Math.floor(random() * 4)],
      startedAt: now,
      x: 3 + random() * (LED_COLS - 6),
      y: 1 + random() * (LED_ROWS - 3),
    });
  }
  scene.bursts = scene.bursts.filter((burst) => now - burst.startedAt < 1);
  for (const burst of scene.bursts) {
    const age = now - burst.startedAt;
    lightRing(scene.frame, burst, age * 7, 0.8, burst.color, 1 - age);
  }
}

/** The kit's ID and its beat: a column for each step, a row for each voice */
function paintKit(scene: LedScene, input: SceneInput): void {
  const { beat, kit } = input.display;
  if (!kit) return;
  lightColumns(scene.frame, kitIdColumns(kit.name), 0, WHITE, 0.72);
  const own = beat?.kitName === kit.name ? beat : null;
  for (let voice = 0; voice < 4; voice++) {
    // A sample played on its own shows its level along its voice's row
    const bar = own?.playing ? 0 : barLength(scene.levels[voice], BEAT_STEPS);
    for (let step = 0; step < BEAT_STEPS; step++) {
      const level = Math.max(stepLevel(own, voice, step), step < bar ? 0.9 : 0);
      const col = BEAT_LEFT + step;
      light(scene.frame, col, voice * 2, input.colors[voice], level);
    }
  }
}

function paintKitName({ frame }: LedScene, input: SceneInput): void {
  const { kit } = input.display;
  if (!kit) return;
  const moved = (input.now - kit.openedAt) * SCROLL_LEDS_PER_SECOND;
  const left = Math.floor(LED_COLS - moved);
  lightColumns(frame, textColumns(kitText(kit)), left, input.colors[0]);
}

/** With no kit open, each voice's level along its row */
function paintLevels(scene: LedScene, { colors }: SceneInput): void {
  scene.levels.forEach((level, voice) => {
    const bar = barLength(level, LED_COLS);
    for (let col = 0; col < LED_COLS; col++) {
      light(scene.frame, col, voice * 2, colors[voice], col < bar ? 0.9 : 0.08);
    }
  });
}

/** The last beat, evolving by the rules of Life in the voices' colors */
function paintLife(scene: LedScene, input: SceneInput): void {
  const { colors, display, now, random = Math.random } = input;
  if (!scene.life) {
    scene.life = { age: 0, cells: seedLife(display.beat), steppedAt: now };
  } else if (now - scene.life.steppedAt > LIFE_STEP_SECONDS) {
    const cells = stepLife(scene.life.cells, LED_COLS, random);
    const age = scene.life.age + 1;
    // Life settles into still shapes and blinkers: stir it now and then
    if (
      age % LIFE_STIR_STEPS === 0 ||
      cells.filter(Boolean).length < LIFE_FEWEST
    ) {
      for (let i = 0; i < 26; i++) {
        cells[Math.floor(random() * cells.length)] =
          1 + Math.floor(random() * 4);
      }
    }
    scene.life = { age, cells, steppedAt: now };
  }
  scene.life.cells.forEach((voice, i) => {
    if (!voice) return;
    const row = Math.floor(i / LED_COLS);
    light(scene.frame, i % LED_COLS, row, colors[voice - 1], 0.85);
  });
}

/** A glow under the pointer, and a ring from each click */
function paintPointer(frame: LedFrame, input: SceneInput): void {
  const { calm, now, pointer, ripples } = input;
  if (pointer) {
    for (let row = 0; row < LED_ROWS; row++) {
      for (let col = 0; col < LED_COLS; col++) {
        const distance = Math.hypot(col - pointer.x, row - pointer.y);
        if (distance < 3) {
          const level = Math.exp((-distance * distance) / 2.6) * 0.8;
          light(frame, col, row, WHITE, level);
        }
      }
    }
  }
  if (calm) return;
  for (const ripple of ripples) {
    const age = (now - ripple.startedAt) / RIPPLE_SECONDS;
    if (age < 1) lightRing(frame, ripple, age * 16, 1.1, WHITE, 1 - age);
  }
}

function paintSnake(scene: LedScene, input: SceneInput): void {
  const { calm, colors, display, now, onEat, random = Math.random } = input;
  const since = display.snakeSince ?? now;
  if (scene.snake?.since !== since) {
    const state = startSnake(LED_COLS, LED_ROWS, random);
    scene.snake = { endedAt: null, since, state, steppedAt: now };
  }
  const game = scene.snake;
  if (!game) return;

  if (game.endedAt !== null) {
    const columns = textColumns(`GAME OVER ${game.state.score}`);
    const moved = (now - game.endedAt) * SCROLL_LEDS_PER_SECOND;
    if (!calm && moved < columns.length + LED_COLS) {
      const left = Math.floor(LED_COLS - moved);
      lightColumns(scene.frame, columns, left, colors[0]);
    } else {
      // Then the score, for as long as "snake" is in the search
      const score = textColumns(String(game.state.score));
      const left = Math.floor((LED_COLS - score.length) / 2);
      lightColumns(scene.frame, score, left, WHITE);
    }
    return;
  }

  if (now - game.steppedAt > SNAKE_STEP_SECONDS) {
    const { food, score } = game.state;
    game.state = stepSnake(game.state, LED_COLS, LED_ROWS, random);
    game.steppedAt = now;
    if (game.state.score > score) onEat?.(food.voice);
    if (game.state.over) game.endedAt = now;
  }
  const { body, food } = game.state;
  body.forEach(([col, row], i) =>
    light(scene.frame, col, row, WHITE, Math.max(0.3, 1 - i * 0.06)),
  );
  const pulse = 0.7 + 0.3 * Math.sin(now * 9);
  light(scene.frame, ...food.at, colors[food.voice - 1], pulse);
}

/** The new tempo, and a dot bouncing in time */
function paintTempo({ frame }: LedScene, input: SceneInput): void {
  const bpm = input.display.beat?.bpm ?? 120;
  const digits = textColumns(String(Math.round(bpm)));
  lightColumns(frame, digits, LED_COLS - digits.length, AMBER);
  const height = input.calm
    ? 0
    : Math.abs(Math.sin((input.now * Math.PI * bpm) / 60));
  const row = LED_ROWS - 1 - Math.round(height * 4);
  for (let col = 1; col <= 5; col++) {
    light(frame, col, row, AMBER, 0.8 - 0.15 * Math.abs(col - 3));
  }
}

/** Fills from the left as files are written */
function paintWrite({ frame }: LedScene, input: SceneInput): void {
  const edge = (input.display.write?.progress ?? 0) * LED_COLS;
  const shimmer = input.calm ? 0 : 0.12;
  for (let col = 0; col < LED_COLS; col++) {
    const color = input.colors[Math.floor(col / (LED_COLS / 4))];
    for (let row = 0; row < LED_ROWS; row++) {
      if (col >= edge) light(frame, col, row, WHITE, 0.05);
      else {
        const wave = Math.sin(col + row * 2 + input.now * 6) * shimmer;
        light(frame, col, row, color, edge - col < 2 ? 1 : 0.4 + wave);
      }
    }
  }
}

/** What shows for a moment in place of the kit's beat */
function pickKitNews(
  kit: NonNullable<LedDisplay["kit"]>,
  { calm, display, now }: SceneInput,
): null | Painter {
  if (now - display.tempoAt < TEMPO_SECONDS) return paintTempo;
  const scrolls = !display.beat?.playing && !calm;
  return scrolls && now < nameEndsAt(kit) ? paintKitName : null;
}

function pickPainter(scene: LedScene, input: SceneInput): Painter {
  const { calm, display, lastInputAt, now } = input;
  const { kit, write } = display;
  if (write?.doneAt === null) return paintWrite;
  if (write && now - write.doneAt < DONE_SECONDS) return paintDone;

  const news = kit ? pickKitNews(kit, input) : null;
  if (news) return news;
  if (display.snakeSince !== null && !kit) return paintSnake;
  if (isQuiet(input) && !calm && now - lastInputAt > LIFE_AFTER_SECONDS) {
    return paintLife;
  }
  if (kit) return paintKit;
  if (scene.levels.some((level) => level > 0.02)) return paintLevels;
  return isNewYear(input.date) && !calm ? paintFireworks : paintDrift;
}

function seedLife(beat: LedBeat | null): Uint8Array {
  const cells = new Uint8Array(LED_COLS * LED_ROWS);
  beat?.steps.forEach((steps, voice) => {
    steps.forEach((velocity, step) => {
      if (velocity === 0) return;
      // Two rows for each step, or nothing would have neighbors to live by
      for (const row of [voice + 1, voice + 2]) {
        cells[row * LED_COLS + step + 6] = voice + 1;
      }
    });
  });
  return cells;
}

function stepLevel(beat: LedBeat | null, voice: number, step: number): number {
  const velocity = beat?.steps[voice]?.[step] ?? 0;
  const isNow = beat?.playing && beat.step === step;
  if (velocity > 0) return isNow ? 1 : 0.3 + (velocity / 127) * 0.5;
  return isNow ? 0.28 : 0.08;
}

const SLOW_PAINTERS = new Set<Painter>([paintDrift, paintKit, paintLife]);

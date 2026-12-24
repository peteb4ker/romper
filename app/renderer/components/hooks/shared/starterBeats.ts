import { NUM_STEPS, NUM_VOICES } from "./stepPatternConstants";
import { STRENGTH_VELOCITY } from "./stepStrength";

/** The parts of a starter beat, in the order voices without a name get them */
const PARTS = ["kick", "snare", "hat", "perc"] as const;
export interface StarterBeat {
  id: string;
  name: string;
  /** One bar per part: x normal, X hard, o soft, . off */
  parts: Partial<Record<Part, string>>;
}

type Part = (typeof PARTS)[number];

export const STARTER_BEATS: StarterBeat[] = [
  {
    id: "four-on-the-floor",
    name: "Four on the floor",
    parts: {
      hat: "..xo..xo..xo..xo",
      kick: "X...X...X...X...",
      perc: ".......o......o.",
      snare: "....x.......x...",
    },
  },
  {
    id: "backbeat",
    name: "Backbeat",
    parts: {
      hat: "x.o.x.oox.o.x.oo",
      kick: "X.......x.x.....",
      snare: "....X.......X...",
    },
  },
  {
    id: "boom-bap",
    name: "Boom bap",
    parts: {
      hat: "x.x.x.x.x.x.x.x.",
      kick: "X..x......x..x..",
      perc: "...............o",
      snare: "....X..o.o..X...",
    },
  },
  {
    id: "breakbeat",
    name: "Breakbeat",
    parts: {
      hat: "x.x.x.x.x.x.x.x.",
      kick: "X.X.......xx....",
      snare: "....X..o.o..X..o",
    },
  },
  {
    id: "electro",
    name: "Electro",
    parts: {
      hat: "x.xxx.xxx.xxx.xx",
      kick: "X.....x...x.....",
      perc: "..........o..o..",
      snare: "....X.......X...",
    },
  },
  {
    id: "half-time",
    name: "Half-time",
    parts: {
      hat: "x.oox.oox.oox.oo",
      kick: "X.....x.........",
      perc: "..............o.",
      snare: "........X.......",
    },
  },
];

const PART_NAMES: [Part, RegExp][] = [
  ["kick", /\b(kick|bd|bass drum)/i],
  ["snare", /\b(snare|sd|clap|rim)/i],
  ["hat", /(\bhh\b|hat|\bride|cymbal)/i],
];

/**
 * Lay a starter beat out on a kit's voices. Voices whose names say what they
 * are take their part; the rest take the parts left over, in order. A
 * stereo pair's second voice plays with its first, so it gets none.
 */
export function layOutStarterBeat(
  beat: StarterBeat,
  voiceNames: Record<number, null | string | undefined>,
  stereoSecondaries: ReadonlySet<number>,
): number[][] {
  const pattern = Array.from({ length: NUM_VOICES }, () =>
    new Array<number>(NUM_STEPS).fill(0),
  );
  const free = pattern
    .map((_, i) => i + 1)
    .filter((voice) => !stereoSecondaries.has(voice));
  const voiceOf = new Map<Part, number>();
  for (const [part, name] of PART_NAMES) {
    const at = free.findIndex((voice) => name.test(voiceNames[voice] ?? ""));
    if (at !== -1) voiceOf.set(part, free.splice(at, 1)[0]);
  }
  for (const part of PARTS) {
    if (voiceOf.has(part)) continue;
    const voice = free.shift();
    if (voice !== undefined) voiceOf.set(part, voice);
  }
  for (const [part, voice] of voiceOf) {
    pattern[voice - 1] = Array.from(beat.parts[part] ?? "", velocityOf);
    if (pattern[voice - 1].length === 0) {
      pattern[voice - 1] = new Array<number>(NUM_STEPS).fill(0);
    }
  }
  return pattern;
}

function velocityOf(mark: string): number {
  if (mark === "X") return STRENGTH_VELOCITY.hard;
  if (mark === "x") return STRENGTH_VELOCITY.normal;
  return mark === "o" ? STRENGTH_VELOCITY.soft : 0;
}

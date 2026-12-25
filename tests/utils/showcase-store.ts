/**
 * A made-up library for the website's screenshots: enough banks, kits and
 * samples to look lived in, with sounds computed here, so nothing needs a
 * licence and anyone can capture them.
 */
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import {
  type Beat,
  blip,
  createBeatStore,
  hat,
  kick,
  snare,
  type Sound,
} from "./beat-store";
import { type E2ETestEnvironment } from "./e2e-fixture-extractor";

type Part = [kind: keyof typeof KINDS, samples: number];

const loop =
  (seed: number): Sound =>
  (t) =>
    kick(50, 9)(t % 0.43) * 0.8 + snare(200, 16, seed)(t % 0.86) * 0.25;

const vox = (i: number): Sound => {
  const tone = blip(220 + i * 20, 5);
  return (t) => tone(t) * (0.6 + 0.4 * Math.sin(t * 40));
};

/** Each kind of voice: its nth sample's length in seconds, and its sound */
const KINDS = {
  Clap: (i: number) => [
    0.3 + (i % 3) * 0.1,
    snare(320 + i * 12, 10 + (i % 4) * 5, 13 + i * 2),
  ],
  "Closed HH": (i: number) => [
    0.1 + (i % 3) * 0.03,
    hat(35 + (i % 5) * 9, 7 + i * 2),
  ],
  FX: (i: number) => [0.8, blip(140 + i * 37, 4 + (i % 3))],
  Kick: (i: number) => [
    0.3 + (i % 4) * 0.12,
    kick(42 + (i % 6) * 6, 6 + (i % 5) * 3),
  ],
  Loop: (i: number) => [1.7, loop(5 + i)],
  "Open HH": (i: number) => [
    0.4 + (i % 3) * 0.12,
    hat(6 + (i % 4) * 2, 11 + i * 2),
  ],
  Perc: (i: number) => [0.18, blip(620 + i * 60, 26)],
  Ride: (i: number) => [0.9, hat(3 + (i % 3), 29 + i * 2)],
  Rim: (i: number) => [0.15, snare(400 + i * 30, 26, 19 + i * 2)],
  Snare: (i: number) => [
    0.2 + (i % 4) * 0.08,
    snare(180 + (i % 7) * 22, 11 + (i % 5) * 4, 3 + i * 2),
  ],
  Synth: (i: number) => [0.7, blip(110 + i * 27, 3 + (i % 4))],
  Tom: (i: number) => [0.5, kick(80 + (i % 6) * 14, 7 + (i % 3) * 2)],
  Vox: (i: number) => [0.5, vox(i)],
} satisfies Record<string, (i: number) => [seconds: number, sound: Sound]>;

/** What the samples of a kind are called, in turn; others just count */
const STYLES: Partial<Record<keyof typeof KINDS, string[]>> = {
  Kick: ["Deep", "Punch", "Dusty", "Tight", "Sub", "Drive"],
  Snare: ["Crack", "Ghost", "Room", "Tape", "Brush", "Fat"],
};

const DRUMS: Part[] = [
  ["Kick", 6],
  ["Snare", 6],
  ["Closed HH", 12],
  ["Open HH", 6],
];
const TOMS: Part[] = [
  ["Tom", 6],
  ["Tom", 6],
  ["Ride", 6],
  ["FX", 6],
];
const LOOPS: Part[] = Array.from({ length: 4 }, () => ["Loop", 1]);

const BANKS = { A: "Night bus", B: "Tape works", C: "Crate one", D: "Studio" };

const KITS: Beat[] = [
  kit("A0", "Dusty starter", 92, [
    ["Kick", 9],
    ["Snare", 7],
    ["Closed HH", 12],
    ["Open HH", 5],
  ]),
  kit("A1", "Techno", 128, TOMS),
  kit("A2", "", 120, DRUMS),
  kit("A3", "", 120, TOMS),
  kit("A4", "", 120, [
    ["Snare", 6],
    ["Snare", 6],
    ["Rim", 6],
    ["Snare", 6],
  ]),
  kit("A5", "", 120, [
    ["Kick", 12],
    ["Snare", 9],
    ["Closed HH", 10],
    ["Open HH", 5],
  ]),
  kit("A6", "Rides", 120, [
    ["Tom", 12],
    ["Tom", 12],
    ["Ride", 6],
    ["Rim", 12],
  ]),
  kit("A7", "House beat", 124, [
    ["Kick", 1],
    ["Clap", 1],
    ["Closed HH", 1],
    ["Perc", 3],
  ]),
  kit("B0", "Long loops", 140, LOOPS),
  kit("B1", "", 140, [
    ["Kick", 1],
    ["Snare", 1],
    ["Loop", 1],
    ["Loop", 1],
  ]),
  kit("B2", "", 140, LOOPS),
  kit("B3", "Tape garage", 132, [
    ["Kick", 4],
    ["Snare", 4],
    ["Perc", 8],
    ["Vox", 6],
  ]),
  kit("B4", "", 140, LOOPS),
  kit("B5", "Warehouse", 128, [
    ["Kick", 6],
    ["Clap", 5],
    ["Open HH", 4],
    ["Synth", 3],
  ]),
  kit("C0", "Boom bap", 88, DRUMS),
  kit("C1", "", 88, DRUMS),
  kit("C2", "Dusty loops", 88, LOOPS),
  kit("C3", "", 88, [
    ["Kick", 12],
    ["Snare", 12],
    ["Closed HH", 12],
    ["Open HH", 12],
  ]),
  kit("D0", "Voices", 100, [
    ["Vox", 8],
    ["Vox", 8],
    ["FX", 4],
    ["Synth", 6],
  ]),
  kit("F0", "", 120, DRUMS),
  kit("J0", "", 120, TOMS),
];
const LOCKED = ["A1", "A2", "A3", "A4", "B0", "B1", "B2", "B4", "C1", "C3"];
const FAVORITES = ["A0", "A6", "B5", "C0", "C2"];
const MODIFIED = ["A7", "B3"];

export async function createShowcaseStore(): Promise<E2ETestEnvironment> {
  const env = await createBeatStore(KITS, (_voice, name) => `${name}.wav`);
  const db = new DatabaseSync(
    path.join(env.localStorePath, ".romperdb", "romper.sqlite"),
  );
  const set = (change: string, kits: string[]) => {
    const statement = db.prepare(`UPDATE kits SET ${change} WHERE name = ?`);
    for (const name of kits) statement.run(name);
  };
  try {
    set("editable = 0", LOCKED);
    set("is_favorite = 1", FAVORITES);
    set("modified_since_sync = 1", MODIFIED);
    db.exec("UPDATE kits SET alias = NULL WHERE alias = ''");
    const nameBank = db.prepare(
      "INSERT INTO banks (letter, artist) VALUES (?, ?) ON CONFLICT(letter) DO UPDATE SET artist = excluded.artist",
    );
    for (const bank of Object.entries(BANKS)) nameBank.run(...bank);
  } finally {
    db.close();
  }
  return env;
}

function kit(name: string, alias: string, bpm: number, parts: Part[]): Beat {
  return {
    alias,
    bpm,
    name,
    order: "AAAB",
    patterns: {
      a: [
        "h-----n---n-----",
        "----h--s-s--h---",
        "n-s-n-s-n-s-n-s-",
        "--------------n-",
      ],
      b: [
        "h-----n---n--n--",
        "----h--s-s--h-nh",
        "n-s-n-s-n-s-----",
        "------n---n---n-",
      ],
    },
    swing: 57,
    voices: parts.map(([kind, count], v) => ({
      level: [100, 92, 70, 60][v],
      mode: ["first", "velocity", "round-robin", "random"][v],
      name: kind,
      samples: Object.fromEntries(
        Array.from({ length: count }, (_, i) => {
          const [seconds, sound] = KINDS[kind](i);
          return [sampleName(kind, i), { seconds, sound }];
        }),
      ),
    })),
  };
}

function sampleName(kind: keyof typeof KINDS, i: number): string {
  const styles = STYLES[kind];
  const style = styles ? ` ${styles[Math.floor(i / 2) % styles.length]}` : "";
  return `${kind}${style} ${String(i + 1).padStart(2, "0")}`;
}

export { removeBeatStore as removeShowcaseStore } from "./beat-store";

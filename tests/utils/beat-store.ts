/**
 * A local store with three playable kits and beats for each, for the manual's
 * sequencer screenshots and the specs that step between kits while the
 * sequencer plays. Built from the standard e2e fixture:
 *
 * - A0 ("Dusty break"): sequences A and B, played AAAB, with several samples
 *   on each voice.
 * - B1 ("Warehouse") and B2 ("Tape garage"): sequence A only, at other tempos.
 *
 * The sounds are computed here, so nothing needs a licence.
 */
import fs from "fs-extra";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "./e2e-fixture-extractor";

const MIGRATIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../electron/main/db/migrations",
);
const SAMPLE_RATE = 44100;

export interface Beat {
  alias: string;
  bpm: number;
  name: string;
  order: string;
  patterns: { a: Row[]; b?: Row[] };
  swing: number;
  voices: Voice[];
}

export type Sound = (t: number) => number;

/** 16 characters: "-" off, "s" soft, "n" normal, "h" hard */
type Row = string;

interface Voice {
  level: number;
  mode: string;
  name: string;
  samples: Record<string, { seconds: number; sound: Sound }>;
}

const VELOCITY: Record<string, number> = { "-": 0, h: 127, n: 84, s: 40 };

export function blip(pitch: number, decay: number): Sound {
  return (t) =>
    Math.sign(Math.sin(2 * Math.PI * pitch * t)) * 0.5 * Math.exp(-t * decay);
}

export function hat(decay: number, seed: number): Sound {
  const next = noise(seed);
  let last = 0;
  return (t) => {
    const value = next();
    const bright = (value - last) / 2;
    last = value;
    return bright * Math.exp(-t * decay);
  };
}

export function kick(low: number, decay: number): Sound {
  return (t) =>
    Math.sin(2 * Math.PI * (low * t + 6 * (1 - Math.exp(-t * 30)))) *
    Math.exp(-t * decay);
}

export function snare(tone: number, decay: number, seed: number): Sound {
  const next = noise(seed);
  return (t) =>
    (0.7 * next() + 0.4 * Math.sin(2 * Math.PI * tone * t)) *
    Math.exp(-t * decay);
}

/** Noise that's the same on every run */
function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 1073741824 - 1;
  };
}

const BEATS: Beat[] = [
  {
    alias: "Dusty break",
    bpm: 92,
    name: "A0",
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
    voices: [
      {
        level: 100,
        mode: "first",
        name: "Kick",
        samples: {
          "Kick Boom": { seconds: 0.7, sound: kick(42, 6) },
          "Kick Dusty": { seconds: 0.45, sound: kick(55, 10) },
          "Kick Tight": { seconds: 0.25, sound: kick(70, 20) },
        },
      },
      {
        level: 92,
        mode: "velocity",
        name: "Snare",
        samples: {
          "Snare Crack": { seconds: 0.35, sound: snare(190, 14, 5) },
          "Snare Ghost": { seconds: 0.2, sound: snare(210, 28, 3) },
        },
      },
      {
        level: 70,
        mode: "round-robin",
        name: "Hats",
        samples: {
          "Hat Closed 1": { seconds: 0.12, sound: hat(50, 7) },
          "Hat Closed 2": { seconds: 0.1, sound: hat(65, 9) },
          "Hat Open": { seconds: 0.4, sound: hat(10, 11) },
        },
      },
      {
        level: 60,
        mode: "random",
        name: "Perc",
        samples: {
          "Block High": { seconds: 0.15, sound: blip(900, 30) },
          "Block Low": { seconds: 0.18, sound: blip(620, 26) },
        },
      },
    ],
  },
  {
    alias: "Warehouse",
    bpm: 128,
    name: "B1",
    order: "A",
    patterns: {
      a: [
        "h---h---h---h---",
        "----n-------n--s",
        "--n---n---n---n-",
        "---n--n----n--n-",
      ],
    },
    swing: 50,
    voices: [
      {
        level: 100,
        mode: "first",
        name: "Kick",
        samples: { "Kick 909": { seconds: 0.5, sound: kick(50, 9) } },
      },
      {
        level: 85,
        mode: "first",
        name: "Clap",
        samples: { "Clap Room": { seconds: 0.4, sound: snare(320, 12, 13) } },
      },
      {
        level: 75,
        mode: "first",
        name: "Hats",
        samples: { "Hat 909 Open": { seconds: 0.3, sound: hat(14, 17) } },
      },
      {
        level: 65,
        mode: "first",
        name: "Stab",
        samples: { "Stab Minor": { seconds: 0.35, sound: blip(233, 9) } },
      },
    ],
  },
  {
    alias: "Tape garage",
    bpm: 132,
    name: "B2",
    order: "A",
    patterns: {
      a: [
        "h---------n-----",
        "----h-------h---",
        "--n-s-n---n-s-nn",
        "-----n-----n----",
      ],
    },
    swing: 62,
    voices: [
      {
        level: 100,
        mode: "first",
        name: "Kick",
        samples: { "Kick Wood": { seconds: 0.35, sound: kick(62, 14) } },
      },
      {
        level: 90,
        mode: "first",
        name: "Snare",
        samples: { "Snare Rim": { seconds: 0.2, sound: snare(400, 24, 19) } },
      },
      {
        level: 72,
        mode: "first",
        name: "Shaker",
        samples: { "Shaker Tape": { seconds: 0.15, sound: hat(32, 23) } },
      },
      {
        level: 68,
        mode: "first",
        name: "Vox",
        samples: { "Vox Chop": { seconds: 0.3, sound: blip(330, 11) } },
      },
    ],
  },
];

/** The kits of the store, in the order Next Kit steps through them */
export const BEAT_KITS = BEATS.map(({ name }) => name);

/** A bar of the first kit's beat as one WAV, for the slicer to cut up */
export function breakLoop(): Buffer {
  const [{ patterns, voices }] = BEATS;
  const step = 60 / 92 / 4;
  const mix = new Float32Array(Math.round(step * 16 * SAMPLE_RATE));
  patterns.a.slice(0, 3).forEach((row, v) => {
    const { seconds, sound } = Object.values(voices[v].samples)[0];
    [...row].forEach((letter, s) => {
      const from = Math.round(s * step * SAMPLE_RATE);
      const gain = (VELOCITY[letter] / 127) * [0.8, 0.6, 0.4][v];
      for (let i = 0; gain > 0 && i < seconds * SAMPLE_RATE; i++) {
        if (from + i < mix.length)
          mix[from + i] += sound(i / SAMPLE_RATE) * gain;
      }
    });
  });
  return toWav(mix);
}

/** A store with `beats` as its kits; `fileOf` names a voice's sample files */
export async function createBeatStore(
  beats: Beat[] = BEATS,
  fileOf = (voice: number, name: string) => `${voice}_${name}.wav`,
): Promise<E2ETestEnvironment> {
  const env = await extractE2EFixture();
  const store = env.localStorePath;
  const db = new DatabaseSync(path.join(store, ".romperdb", "romper.sqlite"));
  try {
    await migrate(db);
    for (const beat of beats) {
      await fs.emptyDir(path.join(store, beat.name));
      db.prepare("DELETE FROM samples WHERE kit_name = ?").run(beat.name);
      db.prepare("DELETE FROM voices WHERE kit_name = ?").run(beat.name);
      db.prepare(
        "INSERT OR IGNORE INTO kits (name, bank_letter, editable, modified_since_sync) VALUES (?, ?, 1, 0)",
      ).run(beat.name, beat.name[0]);
      db.prepare(
        "UPDATE kits SET alias = ?, bpm = ?, editable = 1, sequence_order = ?, step_pattern = ?, step_pattern_b = ?, swing = ? WHERE name = ?",
      ).run(
        beat.alias,
        beat.bpm,
        beat.order,
        toPattern(beat.patterns.a),
        beat.patterns.b ? toPattern(beat.patterns.b) : null,
        beat.swing,
        beat.name,
      );
      await addVoices(db, store, beat, fileOf);
    }
  } finally {
    db.close();
  }
  return env;
}

/**
 * Bring the fixture's database up to date, as the app does on opening it: the
 * fixture is older than swing and sequence B, which the beats set.
 */
export async function migrate(db: DatabaseSync): Promise<void> {
  const { entries } = await fs.readJson(
    path.join(MIGRATIONS, "meta", "_journal.json"),
  );
  const { latest } = db
    .prepare("SELECT max(created_at) AS latest FROM __drizzle_migrations")
    .get() as { latest: number };
  for (const { tag, when } of entries as { tag: string; when: number }[]) {
    if (when <= latest) continue;
    db.exec(await fs.readFile(path.join(MIGRATIONS, `${tag}.sql`), "utf8"));
    db.prepare(
      "INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?)",
    ).run(tag, when);
  }
}

async function addVoices(
  db: DatabaseSync,
  store: string,
  beat: Beat,
  fileOf: (voice: number, name: string) => string,
) {
  for (const [v, voice] of beat.voices.entries()) {
    db.prepare(
      "INSERT INTO voices (kit_name, voice_number, voice_alias, voice_volume, sample_mode) VALUES (?, ?, ?, ?, ?)",
    ).run(beat.name, v + 1, voice.name, voice.level, voice.mode);
    const samples = Object.entries(voice.samples);
    for (const [slot, [name, { seconds, sound }]] of samples.entries()) {
      const filename = fileOf(v + 1, name);
      const file = path.join(store, beat.name, filename);
      const length = Math.round(seconds * SAMPLE_RATE);
      await fs.writeFile(
        file,
        toWav(Float32Array.from({ length }, (_, i) => sound(i / SAMPLE_RATE))),
      );
      db.prepare(
        "INSERT INTO samples (kit_name, filename, voice_number, slot_number, source_path) VALUES (?, ?, ?, ?, ?)",
      ).run(beat.name, filename, v + 1, slot, file);
    }
  }
}

function toPattern(rows: Row[]): string {
  return JSON.stringify(
    rows.map((row) => [...row].map((letter) => VELOCITY[letter])),
  );
}

/** A 16-bit mono WAV, as the Rample plays */
function toWav(samples: Float32Array): Buffer {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => {
    const clipped = Math.max(-1, Math.min(1, value * 0.9));
    wav.writeInt16LE(Math.round(clipped * 32767), 44 + i * 2);
  });
  return wav;
}

export { cleanupE2EFixture as removeBeatStore };

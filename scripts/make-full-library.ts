/**
 * Make a made-up library as big as the Rample can hold, to try a feature at
 * full size: every kit from A0 to Z99, with generated tones.
 *
 *   npm run library:full -- <new folder> [--samples <1-48 a kit>]
 *   ROMPER_LOCAL_PATH=<that folder> npm run dev
 *
 * 12 samples a kit unless you say otherwise. Half the kits are editable.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";

import { migrate } from "../tests/utils/beat-store";
import {
  cleanupE2EFixture,
  extractE2EFixture,
} from "../tests/utils/e2e-fixture-extractor";
import { encodeTestWav, sine } from "../tests/validation/support/wav";

const BANKS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const VOICES = ["Kick", "Snare", "Hat", "Perc"];

/** Short tones that differ in pitch and length, so in size too */
const TONES = Array.from({ length: 40 }, (_, i) =>
  encodeTestWav([sine(80 + i * 20, 0.05 + i * 0.002, 44100, 0.5)], {
    bitDepth: 16,
    encoding: "pcm",
    sampleRate: 44100,
  }),
);

function addKits(db: DatabaseSync, library: string, perKit: number) {
  const addKit = db.prepare(
    "INSERT INTO kits (name, bank_letter, alias, editable) VALUES (?, ?, ?, ?)",
  );
  const addVoice = db.prepare(
    "INSERT INTO voices (kit_name, voice_number, voice_alias) VALUES (?, ?, ?)",
  );
  const addSample = db.prepare(
    "INSERT INTO samples (kit_name, voice_number, slot_number, filename, source_path) VALUES (?, ?, ?, ?, ?)",
  );
  for (let n = 0; n < BANKS.length * 100; n++) {
    const bank = BANKS[Math.floor(n / 100)];
    const kit = `${bank}${n % 100}`;
    addKit.run(kit, bank, `Kit ${n + 1}`, n % 2);
    for (const [v, voice] of VOICES.entries()) {
      addVoice.run(kit, v + 1, voice);
    }
    fs.mkdirSync(path.join(library, kit));
    for (let s = 0; s < perKit; s++) {
      const voice = s % 4;
      const slot = Math.floor(s / 4);
      const name = `${voice + 1} ${VOICES[voice]} ${slot + 1}.wav`;
      const file = path.join(library, kit, name);
      fs.writeFileSync(file, TONES[(n * 7 + s) % TONES.length]);
      addSample.run(kit, voice + 1, slot, name, file);
    }
  }
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { samples: { default: "12", type: "string" } },
});
const perKit = Number(values.samples);
if (
  positionals.length !== 1 ||
  !Number.isInteger(perKit) ||
  perKit < 1 ||
  perKit > 48
) {
  throw new Error(
    "Usage: npm run library:full -- <new folder> [--samples <1-48>]",
  );
}
const library = path.resolve(positionals[0]);
if (fs.existsSync(library)) {
  throw new Error(`${library} already exists. Choose a new folder.`);
}

const fixture = await extractE2EFixture();
try {
  fs.mkdirSync(library, { recursive: true });
  fs.cpSync(
    path.join(fixture.localStorePath, ".romperdb"),
    path.join(library, ".romperdb"),
    { recursive: true },
  );
} finally {
  await cleanupE2EFixture(fixture);
}
const db = new DatabaseSync(path.join(library, ".romperdb", "romper.sqlite"));
try {
  await migrate(db);
  db.exec("BEGIN; DELETE FROM samples; DELETE FROM voices; DELETE FROM kits;");
  for (const letter of BANKS) {
    db.prepare("INSERT OR IGNORE INTO banks (letter) VALUES (?)").run(letter);
  }
  addKits(db, library, perKit);
  db.exec("COMMIT");
} finally {
  db.close();
}
console.log(`Made a full library in ${library}`);

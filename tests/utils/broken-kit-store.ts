/**
 * A local store with deliberately broken kits (#537), for the e2e specs and
 * the manual's screenshots. Built from the standard e2e fixture:
 *
 * - A0 ("Drums"): its snare's file is gone, so it's labelled "File not
 *   found" and skipped at write, but the kit isn't quarantined.
 * - B1 ("Percussion"): its kick's file isn't a WAV any more, so it's
 *   labelled "Can't be read" and the kit is quarantined.
 *
 * Nothing is known about the fixture's files until Romper checks them,
 * which it does when a kit opens.
 *
 * It also has a copy of the card's `_save` folder with settings the Rample
 * saved for A0, for the kit editor's "Settings stored on the Rample" section (#800).
 */
import fs from "fs-extra";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { migrate } from "./beat-store";
import {
  cleanupE2EFixture,
  type E2ETestEnvironment,
  extractE2EFixture,
} from "./e2e-fixture-extractor";
import { seedRampleSaveCopy } from "./rample-save-copy";

export const MISSING_FILE_KIT = "A0";
export const UNREADABLE_FILE_KIT = "B1";

export async function createBrokenKitStore(
  options: {
    /**
     * Move A0's snare into this folder (outside the store) instead of
     * deleting it, for "Find missing files…" to find (#823)
     */
    moveSnareTo?: string;
  } = {},
): Promise<E2ETestEnvironment> {
  const env = await extractE2EFixture();
  const store = env.localStorePath;
  const snare = path.join(store, MISSING_FILE_KIT, "2_snare.wav");
  if (options.moveSnareTo) {
    await fs.move(snare, path.join(options.moveSnareTo, "2_snare.wav"));
  } else {
    await fs.remove(snare);
  }
  await fs.writeFile(
    path.join(store, UNREADABLE_FILE_KIT, "1_kick.wav"),
    "not a wav file",
  );

  // Names, so the screenshots read like a real library
  const db = new DatabaseSync(path.join(store, ".romperdb", "romper.sqlite"));
  try {
    const alias = db.prepare("UPDATE kits SET alias = ? WHERE name = ?");
    alias.run("Drums", MISSING_FILE_KIT);
    alias.run("Percussion", UNREADABLE_FILE_KIT);
    const voice = db.prepare(
      "UPDATE voices SET voice_alias = ? WHERE voice_number = ?",
    );
    voice.run("Kick", 1);
    voice.run("Snare", 2);
  } finally {
    db.close();
  }
  await seedRampleSaveCopy(store, { [MISSING_FILE_KIT]: {} });
  return env;
}

/**
 * A local store the background store check finds two kinds of problem in
 * (#824), for the manual's screenshots of the badge, the status bar item and
 * the "Library check" dialog. Built from the standard e2e fixture:
 *
 * - A0 ("Drums"): its snare's file is gone, so the check finds it missing.
 * - B1 ("Percussion"): read-only, as an imported kit is, with a WAV dropped
 *   into its folder that the kit doesn't hold.
 */
export async function createLibraryCheckStore(): Promise<E2ETestEnvironment> {
  const env = await extractE2EFixture();
  const store = env.localStorePath;
  const wav = await fs.readFile(
    path.join(store, MISSING_FILE_KIT, "1_kick.wav"),
  );
  await fs.remove(path.join(store, MISSING_FILE_KIT, "2_snare.wav"));
  await fs.writeFile(
    path.join(store, UNREADABLE_FILE_KIT, "4_dropped.wav"),
    wav,
  );

  const db = new DatabaseSync(path.join(store, ".romperdb", "romper.sqlite"));
  try {
    db.prepare("UPDATE kits SET editable = ? WHERE name = ?").run(
      0,
      UNREADABLE_FILE_KIT,
    );
    const alias = db.prepare("UPDATE kits SET alias = ? WHERE name = ?");
    alias.run("Drums", MISSING_FILE_KIT);
    alias.run("Percussion", UNREADABLE_FILE_KIT);
  } finally {
    db.close();
  }
  return env;
}

/**
 * A local store whose two kits lost samples when a folder was reorganized,
 * for "Find all missing files…". The files are now in `samples`, a folder
 * outside the store:
 *
 * - Each kit's snare is in a folder named after its kit, so it's a clear
 *   match, though the two files are alike.
 * - A0's kick is there twice, so the user has to choose.
 * - B1's rim shot is gone.
 */
export async function createMovedSamplesStore(
  samples: string,
): Promise<E2ETestEnvironment> {
  const env = await extractE2EFixture();
  const store = env.localStorePath;
  const kits = [MISSING_FILE_KIT, UNREADABLE_FILE_KIT];
  const db = new DatabaseSync(path.join(store, ".romperdb", "romper.sqlite"));
  try {
    // The fixture is older than the size column
    await migrate(db);
    db.prepare("UPDATE kits SET editable = 0").run();
    const alias = db.prepare("UPDATE kits SET alias = ? WHERE name = ?");
    alias.run("Drums", MISSING_FILE_KIT);
    alias.run("Percussion", UNREADABLE_FILE_KIT);
    // As a check made before the files moved recorded them
    const recordSize = db.prepare(
      "UPDATE samples SET source_size = ? WHERE kit_name = ? AND filename = ?",
    );
    for (const kit of kits) {
      for (const name of ["1_kick.wav", "2_snare.wav"]) {
        const { size } = await fs.stat(path.join(store, kit, name));
        recordSize.run(size, kit, name);
      }
      await fs.move(
        path.join(store, kit, "2_snare.wav"),
        path.join(samples, kit, "2_snare.wav"),
      );
    }
    const kick = path.join(store, MISSING_FILE_KIT, "1_kick.wav");
    await fs.copy(kick, path.join(samples, "Kicks", "1_kick.wav"));
    await fs.move(kick, path.join(samples, "Old kicks", "1_kick.wav"));
    db.prepare(
      "UPDATE samples SET filename = '1_rim.wav', source_path = replace(source_path, '1_kick.wav', '1_rim.wav') WHERE kit_name = ? AND filename = '1_kick.wav'",
    ).run(UNREADABLE_FILE_KIT);
    await fs.remove(path.join(store, UNREADABLE_FILE_KIT, "1_kick.wav"));
  } finally {
    db.close();
  }
  return env;
}

export { cleanupE2EFixture as removeBrokenKitStore };

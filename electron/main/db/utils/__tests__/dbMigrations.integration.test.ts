import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  DB_FILENAME,
  getMigrationsPath,
  PRE_UPGRADE_BACKUP_SUFFIX,
  repairMigrationHistory,
} from "../dbMigrations.js";
import {
  clearMigrationCache,
  closeAllDbConnections,
  createRomperDbFile,
  ensureDatabaseMigrations,
} from "../dbUtilities.js";

// Upgrading an older library ran the 0008/0009 history repair's
// ALTER statements outside a transaction, then Drizzle's migrations in a
// transaction of their own, so an interruption could leave a library half
// upgraded. These tests build a library at every schema version a user could
// have, by replaying the historical migrations, and upgrade it.

const MIGRATIONS = path.resolve(__dirname, "../../migrations");

interface JournalEntry {
  breakpoints: boolean;
  idx: number;
  tag: string;
  version: string;
  when: number;
}

const journal = JSON.parse(
  fs.readFileSync(path.join(MIGRATIONS, "meta", "_journal.json"), "utf8"),
) as { dialect: string; entries: JournalEntry[]; version: string };

/**
 * 0008_ordinary_mastermind, as released in c556b95a and deleted in 24f89f4.
 * Libraries that applied it are what the history repair exists for.
 */
const LEGACY_0008: { entry: JournalEntry; sql: string } = {
  entry: {
    breakpoints: true,
    idx: 8,
    tag: "0008_ordinary_mastermind",
    version: "6",
    when: 1755833824990,
  },
  sql: "ALTER TABLE `samples` ADD `wav_bit_depth` integer;--> statement-breakpoint\nALTER TABLE `samples` ADD `wav_channels` integer;",
};

const hashOf = (tag: string) =>
  crypto
    .createHash("sha256")
    .update(fs.readFileSync(path.join(MIGRATIONS, `${tag}.sql`)).toString())
    .digest("hex");

/** Each version a library could be at: the tags it has applied, in order */
function historicalVersions(): { name: string; tags: string[] }[] {
  const tags = journal.entries.map((e) => e.tag);
  const upTo = (i: number) => tags.slice(0, i + 1);
  const versions = tags.map((tag, i) => ({ name: tag, tags: upTo(i) }));
  const before0009 = tags.indexOf("0009_purple_zaladane");
  versions.splice(before0009, 0, {
    name: `${LEGACY_0008.entry.tag} (deleted)`,
    tags: [...upTo(before0009 - 1), LEGACY_0008.entry.tag],
  });
  return versions;
}

let tempDir: string;

// The migrations folders and the current schema are the same for every test,
// so they're made once per file. Building them per test made each test write
// dozens of files and two whole libraries before it started, and on Windows
// that setup alone came close to the hook timeout (#635).
let sharedDir: string;
const migrationsFolders = new Map<string, string>();

/** Make recording one migration fail, as a crash at that point would */
function failWhenRecording(dbDir: string, tag: string) {
  withLibrary(dbDir, (sqlite) =>
    sqlite.exec(`
      CREATE TRIGGER simulated_failure BEFORE INSERT ON __drizzle_migrations
      WHEN NEW.hash = '${hashOf(tag)}'
      BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;
    `),
  );
}

function historyOf(dbDir: string): { created_at: number; hash: string }[] {
  const sqlite = new BetterSqlite3(path.join(dbDir, DB_FILENAME), {
    readonly: true,
  });
  try {
    return sqlite
      .prepare(
        "SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at, hash",
      )
      .all() as { created_at: number; hash: string }[];
  } finally {
    sqlite.close();
  }
}

/**
 * A library at a historical version, made the way that release made it,
 * holding one kit with a named voice and a sample
 */
function libraryAt(tags: string[]): string {
  const dbDir = fs.mkdtempSync(path.join(tempDir, "library-"));
  const sqlite = new BetterSqlite3(path.join(dbDir, DB_FILENAME));
  try {
    const firstTag = tags.slice(0, 1);
    migrate(drizzle(sqlite), {
      migrationsFolder: migrationsFolderFor(firstTag),
    });
    // Columns every version has, so the same rows fit them all
    sqlite.exec(`
      INSERT INTO kits (name, alias) VALUES ('A0', 'Drums');
      INSERT INTO voices (kit_name, voice_number, voice_alias)
        VALUES ('A0', 1, 'Kick'), ('A0', 2, NULL), ('A0', 3, NULL), ('A0', 4, NULL);
      INSERT INTO samples (kit_name, filename, voice_number, slot_number, source_path)
        VALUES ('A0', 'kick.wav', 1, 0, '/samples/kick.wav');
    `);
    migrate(drizzle(sqlite), { migrationsFolder: migrationsFolderFor(tags) });
  } finally {
    sqlite.close();
  }
  return dbDir;
}

/**
 * A migrations folder holding just these migrations, as a release shipped.
 * Tests only read it, so each set of migrations is written once per file.
 */
function migrationsFolderFor(tags: string[]): string {
  const key = tags.join("\n");
  let folder = migrationsFolders.get(key);
  if (!folder) {
    folder = writeMigrationsFolder(tags);
    migrationsFolders.set(key, folder);
  }
  return folder;
}

/** Tables, columns and indexes, comparable between two databases */
function schemaOf(dbDir: string) {
  const sqlite = new BetterSqlite3(path.join(dbDir, DB_FILENAME), {
    readonly: true,
  });
  try {
    const tables = (
      sqlite
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '__drizzle_migrations' ORDER BY name",
        )
        .all() as { name: string }[]
    ).map((t) => t.name);
    return Object.fromEntries(
      tables.map((table) => [
        table,
        {
          columns: sqlite.prepare(`PRAGMA table_info(${table})`).all(),
          indexes: (
            sqlite.prepare(`PRAGMA index_list(${table})`).all() as {
              name: string;
              unique: number;
            }[]
          )
            .map((index) => ({
              columns: (
                sqlite.prepare(`PRAGMA index_info(${index.name})`).all() as {
                  name: string;
                }[]
              ).map((c) => c.name),
              name: index.name,
              unique: index.unique,
            }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        },
      ]),
    );
  } finally {
    sqlite.close();
  }
}

function stopFailing(dbDir: string) {
  withLibrary(dbDir, (sqlite) => sqlite.exec("DROP TRIGGER simulated_failure"));
}

function upgrade(dbDir: string) {
  clearMigrationCache();
  return ensureDatabaseMigrations(dbDir);
}

function withLibrary<T>(
  dbDir: string,
  fn: (sqlite: BetterSqlite3.Database) => T,
) {
  const sqlite = new BetterSqlite3(path.join(dbDir, DB_FILENAME));
  try {
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function writeMigrationsFolder(tags: string[]): string {
  const folder = fs.mkdtempSync(path.join(sharedDir, "migrations-"));
  fs.mkdirSync(path.join(folder, "meta"));
  const entries = tags.map((tag, idx) => {
    if (tag === LEGACY_0008.entry.tag) {
      fs.writeFileSync(path.join(folder, `${tag}.sql`), LEGACY_0008.sql);
      return { ...LEGACY_0008.entry, idx };
    }
    fs.copyFileSync(
      path.join(MIGRATIONS, `${tag}.sql`),
      path.join(folder, `${tag}.sql`),
    );
    return { ...journal.entries.find((e) => e.tag === tag)!, idx };
  });
  fs.writeFileSync(
    path.join(folder, "meta", "_journal.json"),
    JSON.stringify({ ...journal, entries }),
  );
  return folder;
}

const CURRENT = journal.entries.map((e) => e.tag);
const LEGACY = historicalVersions().find((v) =>
  v.tags.includes(LEGACY_0008.entry.tag),
)!.tags;

describe("[Q-02] Upgrading a library is all or nothing", () => {
  let currentSchema: ReturnType<typeof schemaOf>;

  beforeAll(() => {
    sharedDir = fs.mkdtempSync(
      path.join(os.tmpdir(), "romper-upgrade-shared-"),
    );
    tempDir = sharedDir;
    currentSchema = schemaOf(libraryAt(CURRENT));
  });

  afterAll(() => {
    closeAllDbConnections();
    fs.rmSync(sharedDir, { force: true, recursive: true });
    migrationsFolders.clear();
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "romper-upgrade-"));
  });

  afterEach(() => {
    // Windows can't delete a database file that's still open
    closeAllDbConnections();
    fs.rmSync(tempDir, { force: true, recursive: true });
  });

  it("uses the migrations that ship with the code", () => {
    expect(getMigrationsPath()).toBe(MIGRATIONS);
  });

  describe.each(historicalVersions())("from $name", ({ tags }) => {
    it("upgrades to the current schema and keeps the library's kits", () => {
      const dbDir = libraryAt(tags);

      expect(upgrade(dbDir)).toEqual({ data: true, success: true });

      expect(schemaOf(dbDir)).toEqual(currentSchema);
      const recorded = new Set(historyOf(dbDir).map((m) => m.hash));
      for (const tag of CURRENT) expect(recorded.has(hashOf(tag))).toBe(true);
      withLibrary(dbDir, (sqlite) => {
        expect(
          sqlite.prepare("SELECT name, alias, bank_letter FROM kits").all(),
        ).toEqual([{ alias: "Drums", bank_letter: "A", name: "A0" }]);
        expect(
          sqlite
            .prepare(
              "SELECT voice_number, voice_alias, stereo_mode FROM voices ORDER BY voice_number",
            )
            .all(),
        ).toEqual([
          { stereo_mode: 0, voice_alias: "Kick", voice_number: 1 },
          { stereo_mode: 0, voice_alias: null, voice_number: 2 },
          { stereo_mode: 0, voice_alias: null, voice_number: 3 },
          { stereo_mode: 0, voice_alias: null, voice_number: 4 },
        ]);
        expect(
          sqlite.prepare("SELECT filename, gain_db FROM samples").all(),
        ).toEqual([{ filename: "kick.wav", gain_db: 0 }]);
      });
    });

    it("changes nothing when upgraded again", () => {
      const dbDir = libraryAt(tags);
      upgrade(dbDir);
      const history = historyOf(dbDir);

      expect(upgrade(dbDir).success).toBe(true);

      expect(historyOf(dbDir)).toEqual(history);
      expect(schemaOf(dbDir)).toEqual(currentSchema);
    });
  });

  // #537: an existing link was made by hand (only the link button linked
  // before), so it's recorded as the user's choice and never relabelled
  describe("[UC-28] recording existing links as the user's choice (#537)", () => {
    it("marks linked voices as linked by hand, and leaves the rest unset", () => {
      const dbDir = libraryAt(
        CURRENT.slice(0, CURRENT.indexOf("0014_stereo_choice_source_status")),
      );
      withLibrary(dbDir, (sqlite) =>
        sqlite.exec(
          "UPDATE voices SET stereo_mode = 1 WHERE kit_name = 'A0' AND voice_number = 1",
        ),
      );

      expect(upgrade(dbDir).success).toBe(true);

      withLibrary(dbDir, (sqlite) => {
        expect(
          sqlite
            .prepare(
              "SELECT voice_number, stereo_mode, stereo_choice FROM voices ORDER BY voice_number",
            )
            .all(),
        ).toEqual([
          { stereo_choice: "stereo", stereo_mode: 1, voice_number: 1 },
          { stereo_choice: null, stereo_mode: 0, voice_number: 2 },
          { stereo_choice: null, stereo_mode: 0, voice_number: 3 },
          { stereo_choice: null, stereo_mode: 0, voice_number: 4 },
        ]);
      });
    });

    it("marks samples with WAV metadata as readable, and leaves the rest unset", () => {
      const dbDir = libraryAt(
        CURRENT.slice(0, CURRENT.indexOf("0014_stereo_choice_source_status")),
      );
      withLibrary(dbDir, (sqlite) =>
        sqlite.exec(`
          INSERT INTO samples (kit_name, filename, voice_number, slot_number, source_path, wav_channels)
            VALUES ('A0', 'snare.wav', 1, 1, '/samples/snare.wav', 2);
        `),
      );

      expect(upgrade(dbDir).success).toBe(true);

      withLibrary(dbDir, (sqlite) => {
        expect(
          sqlite
            .prepare(
              "SELECT filename, source_status FROM samples ORDER BY slot_number",
            )
            .all(),
        ).toEqual([
          { filename: "kick.wav", source_status: null },
          { filename: "snare.wav", source_status: "readable" },
        ]);
      });
    });
  });

  // #793: a sample's file size and modification time are stored with its
  // format, so a changed file is read again. Existing rows have neither,
  // which counts as unknown: the next kit-open check or scan reads them once
  describe("[UC-34] [Q-08] recording each sample file's size and time (#793)", () => {
    it("adds the columns, empty, and keeps the samples' format details", () => {
      const dbDir = libraryAt(
        CURRENT.slice(0, CURRENT.indexOf("0017_source_file_stat")),
      );
      withLibrary(dbDir, (sqlite) =>
        sqlite.exec(`
          UPDATE samples SET source_status = 'readable', wav_channels = 2,
            wav_bit_depth = 24, wav_sample_rate = 48000, wav_format_tag = 3;
        `),
      );

      expect(upgrade(dbDir).success).toBe(true);

      withLibrary(dbDir, (sqlite) => {
        expect(
          sqlite
            .prepare(
              `SELECT filename, source_status, wav_channels, wav_bit_depth,
                 wav_sample_rate, wav_format_tag, source_size, source_mtime_ms
               FROM samples`,
            )
            .all(),
        ).toEqual([
          {
            filename: "kick.wav",
            source_mtime_ms: null,
            source_size: null,
            source_status: "readable",
            wav_bit_depth: 24,
            wav_channels: 2,
            wav_format_tag: 3,
            wav_sample_rate: 48000,
          },
        ]);
      });
    });
  });

  // A sample's length is stored with its format, so preparing a write needn't
  // read the file again. Existing rows have none, so they're read once more
  describe("[UC-34] [Q-01] recording each sample file's length", () => {
    it("adds the column, empty, and keeps the rest of the sample", () => {
      const dbDir = libraryAt(
        CURRENT.slice(0, CURRENT.indexOf("0021_sample_frames")),
      );
      const details = "filename, source_path, gain_db, wav_channels";
      const before = withLibrary(dbDir, (sqlite) =>
        sqlite.prepare(`SELECT ${details} FROM samples`).all(),
      );

      expect(upgrade(dbDir).success).toBe(true);

      withLibrary(dbDir, (sqlite) => {
        expect(sqlite.prepare(`SELECT ${details} FROM samples`).all()).toEqual(
          before,
        );
        expect(sqlite.prepare("SELECT wav_frames FROM samples").all()).toEqual([
          { wav_frames: null },
        ]);
      });
    });
  });

  // The sequencer saved every step it turned on as 127 until steps had a
  // strength, so those become normal steps
  describe("[UC-30] step strength and swing", () => {
    it("makes existing steps normal, keeps other velocities, and adds no swing", () => {
      const dbDir = libraryAt(
        CURRENT.slice(0, CURRENT.indexOf("0018_sequencer_swing_strength")),
      );
      const row = [127, 0, 12, 64, ...new Array<number>(12).fill(0)];
      withLibrary(dbDir, (sqlite) =>
        sqlite
          .prepare("UPDATE kits SET step_pattern = ?")
          .run(JSON.stringify([row, row, row, row])),
      );

      expect(upgrade(dbDir).success).toBe(true);

      withLibrary(dbDir, (sqlite) => {
        const kit = sqlite
          .prepare("SELECT step_pattern, swing FROM kits")
          .get() as { step_pattern: string; swing: number };
        const upgraded = [84, ...row.slice(1)];
        expect(JSON.parse(kit.step_pattern)).toEqual([
          upgraded,
          upgraded,
          upgraded,
          upgraded,
        ]);
        expect(kit.swing).toBe(50);
      });
    });
  });

  // Two sequences and a play order took over from per-step loop conditions
  describe("[UC-31] loop conditions become sequences A and B", () => {
    const BEFORE_0019 = CURRENT.slice(0, CURRENT.indexOf("0019_sequences_a_b"));
    type Hits = Record<number, null | string>;
    const stepsAt = (...steps: number[]) =>
      Array.from({ length: 4 }, (_, voice) =>
        Array.from({ length: 16 }, (_, step) =>
          voice === 1 && steps.includes(step) ? 40 + step : 0,
        ),
      );
    const conditionsFor = (hits: Hits) =>
      Array.from({ length: 4 }, (_, voice) =>
        Array.from({ length: 16 }, (_, step) =>
          voice === 1 ? (hits[step] ?? null) : null,
        ),
      );
    /** Upgrades a kit whose voice 2 has these steps and conditions */
    const upgradeKit = (steps: null | string, conditions: null | string) => {
      const dbDir = libraryAt(BEFORE_0019);
      withLibrary(dbDir, (sqlite) =>
        sqlite
          .prepare("UPDATE kits SET step_pattern = ?, trigger_conditions = ?")
          .run(steps, conditions),
      );
      expect(upgrade(dbDir).error).toBeUndefined();
      return withLibrary(dbDir, (sqlite) =>
        sqlite.prepare("SELECT * FROM kits").get(),
      ) as Record<string, null | number | string>;
    };

    it.each<[string, Hits, number[], number[], string, number]>([
      [
        "1:2 and 2:2",
        { 0: null, 1: "1:2", 2: "2:2" },
        [0, 1],
        [0, 2],
        "ABAB",
        0,
      ],
      ["1:4 and 3:4", { 0: null, 1: "1:4", 2: "3:4" }, [0, 1], [0], "AAAB", 1],
      ["1:4 alone", { 0: null, 7: "1:4" }, [0], [0, 7], "AAAB", 1],
      ["3:4 alone", { 0: null, 7: "3:4" }, [0], [0, 7], "AAAB", 1],
      ["4:4", { 0: null, 7: "4:4" }, [0], [0, 7], "AAAB", 0],
      ["2:4 alone", { 0: null, 7: "2:4" }, [0], [0, 7], "AAAB", 1],
      [
        "four different loops",
        { 1: "1:4", 2: "2:4", 3: "3:4", 4: "4:4" },
        [1],
        [4],
        "AAAB",
        1,
      ],
    ])("converts %s", (_name, hits, a, b, order, approximated) => {
      const steps = JSON.stringify(stepsAt(...Object.keys(hits).map(Number)));
      const conditions = JSON.stringify(conditionsFor(hits));

      const kit = upgradeKit(steps, conditions);

      expect(JSON.parse(kit.step_pattern as string)).toEqual(stepsAt(...a));
      expect(JSON.parse(kit.step_pattern_b as string)).toEqual(stepsAt(...b));
      expect(kit.sequence_order).toBe(order);
      expect(kit.sequence_was_approximated).toBe(approximated);
      // The original can still be read
      expect(kit.step_pattern_before_ab).toBe(steps);
      expect(kit.trigger_conditions).toBe(conditions);
    });

    it.each([
      ["no conditions", JSON.stringify(stepsAt(0)), null],
      [
        "conditions only on steps that are off",
        JSON.stringify(stepsAt(0)),
        JSON.stringify(conditionsFor({ 5: "1:2" })),
      ],
      ["no steps", null, JSON.stringify(conditionsFor({ 5: "1:2" }))],
      ["steps that aren't JSON", "[[1:2", "[1:2"],
      ["steps that aren't a grid", "[1,2]", JSON.stringify(conditionsFor({}))],
      ["a short grid", "[[84],[84]]", '[["1:2"],["2:2"]]'],
    ])("leaves a kit with %s as it was", (_name, steps, conditions) => {
      const kit = upgradeKit(steps, conditions);
      expect(kit.step_pattern).toBe(steps);
      expect(kit.step_pattern_b).toBeNull();
      expect(kit.step_pattern_before_ab).toBeNull();
      expect(kit.sequence_order).toBe("A");
      expect(kit.sequence_was_approximated).toBe(0);
    });
  });

  // #510: nothing stopped a second row for the same voice before 0015, so
  // the upgrade merges duplicates, keeping the row with the user's settings,
  // and then refuses new ones
  describe("[Q-02] merging duplicate voice rows (#510)", () => {
    const BEFORE_0015 = CURRENT.slice(
      0,
      CURRENT.indexOf("0015_voice_unique_index"),
    );

    const voicesOf = (sqlite: BetterSqlite3.Database) =>
      sqlite
        .prepare(
          "SELECT id, kit_name, voice_number, voice_alias, voice_volume, stereo_mode FROM voices ORDER BY kit_name, voice_number",
        )
        .all();

    it("keeps one row per voice, preferring the one with the user's settings", () => {
      const dbDir = libraryAt(BEFORE_0015);
      const ids = withLibrary(dbDir, (sqlite) => {
        const add = sqlite.prepare(
          "INSERT INTO voices (kit_name, voice_number, voice_alias, voice_volume, stereo_mode) VALUES (?, ?, ?, ?, ?)",
        );
        const idOf = (kit: string, voice: number) =>
          (
            sqlite
              .prepare(
                "SELECT id FROM voices WHERE kit_name = ? AND voice_number = ? ORDER BY id LIMIT 1",
              )
              .get(kit, voice) as { id: number }
          ).id;
        const insert = (
          ...row: [string, number, null | string, number, number]
        ) => Number(add.run(...row).lastInsertRowid);
        sqlite.exec("INSERT INTO kits (name) VALUES ('B1')");
        const b1 = [1, 2, 3, 4].map((voice) =>
          insert("B1", voice, null, 100, 0),
        );
        return {
          // Voice 1 is named "Kick": a later blank copy loses to it
          a0v1: idOf("A0", 1),
          a0v1Blank: insert("A0", 1, null, 100, 0),
          // Voice 2 is blank: a later copy with settings wins
          a0v2Set: insert("A0", 2, null, 60, 1),
          // Voice 3: two blank rows, so the older one stays
          a0v3: idOf("A0", 3),
          a0v3Blank: insert("A0", 3, null, 100, 0),
          // Voice 4: the copy with more settings wins
          a0v4Named: insert("A0", 4, "Bass", 100, 0),
          a0v4NamedQuiet: insert("A0", 4, "Sub", 80, 0),
          b1,
        };
      });

      expect(upgrade(dbDir).success).toBe(true);

      withLibrary(dbDir, (sqlite) => {
        expect(voicesOf(sqlite)).toEqual([
          {
            id: ids.a0v1,
            kit_name: "A0",
            stereo_mode: 0,
            voice_alias: "Kick",
            voice_number: 1,
            voice_volume: 100,
          },
          {
            id: ids.a0v2Set,
            kit_name: "A0",
            stereo_mode: 1,
            voice_alias: null,
            voice_number: 2,
            voice_volume: 60,
          },
          {
            id: ids.a0v3,
            kit_name: "A0",
            stereo_mode: 0,
            voice_alias: null,
            voice_number: 3,
            voice_volume: 100,
          },
          {
            id: ids.a0v4NamedQuiet,
            kit_name: "A0",
            stereo_mode: 0,
            voice_alias: "Sub",
            voice_number: 4,
            voice_volume: 80,
          },
          ...ids.b1.map((id, i) => ({
            id,
            kit_name: "B1",
            stereo_mode: 0,
            voice_alias: null,
            voice_number: i + 1,
            voice_volume: 100,
          })),
        ]);
        expect(sqlite.prepare("SELECT filename FROM samples").all()).toEqual([
          { filename: "kick.wav" },
        ]);
      });
      expect(schemaOf(dbDir).voices.indexes).toContainEqual({
        columns: ["kit_name", "voice_number"],
        name: "unique_voice",
        unique: 1,
      });
    });

    it("refuses a second row for a voice once upgraded", () => {
      const dbDir = libraryAt(BEFORE_0015);
      expect(upgrade(dbDir).success).toBe(true);

      withLibrary(dbDir, (sqlite) => {
        expect(() =>
          sqlite
            .prepare(
              "INSERT INTO voices (kit_name, voice_number) VALUES ('A0', 1)",
            )
            .run(),
        ).toThrow(
          /UNIQUE constraint failed: voices.kit_name, voices.voice_number/,
        );
        expect(
          sqlite
            .prepare("SELECT COUNT(*) AS n FROM voices WHERE kit_name = 'A0'")
            .get(),
        ).toEqual({ n: 4 });
      });
    });
  });

  describe("an upgrade that fails part way", () => {
    it("leaves a library as it was when the history repair fails after adding its columns", () => {
      const dbDir = libraryAt(LEGACY);
      const before = { history: historyOf(dbDir), schema: schemaOf(dbDir) };
      failWhenRecording(dbDir, "0009_purple_zaladane");

      const result = upgrade(dbDir);

      expect(result.success).toBe(false);
      expect(result.error).toContain("simulated failure");
      expect(schemaOf(dbDir)).toEqual(before.schema);
      expect(historyOf(dbDir)).toEqual(before.history);

      // The next launch upgrades it completely
      stopFailing(dbDir);
      expect(upgrade(dbDir).success).toBe(true);
      expect(schemaOf(dbDir)).toEqual(currentSchema);
    });

    it("leaves a library as it was when a later migration fails, repair included", () => {
      const dbDir = libraryAt(LEGACY);
      const before = { history: historyOf(dbDir), schema: schemaOf(dbDir) };
      failWhenRecording(dbDir, "0011_military_mesmero");

      expect(upgrade(dbDir).success).toBe(false);

      expect(schemaOf(dbDir)).toEqual(before.schema);
      expect(historyOf(dbDir)).toEqual(before.history);

      stopFailing(dbDir);
      expect(upgrade(dbDir).success).toBe(true);
      expect(schemaOf(dbDir)).toEqual(currentSchema);
    });

    it("leaves a library as it was when the last migration fails", () => {
      const dbDir = libraryAt(CURRENT.slice(0, -1));
      const before = { history: historyOf(dbDir), schema: schemaOf(dbDir) };
      failWhenRecording(dbDir, CURRENT.at(-1)!);

      expect(upgrade(dbDir).success).toBe(false);

      expect(schemaOf(dbDir)).toEqual(before.schema);
      expect(historyOf(dbDir)).toEqual(before.history);
    });
  });

  describe("the history repair on its own", () => {
    it("adds 0009's missing column and records 0009, once", () => {
      const dbDir = libraryAt(LEGACY);

      withLibrary(dbDir, (sqlite) => {
        repairMigrationHistory(sqlite);
        const afterFirst = historyOf(dbDir).length;
        repairMigrationHistory(sqlite);

        expect(historyOf(dbDir)).toHaveLength(afterFirst);
        expect(
          historyOf(dbDir).some(
            (m) => m.hash === hashOf("0009_purple_zaladane"),
          ),
        ).toBe(true);
        expect(
          (
            sqlite.prepare("PRAGMA table_info(voices)").all() as {
              name: string;
            }[]
          ).filter((c) => c.name === "stereo_mode"),
        ).toHaveLength(1);
      });
    });

    it("rolls its columns back when recording 0009 fails", () => {
      const dbDir = libraryAt(LEGACY);
      const before = schemaOf(dbDir);
      failWhenRecording(dbDir, "0009_purple_zaladane");

      withLibrary(dbDir, (sqlite) => {
        expect(() => repairMigrationHistory(sqlite)).toThrow(
          "simulated failure",
        );
      });

      expect(schemaOf(dbDir)).toEqual(before);
    });
  });

  describe("the copy saved before an upgrade", () => {
    const backupOf = (dbDir: string) =>
      path.join(dbDir, DB_FILENAME + PRE_UPGRADE_BACKUP_SUFFIX);

    it("holds the library as it was before the upgrade", () => {
      const dbDir = libraryAt(LEGACY);
      const before = schemaOf(dbDir);

      expect(upgrade(dbDir).success).toBe(true);

      const backupDir = fs.mkdtempSync(path.join(tempDir, "restored-"));
      fs.copyFileSync(backupOf(dbDir), path.join(backupDir, DB_FILENAME));
      expect(schemaOf(backupDir)).toEqual(before);
      expect(fs.existsSync(`${backupOf(dbDir)}.partial`)).toBe(false);
    });

    it("isn't made for a new store", () => {
      const dbDir = path.join(tempDir, "new-store");

      expect(createRomperDbFile(dbDir).success).toBe(true);

      expect(schemaOf(dbDir)).toEqual(currentSchema);
      expect(fs.existsSync(backupOf(dbDir))).toBe(false);
    });

    it("isn't made when there's nothing to upgrade", () => {
      const dbDir = libraryAt(CURRENT);

      expect(upgrade(dbDir).success).toBe(true);

      expect(fs.existsSync(backupOf(dbDir))).toBe(false);
    });

    it("stops the upgrade when it can't be saved", () => {
      const dbDir = libraryAt(LEGACY);
      const before = { history: historyOf(dbDir), schema: schemaOf(dbDir) };
      // A folder in the copy's place makes saving it fail on every platform
      fs.mkdirSync(path.join(backupOf(dbDir), "occupied"), { recursive: true });

      const result = upgrade(dbDir);

      expect(result.success).toBe(false);
      expect(result.error).toContain("Couldn't save a copy of the database");
      expect(schemaOf(dbDir)).toEqual(before.schema);
      expect(historyOf(dbDir)).toEqual(before.history);
      expect(fs.existsSync(`${backupOf(dbDir)}.partial`)).toBe(false);
    });
  });
});

import * as fs from "node:fs";
import * as path from "node:path";

/**
 * The note setup keeps in a library folder until the library is finished.
 * It names each top-level entry setup makes there, written before the entry
 * is, so a setup that was killed can still be told from a finished library
 * and removed without touching anything else in the folder.
 */
export const SETUP_RECORD_FILE = ".romper-setup.json";

/** Setup would have to write over something that was already in the folder */
export class SetupTargetInUseError extends Error {
  constructor(name: string) {
    super(
      `This folder already holds "${name}", and setup won't write over it. Choose another folder.`,
    );
    this.name = "SetupTargetInUseError";
  }
}

/** The library in `folder` is half built: its setup never finished */
export function hasSetupRecord(folder: string): boolean {
  return fs.existsSync(path.join(folder, SETUP_RECORD_FILE));
}

/** The entries setup made in `folder`, or none if the record can't be read */
export function readSetupRecord(folder: string): string[] {
  try {
    const record: unknown = JSON.parse(
      fs.readFileSync(path.join(folder, SETUP_RECORD_FILE), "utf8"),
    );
    const created = (record as { created?: unknown } | null)?.created;
    return Array.isArray(created) ? created.filter(isEntryName) : [];
  } catch {
    return [];
  }
}

export function removeSetupRecord(folder: string): void {
  fs.rmSync(path.join(folder, SETUP_RECORD_FILE), { force: true });
}

/** Replaced in one step, so a crash leaves the old record or the new one */
export function writeSetupRecord(
  folder: string,
  created: Iterable<string>,
): void {
  const file = path.join(folder, SETUP_RECORD_FILE);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify({ created: [...created] }));
  fs.renameSync(`${file}.tmp`, file);
}

/**
 * A name directly inside the folder. The record is a file anyone could
 * edit, and cleanup deletes what it names, so nothing else is accepted.
 */
function isEntryName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name !== "" &&
    name !== "." &&
    name !== ".." &&
    !/[\\/:]/.test(name)
  );
}

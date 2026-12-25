import * as fs from "node:fs";
import * as path from "node:path";

import { hasSetupRecord } from "./setupRecord.js";

export const NO_LIBRARY_MESSAGE =
  "There's no Romper library in this folder. Choose the folder that holds your kits.";

type FoundLibrary = { error: string } | { folder: string };

/**
 * The library meant by a folder someone picked: that folder, the one around
 * it (they picked a kit folder, or `.romperdb` itself), or the only library
 * directly inside it (they picked Documents, or the drive).
 */
export function findLibrary(picked: string): FoundLibrary {
  if (holdsLibrary(picked)) return { folder: picked };

  const around = path.dirname(picked);
  if (around !== picked && holdsLibrary(around)) return { folder: around };

  const inside = subfolders(picked).filter((name) =>
    holdsLibrary(path.join(picked, name)),
  );
  if (inside.length === 1) return { folder: path.join(picked, inside[0]) };
  if (inside.length > 1) {
    const names = inside.map((name) => `"${name}"`).join(", ");
    return {
      error: `There's more than one Romper library in this folder: ${names}. Choose the one to open.`,
    };
  }
  return { error: NO_LIBRARY_MESSAGE };
}

/** Counts one setup never finished, so opening it can say that */
function holdsLibrary(folder: string): boolean {
  return (
    fs.existsSync(path.join(folder, ".romperdb")) || hasSetupRecord(folder)
  );
}

function subfolders(folder: string): string[] {
  try {
    return fs
      .readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

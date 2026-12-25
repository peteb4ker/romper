import * as schema from "@romper/shared/db/schema.js";
import { isKitName } from "@romper/shared/rampleCardLayout.js";
import { and, eq, sql } from "drizzle-orm";
import * as fs from "node:fs";
import * as path from "node:path";

import { withDb, withDbTransaction } from "../db/romperDbCoreORM.js";
import { logger } from "../utils/logger.js";
import { withCardWatchdog } from "./cardWatchdog.js";

const { samples } = schema;

/** How long one file operation may take before the check gives up */
const OPERATION_TIMEOUT_MS = 5000;

interface Repoint {
  from: string;
  to: string;
}

type SampleFile = Pick<
  schema.Sample,
  "kit_name" | "source_path" | "source_size"
>;

/**
 * Samples setup imports point at files in the library's own kit folders by
 * absolute path, so moving, renaming or restoring the library folder left
 * every one of them "File not found", and a scan then added each file a
 * second time. When a library opens, this points those samples at the same
 * files in the folder's new place.
 */
class MovedStoreService {
  private opened: { done: Promise<void>; path: string } | null = null;

  /**
   * Run once when a library opens; later calls for it wait for the first.
   * It never fails: samples it can't follow stay as they are, and show as
   * missing.
   */
  follow(localStorePath: string, dbDir: string): Promise<void> {
    if (this.opened?.path !== localStorePath) {
      const done = repointMovedSamples(localStorePath, dbDir).then(
        (count) => {
          if (count > 0) {
            logger.log(`[Main] Library moved: ${count} sample files followed`);
          }
        },
        (error: unknown) => {
          console.warn("[Main] Couldn't follow a moved library:", error);
        },
      );
      this.opened = { done, path: localStorePath };
    }
    return this.opened.done;
  }
}

/**
 * Point samples at `<library>/<kit folder>/<file>` when that is where their
 * file went: the old path is gone, and the file in the library has the same
 * kit folder, name and (when it's recorded) size. The samples themselves
 * don't change, so read-only kits are included and no kit is marked as
 * modified. Returns how many it changed.
 */
export async function repointMovedSamples(
  localStorePath: string,
  dbDir: string,
): Promise<number> {
  const inside = path.join(localStorePath, path.sep);
  const rows = withDb(dbDir, (db) =>
    db
      .select({
        kit_name: samples.kit_name,
        source_path: samples.source_path,
        source_size: samples.source_size,
      })
      .from(samples)
      .where(
        sql`substr(${samples.source_path}, 1, ${inside.length}) <> ${inside}`,
      )
      .all(),
  );
  if (!rows.success) throw new Error(rows.error);

  const repoints = await findMoved(localStorePath, rows.data ?? []);
  if (repoints.length === 0) return 0;
  const saved = withDbTransaction(dbDir, (db) => {
    let changed = 0;
    for (const { from, to } of repoints) {
      changed += db
        .update(samples)
        .set({
          source_path: to,
          // Last found missing: not known until it's checked again
          source_status: sql`nullif(${samples.source_status}, 'missing')`,
        })
        .where(
          and(
            eq(samples.source_path, from),
            // Unless a scan has already added the file to the voice, which
            // holds a file once
            sql`not exists (select 1 from samples as other
              where other.kit_name = samples.kit_name
                and other.voice_number = samples.voice_number
                and other.source_path = ${to})`,
          ),
        )
        .run().changes;
    }
    return changed;
  });
  if (!saved.success) throw new Error(saved.error);
  return saved.data ?? 0;
}

/** Which of the files outside the library are in it now, and gone before */
async function findMoved(
  localStorePath: string,
  files: SampleFile[],
): Promise<Repoint[]> {
  const found: Repoint[] = [];
  const seen = new Set<string>();
  for (const { source_path: from, source_size: size } of files) {
    if (seen.has(from)) continue;
    seen.add(from);
    const [folder, name] = kitFolderAndFile(from);
    if (!isKitName(folder)) continue;
    const to = path.join(localStorePath, folder, name);
    const file = await statFile(to); // NOSONAR: one fs operation at a time on purpose
    if (!file || (size !== null && file.size !== size)) continue;
    if ((await statFile(from)) !== null) continue; // NOSONAR: as above
    found.push({ from, to });
  }
  return found;
}

/**
 * The last folder and the file name of a path, which another system may
 * have written: a library can move from Windows to a Mac.
 */
function kitFolderAndFile(filePath: string): [folder: string, name: string] {
  const parts = filePath.split(filePath.includes("/") ? "/" : "\\");
  return [parts.at(-2) ?? "", parts.at(-1) ?? ""];
}

/** A file's stat, or null when it's gone. Anything else throws. */
async function statFile(filePath: string): Promise<fs.Stats | null> {
  try {
    return await withCardWatchdog(
      fs.promises.stat(filePath),
      OPERATION_TIMEOUT_MS,
    );
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw error;
  }
}

export const movedStoreService = new MovedStoreService();

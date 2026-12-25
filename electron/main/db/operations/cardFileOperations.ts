import type { CardFile, DbResult } from "@romper/shared/db/schema.js";

import * as schema from "@romper/shared/db/schema.js";
import { eq, sql } from "drizzle-orm";

import { withDb, withDbTransaction } from "../utils/dbUtilities.js";

const { cardFiles } = schema;

/** Everything recorded about the files on the card */
export function getCardFiles(dbDir: string): DbResult<CardFile[]> {
  return withDb(dbDir, (db) => db.select().from(cardFiles).all());
}

/**
 * Record files a write put on the card, or found there unchanged, and
 * forget the ones at `forget`, in one transaction. Each statement is
 * prepared once: a first write records every sample.
 */
export function updateCardFiles(
  dbDir: string,
  record: readonly CardFile[],
  forget: readonly string[] = [],
): DbResult<void> {
  return withDbTransaction(dbDir, (db) => {
    if (forget.length > 0) {
      const remove = db
        .delete(cardFiles)
        .where(eq(cardFiles.card_path, sql.placeholder("card_path")))
        .prepare();
      for (const card_path of forget) remove.run({ card_path });
    }
    if (record.length === 0) return;
    const save = db
      .insert(cardFiles)
      .values({
        card_mtime_ms: sql.placeholder("card_mtime_ms"),
        card_path: sql.placeholder("card_path"),
        card_size: sql.placeholder("card_size"),
        recipe: sql.placeholder("recipe"),
        source_mtime_ms: sql.placeholder("source_mtime_ms"),
        source_path: sql.placeholder("source_path"),
        source_size: sql.placeholder("source_size"),
      })
      .onConflictDoUpdate({
        set: {
          card_mtime_ms: sql`excluded.card_mtime_ms`,
          card_size: sql`excluded.card_size`,
          recipe: sql`excluded.recipe`,
          source_mtime_ms: sql`excluded.source_mtime_ms`,
          source_path: sql`excluded.source_path`,
          source_size: sql`excluded.source_size`,
        },
        target: cardFiles.card_path,
      })
      .prepare();
    for (const file of record) save.run({ ...file });
  });
}

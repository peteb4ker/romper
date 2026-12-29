import type { DbResult, Sample } from "@romper/shared/db/schema.js";

import * as schema from "@romper/shared/db/schema.js";
import { eq } from "drizzle-orm";

import {
  flagKitModified,
  markKitsAsSyncedTx,
} from "../../../electron/main/db/operations/kitSyncOperations.js";
import { deleteSamplesTx } from "../../../electron/main/db/operations/sampleCrudOperations.js";
import { moveSampleTx } from "../../../electron/main/db/operations/sampleMovement.js";
import {
  withDb,
  withDbTransaction,
} from "../../../electron/main/db/utils/dbUtilities.js";

/**
 * Single edits to a test's store. The app only makes these inside a larger
 * transaction, so each helper opens one around the app's own function.
 */

export function deleteSamples(
  dbDir: string,
  kitName: string,
  filter?: { slotNumber?: number; voiceNumber?: number },
) {
  return withDbTransaction(dbDir, (db) => deleteSamplesTx(db, kitName, filter));
}

export function markKitAsModified(
  dbDir: string,
  kitName: string,
): DbResult<void> {
  return withDb(dbDir, (db) => flagKitModified(db, kitName));
}

export function markKitsAsSynced(
  dbDir: string,
  kitNames: string[],
): DbResult<void> {
  return withDb(dbDir, (db) => markKitsAsSyncedTx(db, kitNames));
}

export function moveSample(
  dbDir: string,
  ...move: Parameters<typeof moveSampleTx> extends [unknown, ...infer Rest]
    ? Rest
    : never
) {
  return withDbTransaction(dbDir, (db) => moveSampleTx(db, ...move));
}

/** Writes columns straight to a sample's row, as no app function does */
export function setSampleColumns(
  dbDir: string,
  sampleId: number,
  columns: Partial<Sample>,
): DbResult<void> {
  return withDb(dbDir, (db) => {
    db.update(schema.samples)
      .set(columns)
      .where(eq(schema.samples.id, sampleId))
      .run();
  });
}

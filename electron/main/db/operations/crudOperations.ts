import type { Bank, DbResult } from "@romper/shared/db/schema.js";

import * as schema from "@romper/shared/db/schema.js";
import { eq } from "drizzle-orm";

import { withDb, withDbTransaction } from "../utils/dbUtilities.js";
import { flagBankKitsModified } from "./kitSyncOperations.js";

// Re-export operations from extracted modules
export {
  addKit,
  addKitTx,
  copyKit,
  deleteKit,
  getKit,
  getKitDeleteSummary,
  getKits,
  getSyncPlanData,
  getSyncPlanDataTx,
  markAllKitsAsSyncedExcept,
  markAllKitsAsSyncedExceptTx,
  markKitAsModified,
  markKitAsSynced,
  markKitsAsSynced,
  markKitsAsSyncedTx,
  toggleKitFavorite,
  updateKit,
} from "./kitCrudOperations.js";

export {
  isKitEditableTx,
  requireEditableKitTx,
  requireKitForMissingSampleRemovalTx,
} from "./kitEditableGuard.js";

export {
  mergeKitScan,
  mergeKitScanTx,
  planKitScanMerge,
  readKitScanInputs,
} from "./kitScanOperations.js";

export { flagKitModified } from "./kitSyncOperations.js";

export {
  type ConfirmedMissingSample,
  putBackMissingSamplesTx,
  readAllMissingSamplesTx,
  readKitSampleTx,
  readMissingSamplesTx,
  removeMissingSamplesTx,
  repointSampleTx,
} from "./missingSampleOperations.js";

export {
  addSample,
  addSampleTx,
  buildDeleteConditions,
  deleteSamples,
  deleteSamplesTx,
  getKitSamples,
  getSamplesToDelete,
  recordSampleHeadersTx,
  requireNoSamplesOnLinkedPartnerTx,
  restoreVoicesTx,
  updateSampleEdits,
  updateSampleGain,
  updateSampleMetadata,
  updateSampleSourceStatusTx,
} from "./sampleCrudOperations.js";

export {
  getKitNamesForCheck,
  type KitRowsToCheck,
  readKitRowsToCheck,
} from "./storeCheckOperations.js";

export {
  linkVoicesAutomaticallyTx,
  updateVoiceAlias,
  updateVoiceSampleMode,
  updateVoiceSliceSettings,
  updateVoiceStereoMode,
  updateVoiceVolume,
} from "./voiceCrudOperations.js";

const { banks } = schema;

/**
 * Get all banks from the database
 */
export function getAllBanks(dbDir: string): DbResult<Bank[]> {
  return withDb(dbDir, (db) => {
    return db.select().from(banks).all();
  });
}

/**
 * Update bank information.
 *
 * A bank's name is written to the card as an RTF file beside its kits, so
 * renaming or clearing it marks every kit in the bank modified.
 * Setup's import of a card's or the factory archive's names passes
 * `source: "scan"`: they already match the card, so it changes nothing the
 * next write would.
 */
export function updateBank(
  dbDir: string,
  bankLetter: string,
  updates: Partial<Bank>,
  { source = "edit" }: { source?: "edit" | "scan" } = {},
): DbResult<void> {
  return withDbTransaction(dbDir, (db) => {
    const updateData: Partial<Bank> = {};

    // Only include allowed fields
    if (updates.artist !== undefined) updateData.artist = updates.artist;
    if (updates.rtf_filename !== undefined)
      updateData.rtf_filename = updates.rtf_filename;
    if (updates.scanned_at !== undefined)
      updateData.scanned_at = updates.scanned_at;

    if (Object.keys(updateData).length === 0) {
      return; // Nothing to update
    }

    const before =
      source === "edit" && updateData.artist !== undefined
        ? db
            .select({ artist: banks.artist })
            .from(banks)
            .where(eq(banks.letter, bankLetter))
            .get()
        : undefined;

    const result = db
      .update(banks)
      .set(updateData)
      .where(eq(banks.letter, bankLetter))
      .run();

    if (result.changes === 0) {
      throw new Error(`Bank '${bankLetter}' not found`);
    }

    if (before && (before.artist || null) !== (updateData.artist || null)) {
      flagBankKitsModified(db, bankLetter);
    }
  });
}

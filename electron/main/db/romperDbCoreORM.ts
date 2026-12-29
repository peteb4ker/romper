// Drizzle ORM implementation - Main entry point
// Core functions now delegate to extracted modules for better organization

// Import and re-export CRUD operations
export {
  addKit,
  addKitTx,
  addSample,
  addSampleTx,
  buildDeleteConditions,
  copyKit,
  deleteKit,
  deleteSamples,
  deleteSamplesTx,
  flagKitModified,
  getAllBanks,
  getKit,
  getKitDeleteSummary,
  getKitNamesForCheck,
  getKits,
  getKitSamples,
  getSamplesToDelete,
  getSyncPlanData,
  getSyncPlanDataTx,
  isKitEditableTx,
  linkVoicesAutomaticallyTx,
  markAllKitsAsSyncedExcept,
  markAllKitsAsSyncedExceptTx,
  markKitAsModified,
  markKitAsSynced,
  markKitsAsSynced,
  markKitsAsSyncedTx,
  mergeKitScan,
  mergeKitScanTx,
  planKitScanMerge,
  putBackMissingSamplesTx,
  readAllMissingSamplesTx,
  readKitRowsToCheck,
  readKitSampleTx,
  readKitScanInputs,
  readMissingSamplesTx,
  recordSampleHeadersTx,
  removeMissingSamplesTx,
  repointSampleTx,
  requireEditableKitTx,
  requireNoSamplesOnLinkedPartnerTx,
  restoreVoicesTx,
  toggleKitFavorite,
  updateBank,
  updateKit,
  updateSampleEdits,
  updateSampleGain,
  updateSampleMetadata,
  updateSampleSourceStatusTx,
  updateVoiceAlias,
  updateVoiceSampleMode,
  updateVoiceSliceSettings,
  updateVoiceStereoMode,
  updateVoiceVolume,
} from "./operations/crudOperations.js";

export type {
  ConfirmedMissingSample,
  KitRowsToCheck,
} from "./operations/crudOperations.js";
export {
  moveSampleBetweenKitsTx,
  moveSampleTx,
} from "./operations/sampleMovement.js";

// Import and re-export database utilities
export { DB_FILENAME } from "./utils/dbUtilities.js";

export {
  clearMigrationCache,
  closeAllDbConnections,
  closeDbConnection,
  createRomperDbFile,
  ensureDatabaseMigrations,
  type RomperDb,
  validateDatabaseSchema,
  withDb,
  withDbTransaction,
} from "./utils/dbUtilities.js";

// Re-export types for convenience
export type {
  DbResult,
  KitWithRelations,
  NewKit,
  NewSample,
  Sample,
} from "@romper/shared/db/schema.js";

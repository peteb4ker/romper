import type {
  DbResult,
  LocalStoreValidationDetailedResult,
} from "@romper/shared/db/schema.js";

import * as fs from "node:fs";

import {
  validateLocalStoreAndDb,
  validateLocalStoreBasic,
} from "../localStoreValidator.js";
import { logger } from "../utils/logger.js";
import {
  CARD_NOT_RESPONDING_SETUP_MESSAGE,
  CardNotRespondingError,
  CardRemovedError,
  withCardWatchdog,
} from "./cardWatchdog.js";
import { findLibrary } from "./findLibrary.js";
import { cardFailureCause } from "./sdCardSafety.js";
import { hasSetupRecord } from "./setupRecord.js";

export const UNFINISHED_SETUP_MESSAGE =
  "Romper didn't finish setting up the library in this folder, so kits are missing from it. To start again, set up a new library in the same folder.";

/**
 * Service for local store validation and management operations
 * Extracted from ipcHandlers.ts and dbIpcHandlers.ts to separate business logic from IPC routing
 */
export class LocalStoreService {
  /**
   * Check if a directory exists and create it if needed
   */
  ensureDirectory(dirPath: string): { error?: string; success: boolean } {
    try {
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }
      return { success: true };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : String(error),
        success: false,
      };
    }
  }

  /**
   * Get local store status with comprehensive validation
   */
  getLocalStoreStatus(
    localStorePath: null | string,
    envPath?: string,
  ): LocalStoreValidationDetailedResult {
    // An empty or blank ROMPER_LOCAL_PATH is unset, as every other reader
    // of it treats it
    const envOverride = envPath?.trim() ? envPath : undefined;
    const isEnvironmentOverride = envOverride !== undefined;

    // Check environment variable first, then fall back to provided path
    const resolvedPath = envOverride ?? localStorePath;

    if (!resolvedPath) {
      return {
        error: "No local store configured",
        hasLocalStore: false,
        isCriticalEnvironmentError: false,
        isEnvironmentOverride,
        isValid: false,
        localStorePath: null,
      };
    }

    // Validate database structure only - file sync issues are warnings, not blocking
    const validationResult = this.validateLocalStoreOpens(resolvedPath);

    // If environment variable is set but invalid, this is a critical error
    // Exception: In test environment, treat as regular invalid local store instead of critical error
    const isTestEnvironment =
      process.env.NODE_ENV === "test" ||
      process.env.ROMPER_TEST_MODE === "true";
    const isCriticalEnvironmentError =
      isEnvironmentOverride && !validationResult.isValid && !isTestEnvironment;

    return {
      error: validationResult.error || validationResult.errorSummary,
      hasLocalStore: true,
      isCriticalEnvironmentError,
      isEnvironmentOverride,
      isValid: validationResult.isValid,
      localStorePath: resolvedPath,
    };
  }

  /**
   * List the files in a folder's root. Setup lists the card's kit folders
   * this way, so the listing is asynchronous and under the card watchdog
   * (#724): a card whose driver stopped responding (#653) fails it with
   * setup's card-not-responding message instead of blocking the main
   * process. `missing` says the folder isn't there: for a card, that it was
   * taken out.
   */
  async listFilesInRoot(
    localStorePath: string,
  ): Promise<{ missing?: boolean } & DbResult<string[]>> {
    try {
      return {
        data: await withCardWatchdog(fs.promises.readdir(localStorePath)),
        success: true,
      };
    } catch (error) {
      if (error instanceof CardNotRespondingError) {
        return { error: CARD_NOT_RESPONDING_SETUP_MESSAGE, success: false };
      }
      const cause = await cardFailureCause(error, localStorePath);
      return {
        error: `Failed to read directory: ${error instanceof Error ? error.message : String(error)}`,
        ...(cause instanceof CardRemovedError ? { missing: true } : {}),
        success: false,
      };
    }
  }

  /**
   * Find and check the library meant by a folder the user picked. `path` is
   * the library's folder, which may be the one around or inside the pick.
   */
  validateExistingLocalStore(selectedPath: string): {
    error: null | string;
    path: null | string;
    success: boolean;
  } {
    logger.log(
      "[LocalStoreService] Validating existing local store:",
      selectedPath,
    );

    const found = findLibrary(selectedPath);
    if ("error" in found) {
      return { error: found.error, path: null, success: false };
    }
    const { folder } = found;

    if (hasSetupRecord(folder)) {
      return { error: UNFINISHED_SETUP_MESSAGE, path: null, success: false };
    }

    // Validate that the selected path contains a .romperdb directory and database schema
    // but don't validate all kits and their files - that's done separately
    const validation = validateLocalStoreAndDb(folder);

    logger.log("[LocalStoreService] Validation result:", {
      error: validation.error,
      errorSummary: validation.errorSummary,
      hasErrors: !!validation.errors,
      isValid: validation.isValid,
    });

    if (validation.isValid) {
      logger.log("[LocalStoreService] ✓ Validation passed");
      return { error: null, path: folder, success: true };
    } else {
      const errorMsg =
        validation.error ||
        validation.errorSummary ||
        "Selected directory does not contain a valid Romper database";
      logger.log("[LocalStoreService] ✗ Validation failed:", errorMsg);
      return {
        error: errorMsg,
        path: null,
        success: false,
      };
    }
  }

  /**
   * Basic validation of local store path (filesystem only)
   */
  validateLocalStoreBasic(
    localStorePath: string,
  ): LocalStoreValidationDetailedResult {
    return validateLocalStoreBasic(localStorePath);
  }

  /**
   * Check that a store opens: its folder, its database file and the
   * database's schema. Sample files aren't read (#813); missing and extra
   * ones are for the store check to find (#769). Try Again asks this when
   * a library can't be opened, as get-local-store-status does, so every refusal
   * carries a reason in `error`.
   */
  validateLocalStoreOpens(
    localStorePath: string,
  ): LocalStoreValidationDetailedResult {
    // Setup can be killed while building where a lost library was
    if (hasSetupRecord(localStorePath)) {
      return { error: UNFINISHED_SETUP_MESSAGE, isValid: false };
    }
    return validateLocalStoreAndDb(localStorePath);
  }
}

// Export singleton instance
export const localStoreService = new LocalStoreService();

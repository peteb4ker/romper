import type { DbResult, KitScanResult } from "@romper/shared/db/schema.js";
import type { RampleSaveBackupResult } from "@romper/shared/rampleSave.js";

import {
  groupSamplesByVoice,
  isValidKit,
} from "@romper/shared/kitUtilsShared.js";
import {
  cardKitFolders,
  parseBankNameFile,
} from "@romper/shared/rampleCardLayout.js";
import * as fs from "node:fs";
import * as path from "node:path";

import {
  addKitTx,
  closeDbConnection,
  createRomperDbFile,
  markKitsAsSyncedTx,
  mergeKitScanTx,
  updateBank,
  withDbTransaction,
} from "../db/romperDbCoreORM.js";
import {
  backupRampleSaveFolder,
  logRampleSaveBackup,
} from "../rample/rampleSaveBackup.js";
import { logger } from "../utils/logger.js";
import { CardNotRespondingError, withCardWatchdog } from "./cardWatchdog.js";
import { bankRtfFileName } from "./rtfFileService.js";
import { readWavMetadata, statFileSync } from "./scanService.js";
import { cardSetupFailure } from "./sdCardSafety.js";
import {
  hasSetupRecord,
  readSetupRecord,
  removeSetupRecord,
  SetupTargetInUseError,
  writeSetupRecord,
} from "./setupRecord.js";

const ROMPER_DB_DIR = ".romperdb";

/** How long quitting waits for a copy to stop before leaving it for later */
const STOP_TIMEOUT_MS = 5000;

export const EXISTING_LOCAL_STORE_MESSAGE =
  'This folder already holds a Romper library. To use it, click "Open an Existing Library". To set up a new one, choose another folder.';

export const TARGET_ON_CARD_MESSAGE =
  "Your library can't go on the card your kits are copied from. Choose a folder on this computer.";

/**
 * Guards the first-run setup wizard's database lifecycle.
 *
 * Setup must never touch a local store it did not create:
 * - a target folder that already holds a store is refused before anything
 *   is written;
 * - the main process records every `.romperdb` directory that setup creates,
 *   and cleanup after a failed setup acts only on those. The renderer passes
 *   a target path, but cannot make main touch a store this process did not
 *   create.
 *
 * Cleanup renames the failed database aside (`.romperdb.failed-<timestamp>`)
 * rather than deleting it, so even a bookkeeping bug cannot destroy data. A
 * retry still starts fresh because `.romperdb` is gone.
 *
 * A setup that never finished (the app quit mid-import, for example after
 * Cancel on first run) is cleaned up on quit, so the next launch can
 * set up the same folder. The wizard marks a setup finished as soon as the
 * store is fully built, before it saves the store as the local store, so a
 * quit after that save fails keeps the store (#616). Saving the store as
 * the local store marks it finished too.
 *
 * Setup can be cancelled: `cancelSetup` aborts the download or
 * extraction in progress, and the wizard stops between steps. Cleanup also
 * removes the kit folders this setup extracted or copied into the target
 * (it refuses to write over an entry that was already there), so a retry
 * starts clean.
 *
 * A setup that was killed can't clean up after itself, so until the library
 * is finished its folder holds a record of what setup made there
 * (`setupRecord.ts`). Such a folder isn't opened as a library, and setting
 * up in it again first removes what the record names.
 */
export class LocalStoreSetupService {
  /**
   * The signal for the setup work running now. `cancelSetup` aborts it;
   * work started afterwards gets a fresh one.
   */
  get setupSignal(): AbortSignal {
    return this.setupAbort.signal;
  }
  /** Copies, extractions and backups running now */
  private readonly activeWork = new Set<Promise<unknown>>();
  private readonly createdDbDirs = new Set<string>();
  /** Target folder → names of the entries this process's setup makes in it */
  private readonly createdEntries = new Map<string, Set<string>>();

  private isQuitting = false;

  private setupAbort = new AbortController();

  /**
   * Keep a copy of the card's `_save` folder in the store this setup is
   * creating (#786, stage 2), as `.romperdb/rample-save/<date-time>-setup/`,
   * byte for byte. The card is only read, asynchronously and under the
   * card watchdog. A copy that fails (a damaged folder, a store that can't
   * be written) is logged and comes back as `status: "failed"`, so setup
   * carries on and its summary says so; a card without `_save` has
   * nothing to copy. A card that stopped responding, or was taken out,
   * stops setup with setup's message for that (#802). The copy
   * goes into the existing `.romperdb` folder and never creates it, so a
   * setup cleaned up while the card was read leaves nothing behind.
   *
   * Refuses any store this process's setup didn't create.
   */
  async backupSetupRampleSave(
    dbDir: string,
    cardPath: string,
  ): Promise<DbResult<RampleSaveBackupResult>> {
    const resolved = path.resolve(dbDir);
    if (!this.createdDbDirs.has(resolved)) {
      return {
        error:
          "Setup can only copy the card's _save folder into the store it is creating",
        success: false,
      };
    }
    const result = await this.whileActive(
      backupRampleSaveFolder({ cardPath, dbDir: resolved, reason: "setup" }),
    );
    logRampleSaveBackup(result, "Setup");
    if (result.status === "failed") {
      const cardFailure = await cardSetupFailure(
        result.cardNotResponding ? new CardNotRespondingError() : result.error,
        cardPath,
      );
      if (cardFailure) return { error: cardFailure, success: false };
    }
    return { data: result, success: true };
  }

  /** Stop the setup download or extraction in progress. */
  cancelSetup(): void {
    this.setupAbort.abort(new SetupCancelledError());
    this.setupAbort = new AbortController();
  }

  /**
   * Move a `.romperdb` created by this process's setup out of the way after
   * the setup failed. Refuses anything setup did not create, and the
   * finished store currently configured as the local store.
   */
  cleanupFailedSetup(
    targetPath: string,
    configuredLocalStorePath?: null | string,
  ): {
    error?: string;
    movedTo?: string;
    removed: boolean;
    removedEntries?: number;
  } {
    const target = path.resolve(targetPath);
    const dbDir = path.join(target, ROMPER_DB_DIR);
    const createdDb = this.createdDbDirs.has(dbDir);
    const entries = this.createdEntries.get(target);

    if (!createdDb && !entries) {
      // Nothing of this setup's to remove: a no-op, not a problem (a setup
      // that failed before writing anything still asks)
      logger.log(
        `[Setup] Nothing to clean up in ${target}: this setup created nothing there`,
      );
      return {
        error:
          "Refusing to clean up a local store that this setup did not create",
        removed: false,
      };
    }

    if (isFinishedLibrary(target, configuredLocalStorePath)) {
      return {
        error: "Refusing to clean up the configured local store",
        removed: false,
      };
    }

    this.createdDbDirs.delete(dbDir);
    this.createdEntries.delete(target);
    // An open database can't be renamed on Windows
    closeDbConnection(dbDir);

    try {
      // Kit folders this setup extracted or copied: they came from the
      // archive or the card, so they can simply be made again
      for (const entry of entries ?? []) {
        fs.rmSync(path.join(target, entry), { force: true, recursive: true });
      }
      const removed = entries ? { removedEntries: entries.size } : {};
      let movedTo: string | undefined;
      if (createdDb && fs.existsSync(dbDir)) {
        movedTo = `${dbDir}.failed-${Date.now()}`;
        fs.renameSync(dbDir, movedTo);
        logger.log(`[Setup] Moved failed setup database aside to ${movedTo}`);
      }
      // Last, so a cleanup that fails can be finished by the next setup
      removeSetupRecord(target);
      return { ...(movedTo && { movedTo }), removed: true, ...removed };
    } catch (error) {
      return {
        error: `Failed to clean up the partial local store: ${error instanceof Error ? error.message : String(error)}`,
        removed: false,
      };
    }
  }

  /**
   * Clean up every store this process's setup created and never finished,
   * except a finished one that is configured. Runs when the app quits. A copy that
   * still hasn't stopped would write after the cleanup, so its folder is
   * left with its record for the next setup to clean up.
   */
  cleanupUnfinishedSetups(configuredLocalStorePath?: null | string): Array<{
    error?: string;
    movedTo?: string;
    removed: boolean;
    targetPath: string;
  }> {
    if (this.activeWork.size > 0) {
      logger.log("[Setup] Still copying; leaving cleanup to the next setup");
      return [];
    }
    const targets = new Set([
      ...[...this.createdDbDirs].map((dbDir) => path.dirname(dbDir)),
      ...this.createdEntries.keys(),
    ]);
    return [...targets]
      .filter(
        (targetPath) =>
          !isFinishedLibrary(targetPath, configuredLocalStorePath),
      )
      .map((targetPath) => ({
        ...this.cleanupFailedSetup(targetPath, configuredLocalStorePath),
        targetPath,
      }));
  }

  /**
   * Create the database for a new local store. Refuses a directory that
   * already holds anything, and records the directory so a failed setup can
   * clean it up.
   */
  createSetupDatabase(dbDir: string): {
    dbPath?: string;
    error?: string;
    success: boolean;
  } {
    const resolved = path.resolve(dbDir);
    if (this.isQuitting) {
      return { error: new SetupCancelledError().message, success: false };
    }
    if (!isEmptyOrMissingDirectory(resolved)) {
      // Whatever is there is not ours; never let a later cleanup touch it
      this.createdDbDirs.delete(resolved);
      return { error: EXISTING_LOCAL_STORE_MESSAGE, success: false };
    }
    // Record before creating so a half-created database is still cleanable
    this.createdDbDirs.add(resolved);
    const target = path.dirname(resolved);
    try {
      writeSetupRecord(target, this.createdEntries.get(target) ?? []);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { error: message, success: false };
    }
    return createRomperDbFile(resolved);
  }

  /**
   * Whether something already in `targetPath` stops setup using it: a local
   * store (an empty `.romperdb` directory holds no data and does not
   * count), or kit folders, which setup would mix its own with.
   */
  hasExistingLocalStore(targetPath: string): {
    error?: string;
    exists: boolean;
  } {
    const target = path.resolve(targetPath);
    if (!isEmptyOrMissingDirectory(path.join(target, ROMPER_DB_DIR))) {
      return { error: EXISTING_LOCAL_STORE_MESSAGE, exists: true };
    }
    const [kit] = cardKitFolders(folderNames(target));
    if (kit) {
      return {
        error: `This folder already holds kit folders, such as ${kit.folder}. Choose another folder, so your library doesn't mix with them.`,
        exists: true,
      };
    }
    return { exists: false };
  }

  /**
   * Import the bank names in `sourcePath` into the store setup is creating:
   * each `<letter> - <name>.rtf` file there (`parseBankNameFile`) names its
   * bank in `banks.artist`, the names' only owner. `sourcePath` is the card
   * setup is copying from (#564), whose files aren't copied into the store
   * (without this, the first write back to the card removed them, as names
   * the store didn't have), or the store itself, where the factory archive
   * was extracted (#567). This is the only time Romper reads these files;
   * afterwards they're only written from `banks.artist`.
   *
   * Saved as a scan (`source: "scan"`), so no kit is flagged as changed:
   * the card already has these names. All the names go in together, or
   * none. Should a folder hold two files for one letter, the first by file
   * name is kept, so the result doesn't depend on the order the folder
   * lists them in.
   *
   * The folder is listed asynchronously, under the card watchdog (#724): a
   * card whose driver stopped responding (#653) fails the import with
   * setup's card-not-responding message instead of blocking the main process,
   * and a card taken out fails it with setup's card-removed message.
   *
   * Refuses any store this process's setup didn't create.
   */
  async importSetupBankNames(
    dbDir: string,
    sourcePath: string,
  ): Promise<DbResult<{ importedBanks: number }>> {
    const resolved = path.resolve(dbDir);
    if (!this.createdDbDirs.has(resolved)) return notThisSetupsBankNames();

    let fileNames: string[];
    try {
      const entries = await withCardWatchdog(
        fs.promises.readdir(sourcePath, { withFileTypes: true }),
      );
      fileNames = entries
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name)
        .sort((a, b) => a.localeCompare(b));
    } catch (error) {
      // The store itself isn't a card that can be taken out
      const isStore = path.resolve(sourcePath) === path.dirname(resolved);
      const cardFailure =
        isStore && !(error instanceof CardNotRespondingError)
          ? undefined
          : await cardSetupFailure(error, sourcePath);
      if (cardFailure) return { error: cardFailure, success: false };
      const message = error instanceof Error ? error.message : String(error);
      return {
        error: `Can't read the bank names in ${sourcePath}: ${message}`,
        success: false,
      };
    }

    // Setup was cleaned up while the folder was listed (the app quit): don't
    // make a database where the store was
    if (!this.createdDbDirs.has(resolved)) return notThisSetupsBankNames();

    const names = new Map<string, string>();
    for (const fileName of fileNames) {
      const bankName = parseBankNameFile(fileName);
      if (bankName && !names.has(bankName.letter)) {
        names.set(bankName.letter, bankName.name);
      }
    }

    const scannedAt = new Date();
    return withDbTransaction(resolved, () => {
      for (const [letter, artist] of names) {
        const updated = updateBank(
          resolved,
          letter,
          {
            artist,
            rtf_filename: bankRtfFileName(letter, artist),
            scanned_at: scannedAt,
          },
          { source: "scan" },
        );
        if (!updated.success) throw new Error(updated.error);
      }
      return { importedBanks: names.size };
    });
  }

  /**
   * Import one kit folder into the store this setup is creating.
   *
   * The kit is added, then its folder is merged the way a rescan merges it
   * (`mergeKitScan`), all in one transaction: up to 12 samples per voice in card
   * order, WAV metadata, voice names inferred from file names, and stereo
   * pairs for voices holding stereo samples where they can be linked
   * (`stereo.autoLinks` says which, #537 stereo rule 2). Files
   * over the 12-per-voice limit come back as `voice_full` skips, which the
   * wizard reports. Like every imported kit, it starts with nothing to
   * write to the card ("modified since sync" off).
   *
   * Refuses any store this process's setup didn't create, and any name
   * that isn't a kit folder name, so the renderer can't point it elsewhere.
   */
  importSetupKit(dbDir: string, kitName: string): DbResult<KitScanResult> {
    const resolved = path.resolve(dbDir);
    if (!this.createdDbDirs.has(resolved)) {
      return {
        error: "Setup can only import kits into the store it is creating",
        success: false,
      };
    }
    if (!isValidKit(kitName)) {
      return { error: `Not a kit folder name: ${kitName}`, success: false };
    }

    const kitPath = path.join(path.dirname(resolved), kitName);
    let wavFiles: string[];
    try {
      wavFiles = fs
        .readdirSync(kitPath)
        .filter((file) => file.toLowerCase().endsWith(".wav"));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        error: `Can't read kit folder ${kitPath}: ${message}`,
        success: false,
      };
    }

    // The kit, its voices and samples go in together, or not at all
    return withDbTransaction(resolved, (db) => {
      addKitTx(db, {
        bank_letter: kitName.charAt(0),
        editable: false,
        name: kitName,
      });
      const merged = mergeKitScanTx(
        db,
        kitName,
        { filesByVoice: groupSamplesByVoice(wavFiles), kitPath },
        { readMetadata: readWavMetadata, statFile: statFileSync },
        // Link stereo voices automatically, by stereo rule 2 (#537)
        { linkStereoVoices: true },
      );
      // The merge flags kits it adds samples to as changed since the last
      // write, which is right for a rescan but not for a fresh import
      markKitsAsSyncedTx(db, [kitName]);
      return merged;
    });
  }

  /**
   * Whether setup has work running or a library it hasn't finished, which
   * quitting now would throw away
   */
  isSetupRunning(): boolean {
    return (
      this.activeWork.size > 0 ||
      this.createdDbDirs.size > 0 ||
      this.createdEntries.size > 0
    );
  }

  /**
   * The store at `targetPath` is fully built (or already the local store):
   * its setup finished, so nothing may clean it up any more (#616).
   */
  markSetupComplete(targetPath: string): void {
    const target = path.resolve(targetPath);
    try {
      removeSetupRecord(target);
    } catch (error) {
      // The library is complete either way
      console.warn("[Setup] Couldn't remove setup's record:", error);
    }
    this.forget(target);
  }

  /**
   * Remove what a setup that was killed left in `targetPath`, so setup can
   * start there again. Only acts on a folder holding setup's record, and
   * never on a finished store that is configured.
   */
  removeInterruptedSetup(
    targetPath: string,
    configuredLocalStorePath?: null | string,
  ): { error?: string } {
    const target = path.resolve(targetPath);
    if (!hasSetupRecord(target)) return {};
    logger.log(`[Setup] Removing an unfinished setup from ${target}`);
    this.createdDbDirs.add(path.join(target, ROMPER_DB_DIR));
    this.createdEntries.set(target, new Set(readSetupRecord(target)));
    const { error } = this.cleanupFailedSetup(target, configuredLocalStorePath);
    if (error) this.forget(target);
    return { error };
  }

  /**
   * Stop setup because the app is quitting: abort what's running, refuse
   * anything new, and wait for it to stop, so the cleanup that follows
   * removes everything. Gives up after `timeoutMs` (a card that stopped
   * responding).
   */
  async stopForQuit(timeoutMs = STOP_TIMEOUT_MS): Promise<void> {
    this.isQuitting = true;
    this.cancelSetup();
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      Promise.allSettled(this.activeWork),
      new Promise((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
    clearTimeout(timer);
  }

  /**
   * Run setup work that writes into `targetPath` (extracting the archive,
   * copying a kit from the card). The work calls `claim` with the name of
   * each top-level entry before it makes it: a name that's already there is
   * refused, so setup never writes over anyone's files, and the rest are
   * recorded for cleanup, on disk too.
   */
  async trackCreatedEntries<T>(
    targetPath: string,
    work: (
      claim: (name: string) => void,
      signal: AbortSignal,
    ) => Promise<T> | T,
  ): Promise<T> {
    if (this.isQuitting) throw new SetupCancelledError();
    const target = path.resolve(targetPath);
    const { setupSignal } = this;
    return this.whileActive(
      (async () => work((name) => this.claim(target, name), setupSignal))(),
    );
  }

  private claim(target: string, name: string): void {
    const claimed = this.createdEntries.get(target);
    if (claimed?.has(name)) return;
    if (fs.existsSync(path.join(target, name))) {
      throw new SetupTargetInUseError(name);
    }
    const names = new Set(claimed).add(name);
    writeSetupRecord(target, names);
    this.createdEntries.set(target, names);
  }

  private forget(target: string): void {
    this.createdDbDirs.delete(path.join(target, ROMPER_DB_DIR));
    this.createdEntries.delete(target);
  }

  /** Counts `work` as running until it settles */
  private async whileActive<T>(work: Promise<T>): Promise<T> {
    this.activeWork.add(work);
    try {
      return await work;
    } finally {
      this.activeWork.delete(work);
    }
  }
}

/** Setup was cancelled by the user. */
export class SetupCancelledError extends Error {
  constructor() {
    super("Setup cancelled");
    this.name = "SetupCancelledError";
  }
}

/** The folders in `dirPath`; none if it isn't there yet */
function folderNames(dirPath: string): string[] {
  try {
    return fs
      .readdirSync(dirPath, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

// Anything we cannot inspect counts as occupied, so setup refuses it
function isEmptyOrMissingDirectory(dirPath: string): boolean {
  try {
    const stats = fs.lstatSync(dirPath);
    return stats.isDirectory() && fs.readdirSync(dirPath).length === 0;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT";
  }
}

/** importSetupBankNames' refusal of a store this setup isn't creating */
function notThisSetupsBankNames(): DbResult<{ importedBanks: number }> {
  return {
    error: "Setup can only import bank names into the store it is creating",
    success: false,
  };
}

export const localStoreSetupService = new LocalStoreSetupService();

/**
 * Whether `target` is the library Romper opens, and is whole. The saved place
 * of a lost library is kept while a new one is set up, perhaps in the same
 * folder, so being configured doesn't make a half-built library worth keeping.
 */
function isFinishedLibrary(
  target: string,
  configuredLocalStorePath?: null | string,
): boolean {
  return (
    Boolean(configuredLocalStorePath) &&
    path.resolve(configuredLocalStorePath!) === target &&
    !hasSetupRecord(target)
  );
}

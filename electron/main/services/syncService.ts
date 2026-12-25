import type { Bank, DbResult, Sample } from "@romper/shared/db/schema.js";
import type {
  SyncBankSummary,
  SyncChangeSummary,
  SyncOptions,
  SyncOutcome,
  SyncValidationError,
} from "@romper/shared/electronApi.js";
import type { WriteStereoSummary } from "@romper/shared/stereoLinkRules.js";

import {
  CARD_CHANGED_MESSAGE,
  describeReplacesCardSample,
  SAMPLE_ON_CARD_MESSAGE,
  WRITE_IN_PROGRESS_MESSAGE,
} from "@romper/shared/cardMessages.js";
import { cardSampleFileName } from "@romper/shared/rampleCardLayout.js";
import { describeTooShortCount } from "@romper/shared/rampleFormat.js";
import * as fs from "node:fs";
import * as path from "node:path";
import { setImmediate as yieldToEventLoop } from "node:timers/promises";

import type { SyncPlanData } from "../db/operations/kitSyncOperations.js";
import type { SampleHeaderRead } from "../db/operations/wavMetadataFields.js";

import { flushCardFolder } from "../cardFileWrite.js";
import {
  getSyncPlanData,
  getSyncPlanDataTx,
  linkVoicesAutomaticallyTx,
  markAllKitsAsSyncedExceptTx,
  recordSampleHeadersTx,
  updateSampleSourceStatusTx,
  withDbTransaction,
} from "../db/romperDbCoreORM.js";
import {
  backupRampleSaveFolder,
  logRampleSaveBackup,
} from "../rample/rampleSaveBackup.js";
import { ServicePathManager } from "../utils/fileSystemUtils.js";
import { logger } from "../utils/logger.js";
import { CardFileRecords } from "./cardFileRecords.js";
import {
  CARD_NOT_RESPONDING_MESSAGE,
  withCardWatchdog,
} from "./cardWatchdog.js";
import {
  bankRtfFileName,
  isWritableBankName,
  rtfFileService,
} from "./rtfFileService.js";
import {
  type CardContents,
  cardFailureCause,
  cardFileFinder,
  cardPathKey,
  findStaleCardEntries,
  needsTargetConfirmation,
  removeCardEntries,
  unreviewedCardEntries,
  validateSdCardTarget,
} from "./sdCardSafety.js";
import {
  type SyncFileOperation,
  syncFileOperationsService,
  type SyncResults,
} from "./syncFileOperations.js";
import { annotateMonoConversion } from "./syncMonoAnnotation.js";
import { kitsChangedSincePlan } from "./syncPlanChanges.js";
import { syncProgressManager } from "./syncProgressManager.js";
import { syncSampleProcessingService } from "./syncSampleProcessing.js";
import { type PlannedSampleFile, planWriteStereo } from "./syncStereoPlan.js";
import { syncValidationService } from "./syncValidationService.js";

interface SampleFileStatus {
  id: number;
  kit_name: string;
  source_status: "missing" | "unreadable" | null;
}

interface SyncPlan {
  /** The banks the plan was made from; their name files go on the card */
  banks: Bank[];
  /** What the card should hold once this sync has run */
  cardContents: CardContents;
  dbDir: string;
  files: SyncFileOperation[];
  /**
   * What the write found about sample files whose stored status it
   * changes (#537): missing or unreadable, or null (to be read again when
   * the kit opens) for a file last found missing or unreadable that's now
   * fine. Recorded only when the write completes.
   */
  fileStatuses: SampleFileStatus[];
  kitCount: number;
  localStorePath: string;
  /** Quarantined kits, which aren't written (#537 rule 4) */
  quarantinedKits: Set<string>;
  stereo: WriteStereoSummary;
  /** What the plan was made from, to tell which kits were edited since */
  storeData: SyncPlanData;
  validationErrors: SyncValidationError[];
  warnings: string[];
}

/**
 * What planning a sample's file found, as a change to its stored
 * `source_status`, or null when there's nothing to record (#537)
 */
function fileStatusChange(
  sample: Sample,
  errors: SyncValidationError[],
): null | SampleFileStatus {
  let found: SampleFileStatus["source_status"] = null;
  if (errors.some((e) => e.unreadable)) found = "unreadable";
  else if (errors.some((e) => e.type === "missing_file")) found = "missing";
  const stored = sample.source_status;
  if (found) {
    return stored === found
      ? null
      : { id: sample.id, kit_name: sample.kit_name, source_status: found };
  }
  // Fine now, but last found missing or unreadable: read it again on open
  if (
    errors.length === 0 &&
    (stored === "missing" || stored === "unreadable")
  ) {
    return { id: sample.id, kit_name: sample.kit_name, source_status: null };
  }
  return null;
}

/**
 * Samples planned together. Their files are read concurrently, and
 * planning yields to the event loop between batches, so IPC and window
 * events are handled while a large library is planned.
 */
const PLAN_BATCH_SIZE = 16;

/** Headers recorded in one transaction */
const RECORD_BATCH_SIZE = 500;

/**
 * A write `beginKitSync` accepted. Only the write that holds it can run
 * (`startKitSync`) and end it (`endKitSync`) (#886).
 */
export interface KitSyncWrite {
  /** Which write this is, counted from 1 since the app started */
  readonly id: number;
}

class SyncService {
  /** The write in progress, or null when none is (#886) */
  private activeWrite: KitSyncWrite | null = null;
  /** Who to tell when the write in progress ends */
  private readonly idleWaiters: (() => void)[] = [];
  /** How many writes have begun */
  private writesBegun = 0;

  /**
   * Begin a write as soon as it's requested, so Cancel stops it from then
   * on, even before its files are known (#883). The write's IPC handler
   * calls it before it checks the card; `startKitSync` begins one itself
   * when it isn't given one, and ends it however it returns.
   *
   * Only one write runs at a time (#886): while one is in progress this
   * returns null, and the running write and its job are left as they are.
   * Whoever gets a write must end it with `endKitSync`.
   */
  beginKitSync(): KitSyncWrite | null {
    if (this.activeWrite) return null;
    const write: KitSyncWrite = { id: ++this.writesBegun };
    this.activeWrite = write;
    syncProgressManager.beginSyncJob();
    return write;
  }

  /**
   * Cancel the current sync operation
   */
  cancelSync(): void {
    syncProgressManager.cancelCurrentSync();
  }

  /**
   * End a write begun with `beginKitSync`, including one refused before
   * `startKitSync` ran, so the next write can begin. Nothing happens if it
   * has ended already, so a write can't end another's job.
   */
  endKitSync(write: KitSyncWrite): void {
    if (this.activeWrite !== write) return;
    this.activeWrite = null;
    syncProgressManager.finalizeSyncJob();
    for (const resolve of this.idleWaiters.splice(0)) resolve();
  }

  /**
   * Generate a summary of changes needed to sync all kits to SD card
   */
  async generateChangeSummary(
    inMemorySettings: Record<string, unknown>,
    sdCardPath?: string,
  ): Promise<DbResult<SyncChangeSummary>> {
    try {
      const planResult = await this.planSync(
        inMemorySettings,
        sdCardPath || undefined,
      );
      if (!planResult.success || !planResult.data) {
        return { error: planResult.error, success: false };
      }
      const plan = planResult.data;
      const target = await this.reviewTarget(
        inMemorySettings,
        plan.cardContents,
        sdCardPath,
      );
      const fileCount = plan.files.length;
      // Files re-encoded, by why (#576): gain re-encodes count too
      const conversions = { format: 0, gain: 0 };

      // Group the planned files by bank (first character of kit name, A-Z)
      const bankMap = new Map<
        string,
        { fileCount: number; hasConversions: boolean; kitNames: Set<string> }
      >();
      for (const file of plan.files) {
        const bank = file.kitName.charAt(0).toUpperCase();
        const entry = bankMap.get(bank) || {
          fileCount: 0,
          hasConversions: false,
          kitNames: new Set<string>(),
        };
        entry.fileCount++;
        entry.kitNames.add(file.kitName);
        if (file.operation === "convert") {
          entry.hasConversions = true;
          conversions[file.conversion === "gain" ? "gain" : "format"]++;
        }
        bankMap.set(bank, entry);
      }

      const banks: SyncBankSummary[] = [...bankMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([bank, data]) => ({
          bank,
          fileCount: data.fileCount,
          hasConversions: data.hasConversions,
          kitCount: data.kitNames.size,
        }));

      const summary: SyncChangeSummary = {
        banks,
        conversions,
        fileCount,
        kitCount: plan.kitCount,
        stereo: plan.stereo,
        ...target,
        validationErrors: plan.validationErrors,
        warnings: plan.warnings,
      };

      logger.log("[Backend] Generated sync summary:", summary);
      return { data: summary, success: true };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      return {
        error: `Failed to generate sync summary: ${errorMessage}`,
        success: false,
      };
    }
  }

  /** Whether a write is in progress */
  isWriting(): boolean {
    return this.activeWrite !== null;
  }

  /**
   * Write every kit to the SD card. `write` is the write the caller began
   * with `beginKitSync`; without one, this begins and ends its own. A
   * write requested while another is in progress is refused, and the
   * running one carries on (#886).
   */
  async startKitSync(
    inMemorySettings: Record<string, unknown>,
    options: SyncOptions,
    write?: KitSyncWrite,
  ): Promise<DbResult<SyncOutcome>> {
    const accepted = write ?? this.beginKitSync();
    if (!accepted || accepted !== this.activeWrite) {
      return { error: WRITE_IN_PROGRESS_MESSAGE, success: false };
    }
    try {
      return await this.runKitSync(inMemorySettings, options);
    } finally {
      // A write begun here ends here, however it returns
      if (!write) this.endKitSync(accepted);
    }
  }

  /** Resolves once no write is in progress, however the last one ended */
  whenIdle(): Promise<void> {
    if (!this.activeWrite) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  /**
   * Record a completed write in one transaction (#537): the links its plan
   * made automatically (rule 2), whose stereo files are now on the card;
   * the file problems it found (missing, unreadable), so the kit list
   * shows a quarantined kit straight away; and every kit but the ones the
   * write left incomplete marked as synced, including kits with no files
   * to write. A kit edited since the plan was made stays modified, and
   * nothing the write found out about it is recorded: the card has the
   * version before the edit. A failure here fails the write, so the store never
   * claims links or a sync it didn't make.
   */
  private completeWrite(
    {
      dbDir,
      fileStatuses,
      stereo,
      storeData,
    }: Pick<SyncPlan, "dbDir" | "fileStatuses" | "stereo" | "storeData">,
    incompleteKits: string[],
  ): void {
    const byKit = new Map<string, number[]>();
    for (const { kitName, voiceNumber } of stereo.autoLinks) {
      byKit.set(kitName, [...(byKit.get(kitName) ?? []), voiceNumber]);
    }
    const recorded = withDbTransaction(dbDir, (db) => {
      const edited = kitsChangedSincePlan(storeData, getSyncPlanDataTx(db));
      for (const [kitName, voiceNumbers] of byKit) {
        if (edited.has(kitName)) continue;
        linkVoicesAutomaticallyTx(db, kitName, voiceNumbers);
      }
      for (const { id, kit_name, source_status } of fileStatuses) {
        if (edited.has(kit_name)) continue;
        updateSampleSourceStatusTx(db, id, { source_status });
      }
      return markAllKitsAsSyncedExceptTx(db, [
        ...new Set([...edited, ...incompleteKits]),
      ]);
    });
    if (!recorded.success) {
      throw new Error(`Couldn't record the write: ${recorded.error}`);
    }
    logger.log(`Marked ${recorded.data} kits as synced`);
  }

  /**
   * True when the card isn't the one the user reviewed in the summary
   * (#884): it holds something to remove that wasn't listed, or it doesn't
   * look like a Rample card and nobody was asked about that (#897).
   */
  private async differsFromReview(
    options: SyncOptions,
    cardContents: CardContents,
  ): Promise<boolean> {
    if (
      !options.confirmedTarget &&
      (await needsTargetConfirmation(options.sdCardPath))
    ) {
      return true;
    }
    const unreviewed = unreviewedCardEntries(
      await findStaleCardEntries(options.sdCardPath, cardContents),
      options.reviewedRemovals ?? [],
      cardContents,
    );
    if (unreviewed.length === 0) return false;
    logger.log("Card entries the write summary didn't list:", unreviewed);
    return true;
  }

  /**
   * Estimate sync time based on file count, size, and conversion needs
   */
  private estimateSyncTime(totalFiles: number, conversions: number): number {
    // Base time per file (seconds)
    const baseTimePerFile = 0.5;
    // Additional time per conversion
    const timePerConversion = 2;

    return Math.ceil(
      totalFiles * baseTimePerFile + conversions * timePerConversion,
    );
  }

  /**
   * Flush the folders the write changed, so everything it wrote is on the
   * card before it says it's complete (#896). The files are flushed as
   * they're written.
   */
  private async flushCardFolders(
    sdCardPath: string,
    files: readonly SyncFileOperation[],
  ): Promise<void> {
    const folders = new Set(
      files.map((file) => path.dirname(file.destinationPath)),
    );
    for (const folder of [...folders, sdCardPath]) {
      await withCardWatchdog(flushCardFolder(folder)); // NOSONAR: sequential, so the watchdog times each one
    }
  }

  /**
   * Handle sync failure and cleanup. The partial output is removed
   * asynchronously, so a large folder doesn't block the main process
   * (#653).
   */
  private async handleSyncFailure(
    inMemorySettings: Record<string, unknown>,
    _error: unknown,
  ): Promise<void> {
    if (syncProgressManager.getCurrentSyncJob()) {
      console.error("Sync failed, attempting cleanup...");

      try {
        const localStorePath =
          ServicePathManager.getLocalStorePath(inMemorySettings);
        if (localStorePath) {
          const syncOutputDir = path.join(localStorePath, "sync_output");
          await fs.promises.rm(syncOutputDir, {
            force: true,
            recursive: true,
          });
        }
      } catch (cleanupError) {
        console.warn("Failed to cleanup partial sync files:", cleanupError);
      }
    }

    // Cleanup handled by progress manager
  }

  /**
   * When the card is full, remove what the user reviewed for removal now
   * instead of at the end, so the new files fit where the old ones were: a
   * reordered kit's files have new names, and a nearly full card had no
   * room for both. Any other failure, or nothing to remove, frees nothing.
   */
  private async makeRoomOnCard(
    error: unknown,
    options: SyncOptions,
    cardContents: CardContents,
  ): Promise<boolean> {
    if (syncValidationService.categorizeError(error).type !== "disk_space") {
      return false;
    }
    logger.log("The card is full; removing old files before the rest");
    const removed = await this.removeReviewedEntries(
      options.sdCardPath,
      cardContents,
      options.reviewedRemovals ?? [],
    );
    return removed > 0;
  }

  /**
   * What the card holds after a sync: every sample's file in its kit folder
   * and a name file for every named bank. A sample that can't be written
   * keeps its file, so skipping it leaves the card's last copy in place.
   */
  private planCardContents(
    banks: Bank[],
    samples: Sample[],
    warnings: string[],
    quarantinedKits: Set<string>,
    sourceFiles: Iterable<string>,
  ): CardContents {
    const kits = new Map<string, string[]>();
    for (const sample of samples) {
      // A quarantined kit's folder is kept as it is (#537 rule 4)
      if (quarantinedKits.has(sample.kit_name)) continue;
      const fileNames = kits.get(sample.kit_name) ?? [];
      fileNames.push(
        cardSampleFileName(
          sample.voice_number,
          sample.slot_number,
          sample.filename,
        ),
      );
      kits.set(sample.kit_name, fileNames);
    }

    const bankFiles: string[] = [];
    for (const bank of banks) {
      if (!bank.artist) continue;
      if (isWritableBankName(bank.artist)) {
        bankFiles.push(bankRtfFileName(bank.letter, bank.artist));
      } else {
        // A name saved before names were checked can't be a file name
        warnings.push(
          `Bank ${bank.letter}'s name "${bank.artist}" can't be written to the card, so the card won't show it. Rename the bank to fix this.`,
        );
      }
    }

    return { bankFiles, keepKits: quarantinedKits, kits, sourceFiles };
  }

  /**
   * Read every sample's file and plan its copy or conversion, in sample
   * order. A sample can't be written when its own file is on the card, or
   * when it would replace such a file (#885): the write mustn't change a
   * file a sample plays from. `sourcesOnCard` holds those files, as
   * `cardPathKey`s.
   */
  private async planSampleFiles(
    samples: Sample[],
    localStorePath: string,
    sdCardPath?: string,
  ): Promise<{ planned: SyncResults[]; sourcesOnCard: Set<string> }> {
    const findOnCard = sdCardPath ? await cardFileFinder(sdCardPath) : null;
    const planned: SyncResults[] = [];
    // The kit that uses each file on the card
    const usedBy = new Map<string, string>();
    for (let start = 0; start < samples.length; start += PLAN_BATCH_SIZE) {
      const batch = samples.slice(start, start + PLAN_BATCH_SIZE);
      const plans = batch.map(async (sample) => {
        const results = emptySyncResults();
        await syncSampleProcessingService.processSampleForSync(
          sample,
          localStorePath,
          results,
          sdCardPath,
        );
        const missing = results.validationErrors.some(
          (error) => error.type === "missing_file",
        );
        const onCard = missing
          ? null
          : ((await findOnCard?.(sample.source_path)) ?? null);
        if (onCard !== null) {
          usedBy.set(onCard, sample.kit_name);
          refuseFiles(results, SAMPLE_ON_CARD_MESSAGE);
        }
        return results;
      });
      // Batches bound how many files are open at once
      planned.push(...(await Promise.all(plans))); // NOSONAR: batched on purpose
      await yieldToEventLoop(); // NOSONAR: yields between batches on purpose
    }

    if (sdCardPath && usedBy.size > 0) {
      for (const results of planned) {
        const [file] = [...results.filesToCopy, ...results.filesToConvert];
        const kitName =
          file &&
          usedBy.get(
            cardPathKey(path.relative(sdCardPath, file.destinationPath)),
          );
        if (kitName) refuseFiles(results, describeReplacesCardSample(kitName));
      }
    }
    return { planned, sourcesOnCard: new Set(usedBy.keys()) };
  }

  /**
   * Work out which files a sync would write, and which samples it can't
   * write. The summary and the sync share this so they always agree.
   */
  private async planSync(
    inMemorySettings: Record<string, unknown>,
    sdCardPath?: string,
  ): Promise<DbResult<SyncPlan>> {
    const localStorePath =
      ServicePathManager.getLocalStorePath(inMemorySettings);
    if (!localStorePath) {
      return { error: "No local store path configured", success: false };
    }

    const dbDir = ServicePathManager.getDbPath(localStorePath);
    // One load for the whole plan: samples, voices, banks and the kit count
    const loaded = getSyncPlanData(dbDir);
    if (!loaded.success || !loaded.data) {
      return {
        error: `Failed to gather samples: ${loaded.error ?? "no data"}`,
        success: false,
      };
    }
    const { banks, kitCount, samples, voices } = loaded.data;

    const results = emptySyncResults();
    // What reading each sample's file found, in sample order
    const sampleFiles: PlannedSampleFile[] = [];
    const fileStatuses: SampleFileStatus[] = [];
    const { planned, sourcesOnCard } = await this.planSampleFiles(
      samples,
      localStorePath,
      sdCardPath,
    );
    for (const [i, sampleResults] of planned.entries()) {
      const change = fileStatusChange(
        samples[i],
        sampleResults.validationErrors,
      );
      if (change) fileStatuses.push(change);
      sampleFiles.push({
        channels: [
          ...sampleResults.filesToCopy,
          ...sampleResults.filesToConvert,
        ][0]?.channels,
        unreadable: sampleResults.validationErrors.some((e) => e.unreadable),
      });
      results.filesToCopy.push(...sampleResults.filesToCopy);
      results.filesToConvert.push(...sampleResults.filesToConvert);
      results.validationErrors.push(...sampleResults.validationErrors);
      // A file last found missing or unreadable keeps that status until a
      // write completes (`fileStatuses`), so its header isn't recorded yet
      if (!change) results.headersRead.push(...sampleResults.headersRead);
    }
    await this.recordHeadersRead(dbDir, results.headersRead);
    for (const kitName of syncSampleProcessingService.kitsWithoutVoiceOne(
      samples,
    )) {
      results.warnings.push(
        `Kit ${kitName} has no sample on voice 1, so the Rample won't open it`,
      );
    }

    // The stereo rules (#537): automatic links, mixdowns and quarantine.
    // A quarantined kit isn't written and its card folder is kept.
    const stereo = planWriteStereo(samples, sampleFiles, voices);
    const written = (kitName?: string) =>
      !kitName || !stereo.quarantinedKits.has(kitName);
    const cardContents = this.planCardContents(
      banks,
      samples,
      results.warnings,
      stereo.quarantinedKits,
      sourcesOnCard,
    );

    // Decide mono conversion while planning, so the summary shows it too
    const files = [...results.filesToCopy, ...results.filesToConvert].filter(
      (file) => written(file.kitName),
    );
    annotateMonoConversion(files, stereo.effectiveVoices);
    // The manual's minimum length; what the Rample does with a shorter
    // file is unverified, so it's written with a warning (#576)
    const tooShort = describeTooShortCount(
      files.filter((file) => file.tooShort).length,
    );
    if (tooShort) results.warnings.push(tooShort);

    return {
      data: {
        banks,
        cardContents,
        dbDir,
        files,
        fileStatuses,
        kitCount,
        localStorePath,
        quarantinedKits: stereo.quarantinedKits,
        stereo: stereo.summary,
        storeData: loaded.data,
        validationErrors: results.validationErrors.filter((error) =>
          written(error.kitName),
        ),
        warnings: results.warnings,
      },
      success: true,
    };
  }

  /**
   * Keep the headers planning read, so the next plan (the write itself,
   * after its summary) reads only new and changed files. In batches, so a
   * library recorded for the first time doesn't hold the main thread. Not
   * recording them only means reading them again, so it never fails a write.
   */
  private async recordHeadersRead(
    dbDir: string,
    headersRead: readonly SampleHeaderRead[],
  ): Promise<void> {
    for (let i = 0; i < headersRead.length; i += RECORD_BATCH_SIZE) {
      const batch = headersRead.slice(i, i + RECORD_BATCH_SIZE);
      const recorded = withDbTransaction(dbDir, (db) =>
        recordSampleHeadersTx(db, batch),
      );
      if (!recorded.success) {
        console.warn("Couldn't record sample headers:", recorded.error);
        return;
      }
      await yieldToEventLoop(); // NOSONAR: yields between batches on purpose
    }
  }

  /**
   * The write's refusal when it can't use this store and card, or null
   * when it can.
   * Refuses targets that are clearly not an SD card (system root, the home
   * folder or above it, the folder volumes are mounted in, or anything
   * overlapping a local store) before
   * anything is read or written. The saved path is protected too when
   * ROMPER_LOCAL_PATH overrides it.
   */
  private async refuseTarget(
    inMemorySettings: Record<string, unknown>,
    sdCardPath: string,
  ): Promise<DbResult<never> | null> {
    const localStorePath =
      ServicePathManager.getLocalStorePath(inMemorySettings);
    if (!localStorePath) {
      return { error: "No local store path configured", success: false };
    }

    const savedLocalStorePath = inMemorySettings.localStorePath;
    const target = await validateSdCardTarget(sdCardPath, [
      localStorePath,
      typeof savedLocalStorePath === "string" ? savedLocalStorePath : "",
    ]);
    return target.ok ? null : { error: target.reason, success: false };
  }

  /**
   * Delete the Rample content on the card that the store no longer has,
   * stopping between entries if the write is cancelled. Only what the user
   * reviewed goes (#884): anything else that turned up during the write
   * stays, and the next summary lists it. Returns how many went.
   */
  private async removeReviewedEntries(
    sdCardPath: string,
    cardContents: CardContents,
    reviewedRemovals: readonly string[],
    onProgress?: (removed: number, total: number) => void,
  ): Promise<number> {
    const found = await findStaleCardEntries(sdCardPath, cardContents);
    const unreviewed = new Set(
      unreviewedCardEntries(found, reviewedRemovals, cardContents),
    );
    const stale = found.filter((entry) => !unreviewed.has(entry));
    if (stale.length === 0) return 0;
    onProgress?.(0, stale.length);
    const { removed } = await removeCardEntries(sdCardPath, stale, {
      onRemoved: onProgress,
      shouldStop: () =>
        Boolean(syncProgressManager.getCurrentSyncJob()?.cancelled),
    });
    if (removed > 0) {
      logger.log(
        `Removed ${removed} of ${stale.length} stale entries from the SD card:`,
        stale.slice(0, removed),
      );
    }
    return removed;
  }

  /**
   * Remove stale entries once every file is written, reporting each one.
   * The panel counts them: "Removing old kits… 3/40" (#653)
   */
  private async removeStaleEntries(
    sdCardPath: string,
    cardContents: CardContents,
    reviewedRemovals: readonly string[],
  ): Promise<void> {
    let reported = false;
    await this.removeReviewedEntries(
      sdCardPath,
      cardContents,
      reviewedRemovals,
      (count, total) => {
        reported = true;
        syncProgressManager.emitRemovalProgress(count, total);
      },
    );
    // What's left (recording the write) is finishing work again
    if (reported && !syncProgressManager.getCurrentSyncJob()?.cancelled) {
      syncProgressManager.emitFinalizingProgress();
    }
  }

  /**
   * What the summary says about the card itself: whether the write would
   * refuse it or needs a confirmation (#897), and what it would remove
   */
  private async reviewTarget(
    inMemorySettings: Record<string, unknown>,
    cardContents: CardContents,
    sdCardPath?: string,
  ): Promise<
    Pick<
      SyncChangeSummary,
      "removals" | "targetNeedsConfirmation" | "targetProblem"
    >
  > {
    if (!sdCardPath) return { removals: [] };
    const refusal = await this.refuseTarget(inMemorySettings, sdCardPath);
    if (refusal) return { removals: [], targetProblem: refusal.error };
    return {
      removals: await findStaleCardEntries(sdCardPath, cardContents),
      targetNeedsConfirmation: await needsTargetConfirmation(sdCardPath),
    };
  }

  /** The write `startKitSync` accepted, from the card check to the end */
  private async runKitSync(
    inMemorySettings: Record<string, unknown>,
    options: SyncOptions,
  ): Promise<DbResult<SyncOutcome>> {
    // A cancel from here on stops the write; until the first file, before
    // anything on the card changes (#883)
    const cancelledBeforeWriting = (
      outcome: Omit<SyncOutcome, "cancelled" | "syncedFiles">,
    ) => writeOutcome(true, { ...outcome, syncedFiles: 0 });
    try {
      const targetRefusal = await this.refuseTarget(
        inMemorySettings,
        options.sdCardPath,
      );
      if (targetRefusal) return targetRefusal;
      if (syncProgressManager.isCancelled()) {
        return cancelledBeforeWriting({ skippedFiles: [], warnings: [] });
      }

      const planResult = await this.planSync(
        inMemorySettings,
        options.sdCardPath,
      );
      if (!planResult.success || !planResult.data) {
        return { error: planResult.error, success: false };
      }
      const {
        banks,
        cardContents,
        dbDir,
        files: allFiles,
        quarantinedKits,
        validationErrors,
        warnings,
      } = planResult.data;
      if (syncProgressManager.isCancelled()) {
        return cancelledBeforeWriting({
          skippedFiles: validationErrors,
          warnings,
        });
      }

      const refusal = unconfirmedSkipRefusal(validationErrors, options);
      if (refusal) return { error: refusal, success: false };
      if (await this.differsFromReview(options, cardContents)) {
        return { error: CARD_CHANGED_MESSAGE, success: false };
      }

      // Keep a copy of the Rample's own _save folder before anything on the
      // card changes (#802, stage 2 of #786). Read-only on the card. A copy
      // that fails is logged and returned, and the write goes ahead; a card
      // that stopped responding stops the write here, before it changes
      // anything (approved 2026-10-09)
      const rampleSaveBackup = await backupRampleSaveFolder({
        cardPath: options.sdCardPath,
        dbDir,
        reason: "write",
      });
      logRampleSaveBackup(rampleSaveBackup, "Before the write");
      if (
        rampleSaveBackup.status === "failed" &&
        rampleSaveBackup.cardNotResponding
      ) {
        return { error: CARD_NOT_RESPONDING_MESSAGE, success: false };
      }
      const outcome = (cancelled: boolean, syncedFiles: number) =>
        writeOutcome(cancelled, {
          rampleSaveBackup,
          skippedFiles: validationErrors,
          syncedFiles,
          warnings,
        });
      // A cancel during the copy lets the copy finish, so it never leaves a
      // part copy behind, then stops the write before its first file (#883)
      if (syncProgressManager.isCancelled()) return outcome(true, 0);

      // The file phase's job keeps a cancel that came before it
      syncProgressManager.initializeSyncJob(allFiles);

      const makeRoom = (error: unknown) =>
        this.makeRoomOnCard(error, options, cardContents);
      const records = CardFileRecords.load(
        dbDir,
        options.sdCardPath,
        options.checkEveryFile,
      );
      let syncedFiles: number;
      try {
        syncedFiles = await syncFileOperationsService.processAllFiles(
          allFiles,
          inMemorySettings,
          options.sdCardPath,
          makeRoom,
          records,
        );
      } finally {
        // A write that fails or is cancelled has still written these
        await records.save();
      }

      if (syncProgressManager.getCurrentSyncJob()?.cancelled) {
        syncProgressManager.finalizeSyncJob();
        return outcome(true, syncedFiles);
      }
      syncProgressManager.emitFinalizingProgress();

      // Write bank RTF files to SD card root, from the banks the plan used,
      // so the stale-entry check below keeps exactly these
      await this.writeBankRtfFiles(banks, options.sdCardPath, makeRoom);

      // The card mirrors the store: delete what the store no longer has.
      // Only after every file is written, so a cancelled or failed sync
      // never leaves a kit with less than it had, unless the card filled up
      // and had to make room (makeRoomOnCard). Cancel stops between
      // removals (#653); the next write removes the rest.
      await this.removeStaleEntries(
        options.sdCardPath,
        cardContents,
        options.reviewedRemovals ?? [],
      );
      if (syncProgressManager.getCurrentSyncJob()?.cancelled) {
        syncProgressManager.finalizeSyncJob();
        return outcome(true, syncedFiles);
      }

      await this.flushCardFolders(options.sdCardPath, allFiles);

      // The card now mirrors the store, so every kit is in step with it,
      // except a kit with a skipped sample or a quarantined kit: each keeps
      // its "modified since sync" flag.
      const incompleteKits = kitsLeftIncomplete(
        quarantinedKits,
        validationErrors,
      );
      // The links the write made automatically (#537 rule 2) are recorded
      // only now the write has completed, with the synced flags, in one
      // transaction: a cancelled or failed write leaves no links behind
      this.completeWrite(planResult.data, incompleteKits);
      records.forgetOthers();

      // Only now is the write complete. The dialog says "Write Complete" on
      // this event, so it must not go out while the card is still being
      // changed or the store could still fail to record the write (#634).
      syncProgressManager.emitCompletionProgress(syncedFiles, allFiles.length);
      syncProgressManager.finalizeSyncJob();

      return outcome(false, syncedFiles);
    } catch (error) {
      await this.handleSyncFailure(inMemorySettings, error);
      return {
        error: await describeWriteFailure(error, options.sdCardPath),
        success: false,
      };
    } finally {
      // However the write ends, its job ends with it, so a cancel can't
      // carry over to the next write (#883)
      syncProgressManager.finalizeSyncJob();
    }
  }

  /**
   * Write bank RTF files to the SD card root for banks with artist names.
   * A failure fails the write, like any other file the card can't take,
   * so it isn't only logged. The files are written asynchronously
   * under the card watchdog, so a card that stops responding fails the
   * write instead of freezing the window (#656). When `makeRoom` frees
   * space on a full card, they're written once more.
   */
  private async writeBankRtfFiles(
    banks: Bank[],
    sdCardPath: string,
    makeRoom: (error: unknown) => Promise<boolean>,
  ): Promise<void> {
    const write = () => rtfFileService.writeAllBankRtfFiles(sdCardPath, banks);
    const written = await write().catch(async (error: unknown) => {
      if (!(await makeRoom(error))) throw error;
      return write();
    });
    if (written > 0) {
      logger.log(`Wrote ${written} bank RTF files to SD card`);
    }
  }
}

/**
 * Why the write failed, for its result. The panel shows this when the
 * failed file's own error event reaches it later, so a card that's full or
 * gone is described the same way in both.
 */
async function describeWriteFailure(
  error: unknown,
  sdCardPath: string,
): Promise<string> {
  const { type, userMessage } = syncValidationService.categorizeError(
    await cardFailureCause(error, sdCardPath),
  );
  if (type === "card_removed" || type === "disk_space") return userMessage;
  return `Failed to sync kit: ${error instanceof Error ? error.message : String(error)}`;
}

export const syncService = new SyncService();

function emptySyncResults(): SyncResults {
  return {
    filesToConvert: [],
    filesToCopy: [],
    hasFormatWarnings: false,
    headersRead: [],
    validationErrors: [],
    warnings: [],
  };
}

/**
 * Kits a completed write leaves flagged "modified since sync": quarantined
 * kits, and kits with a sample the write skipped
 */
function kitsLeftIncomplete(
  quarantinedKits: ReadonlySet<string>,
  validationErrors: readonly SyncValidationError[],
): string[] {
  const incompleteKits = new Set<string>(quarantinedKits);
  for (const error of validationErrors) {
    if (error.kitName) incompleteKits.add(error.kitName);
  }
  return [...incompleteKits];
}

/** Take a sample's file out of the plan, listed as one that can't be written */
function refuseFiles(results: SyncResults, error: string): void {
  for (const file of [...results.filesToCopy, ...results.filesToConvert]) {
    results.validationErrors.push({
      error,
      filename: file.filename,
      kitName: file.kitName,
      sourcePath: file.sourcePath,
      type: "other",
    });
  }
  results.filesToCopy = [];
  results.filesToConvert = [];
}

/**
 * Why a write refuses to start: samples that can't be written must not be
 * dropped silently, so it refuses before touching the card unless the user
 * has reviewed them in the summary and chosen to skip them. Null when it
 * can go ahead.
 */
function unconfirmedSkipRefusal(
  validationErrors: readonly SyncValidationError[],
  options: SyncOptions,
): null | string {
  if (validationErrors.length === 0 || options.skipInvalidFiles) return null;
  const count = validationErrors.length;
  const samples = count === 1 ? "1 sample" : `${count} samples`;
  return `${samples} can't be written to the card. Nothing was written. Confirm skipping them in the write summary to continue.`;
}

/** A write's result, completed or cancelled */
function writeOutcome(
  cancelled: boolean,
  outcome: Omit<SyncOutcome, "cancelled">,
): DbResult<SyncOutcome> {
  return { data: { cancelled, ...outcome }, success: true };
}

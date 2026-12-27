import type { Sample } from "@romper/shared/db/schema.js";
import type { SyncValidationError } from "@romper/shared/electronApi.js";

import { DEVICE_SAVE_FOLDER } from "@romper/shared/rampleCardLayout.js";
import {
  type ConversionPlan,
  type ConversionReason,
  isShorterThanRampleMinimum,
  planConversion,
  type SampleFormat,
} from "@romper/shared/rampleFormat.js";
import {
  editOfSample,
  isEdited,
  type SampleEdit,
} from "@romper/shared/sampleEdit.js";
import * as fs from "node:fs";
import * as path from "node:path";
import { setImmediate as yieldToEventLoop } from "node:timers/promises";

import type { CardFileRecords } from "./cardFileRecords.js";

import { isFormatIssueCritical } from "../audioUtils.js";
import { cardFileMatches } from "../cardFileMatch.js";
import { writeCardFileAtomically } from "../cardFileWrite.js";
import {
  type SampleHeaderRead,
  type SourceFileStat,
  storedFormatOf,
  toWavMetadataFields,
} from "../db/operations/wavMetadataFields.js";
import { convertToRampleDefault } from "../formatConverter.js";
import { withCardWatchdog } from "./cardWatchdog.js";
import {
  cardFailureCause,
  reachesDeviceSaveFolder,
  removeAppleDoubleCompanion,
} from "./sdCardSafety.js";
import { syncProgressManager } from "./syncProgressManager.js";
import { syncValidationService } from "./syncValidationService.js";

export interface SyncFileOperation {
  /**
   * The source file's channel count, from its header. Mono conversion keys
   * on this and the voice's stereo setting.
   */
  channels?: number;
  /**
   * Why the file is re-encoded (`planConversion`, #576): "format",
   * "edit" or "gain"; null when it's copied as it is
   */
  conversion?: ConversionReason | null;
  destinationPath: string;
  /** The sample's trim and tuning */
  edit?: SampleEdit;
  filename: string;
  forceMonoConversion?: boolean;
  /** The source file's format, from its header */
  format?: SampleFormat;
  gainDb?: number;
  kitName: string;
  operation: "convert" | "copy";
  originalFormat?: string;
  reason?: string;
  sourcePath: string;
  targetFormat?: string;
  /** Shorter than the Rample's 50 ms minimum (#576) */
  tooShort?: boolean;
  /** The voice (1-4) the sample plays on */
  voiceNumber: number;
}

export interface SyncResults {
  filesToConvert: SyncFileOperation[];
  filesToCopy: SyncFileOperation[];
  hasFormatWarnings: boolean;
  /** Headers read because the store didn't have them, to be recorded */
  headersRead: SampleHeaderRead[];
  validationErrors: SyncValidationError[];
  warnings: string[];
}

/**
 * Service responsible for file operations during sync process
 */
export class SyncFileOperationsService {
  /**
   * Categorize file operation (copy vs convert) based on format validation.
   * The caller has already checked that the source exists.
   */
  async categorizeSyncFileOperation(
    sample: Sample,
    filename: string,
    sourcePath: string,
    destinationPath: string,
    results: SyncResults,
    stat: SourceFileStat,
  ): Promise<void> {
    const validationErrors = results.validationErrors;
    const firstNewError = validationErrors.length;
    try {
      await this.categorizeReadableFile(
        sample,
        filename,
        sourcePath,
        destinationPath,
        results,
        stat,
      );
    } finally {
      // The file exists (the caller checked), so any failure here is a WAV
      // Romper can't read (#537 rule 4)
      for (const error of validationErrors.slice(firstNewError)) {
        error.unreadable = true;
      }
    }
  }

  /**
   * Ensure destination directory exists
   */
  async ensureDestinationDirectory(destinationPath: string): Promise<void> {
    await fs.promises.mkdir(path.dirname(destinationPath), { recursive: true });
  }

  /**
   * Execute the actual file operation (copy or convert). A file the card
   * already holds byte for byte isn't written again (#650); a conversion
   * checks its output the same way (formatConverter). Either is written to
   * a temporary name and renamed into place once complete, so a write that
   * fails partway never leaves a cut-off file under the sample's name
   * (#882, `writeCardFileAtomically`).
   */
  async executeFileOperation(
    fileOp: SyncFileOperation,
    inMemorySettings: Record<string, unknown>,
  ): Promise<void> {
    // Gain, a trim or tuning needs decode/re-encode even for "copy" operations
    const changesSound =
      (fileOp.gainDb != null && fileOp.gainDb !== 0) || isEdited(fileOp.edit);
    if (fileOp.operation === "copy" && !changesSound) {
      if (await cardFileMatches(fileOp.sourcePath, fileOp.destinationPath)) {
        return;
      }
      await writeCardFileAtomically(fileOp.destinationPath, (tempPath) =>
        fs.promises.copyFile(fileOp.sourcePath, tempPath),
      );
    } else {
      await this.handleFileConversion(fileOp, inMemorySettings);
    }
  }

  /**
   * Handle file processing errors
   */
  handleFileProcessingError(fileOp: SyncFileOperation, error: unknown): void {
    const categorizedError = syncValidationService.categorizeError(
      error,
      fileOp.sourcePath,
    );

    syncProgressManager.emitErrorProgress(fileOp, {
      canRetry: categorizedError.canRetry,
      error: categorizedError.userMessage,
    });
  }

  /**
   * Process all file operations. The main process stays responsive: file
   * I/O is asynchronous and the loop yields to the event loop after every
   * file, so IPC (progress, Cancel) is handled while a sync runs.
   * A cancelled sync stops after the file in progress.
   *
   * Writing to a card, it refuses the whole list, before writing anything,
   * if a file would land in the device's `_save` folder (#787): sample
   * files only ever go in kit folders.
   *
   * When a file fails, `makeRoom` gets the error and says whether it freed
   * space on the card; the file is then tried once more.
   *
   * With `records`, a file the card already has unchanged is left alone
   * without being read.
   */
  async processAllFiles(
    allFiles: SyncFileOperation[],
    inMemorySettings: Record<string, unknown>,
    sdCardPath?: string,
    makeRoom?: (error: unknown) => Promise<boolean>,
    records?: CardFileRecords,
  ): Promise<number> {
    const intoSaveFolder = sdCardPath
      ? allFiles.find((fileOp) =>
          reachesDeviceSaveFolder(sdCardPath, fileOp.destinationPath),
        )
      : undefined;
    if (intoSaveFolder) {
      throw new Error(
        `Refusing to write ${intoSaveFolder.destinationPath}: the Rample's ${DEVICE_SAVE_FOLDER} folder belongs to the device`,
      );
    }

    let syncedFiles = 0;
    const totalFiles = allFiles.length;

    for (const fileOp of allFiles) {
      if (syncProgressManager.getCurrentSyncJob()?.cancelled) {
        break;
      }

      try {
        // prettier-ignore
        const written = await this.processMakingRoom( // NOSONAR - one file at a time so progress and Cancel stay accurate
          () => this.processSingleFile(fileOp, syncedFiles, totalFiles, inMemorySettings, records),
          makeRoom,
        );
        if (!written) break;
        syncedFiles++;
        await yieldToEventLoop(); // NOSONAR - yields to the event loop between files on purpose
      } catch (error) {
        const cause = sdCardPath
          ? await cardFailureCause(error, sdCardPath)
          : error;
        this.handleFileProcessingError(fileOp, cause);
        throw cause;
      }
    }

    return syncedFiles;
  }

  /**
   * Process a single file operation
   */
  async processSingleFile(
    fileOp: SyncFileOperation,
    syncedFiles: number,
    totalFiles: number,
    inMemorySettings: Record<string, unknown>,
    records?: CardFileRecords,
  ): Promise<void> {
    syncProgressManager.emitFileStartProgress(fileOp);

    // A card that stops responding fails the write rather than leaving it
    // waiting forever (#653)
    const write = async () => {
      await this.ensureDestinationDirectory(fileOp.destinationPath);
      await this.executeFileOperation(fileOp, inMemorySettings);
      await removeAppleDoubleCompanion(fileOp.destinationPath);
    };
    await withCardWatchdog(
      records ? records.writeUnlessUnchanged(fileOp, write) : write(),
    );

    syncProgressManager.emitFileCompletionProgress(fileOp);
  }

  /**
   * Queue a sample's file as a copy or a conversion, as the shared rule
   * plans it (`planConversion`, #576). The voice's stereo setting isn't
   * known yet; `annotateMonoConversion` applies it once the stereo plan is
   * made.
   */
  private addSyncFile(
    sample: Sample,
    destinationPath: string,
    metadata: SampleFormat,
    results: SyncResults,
  ): void {
    const edit = editOfSample(sample);
    const plan = planConversion(metadata, { edit, gainDb: sample.gain_db });
    const common = {
      channels: metadata.channels ?? undefined,
      conversion: plan.reason,
      destinationPath,
      edit,
      filename: sample.filename,
      format: metadata,
      gainDb: sample.gain_db,
      kitName: sample.kit_name,
      sourcePath: sample.source_path,
      tooShort: isShorterThanRampleMinimum(metadata, edit),
      voiceNumber: sample.voice_number,
    };

    // A header the write reads always has the format; were it unknown,
    // converting writes a known one
    if (plan.reason === null && !plan.unknown) {
      results.filesToCopy.push({
        ...common,
        operation: "copy",
        originalFormat: "Compatible audio file",
      });
      return;
    }

    results.filesToConvert.push({
      ...common,
      conversion: plan.reason ?? "format",
      operation: "convert",
      originalFormat: "Audio file (needs conversion)",
      reason: describeReason(plan),
      targetFormat: "WAV (16-bit, mono/stereo)",
    });
    if (plan.reason === "format" || plan.unknown)
      results.hasFormatWarnings = true;
  }

  /**
   * The format comes from the store when it has it and the file hasn't
   * changed since; otherwise the file's header is read, and noted in
   * `results.headersRead` for the store.
   */
  private async categorizeReadableFile(
    sample: Sample,
    filename: string,
    sourcePath: string,
    destinationPath: string,
    results: SyncResults,
    stat: SourceFileStat,
  ): Promise<void> {
    const stored = storedFormatOf(sample, stat);
    if (stored) {
      this.addSyncFile(sample, destinationPath, stored, results);
      return;
    }

    const validationErrors = results.validationErrors;
    const formatValidation =
      await syncValidationService.validateSampleFormat(sourcePath);

    if (!formatValidation.success || !formatValidation.data) {
      syncValidationService.addValidationError(
        validationErrors,
        filename,
        sourcePath,
        `Format validation failed: ${formatValidation.error}`,
      );
      return;
    }

    const format = formatValidation.data;

    // A file that can't be read or isn't a usable WAV is listed in the
    // summary as a sample that can't be written, never copied as-is.
    const unusable = format.issues?.find(isFormatIssueCritical);
    if (unusable) {
      validationErrors.push({
        error: unusable.message,
        filename,
        sourcePath,
        type: "invalid_format",
      });
      return;
    }

    const metadata = format.metadata ?? {};
    results.headersRead.push({
      fields: toWavMetadataFields(metadata, stat),
      id: sample.id,
      sourcePath,
    });
    this.addSyncFile(sample, destinationPath, metadata, results);
  }

  /**
   * Handle file conversion operation
   */
  private async handleFileConversion(
    fileOp: SyncFileOperation,
    _inMemorySettings: Record<string, unknown>,
  ): Promise<void> {
    const forceMonoConversion = Boolean(fileOp.forceMonoConversion);
    const conversionResult = await convertToRampleDefault(
      fileOp.sourcePath,
      fileOp.destinationPath,
      forceMonoConversion,
      fileOp.gainDb,
      fileOp.edit,
    );
    if (!conversionResult.success) {
      throw new Error(
        `Failed to convert ${fileOp.filename}: ${conversionResult.error}`,
      );
    }
  }

  /**
   * Write a file and, if it fails and `makeRoom` frees space on the card,
   * write it once more. False when Cancel stopped the write in between.
   */
  private async processMakingRoom(
    write: () => Promise<void>,
    makeRoom?: (error: unknown) => Promise<boolean>,
  ): Promise<boolean> {
    try {
      await write();
    } catch (error) {
      if (!(await makeRoom?.(error))) throw error;
      if (syncProgressManager.getCurrentSyncJob()?.cancelled) return false;
      await write();
    }
    return true;
  }
}

/** Why a planned file is converted, for its progress line */
function describeReason(plan: ConversionPlan): string {
  switch (plan.reason) {
    case "edit":
      return "Re-encoded to trim or tune the sample";
    case "gain":
      return "Re-encoded to apply the sample's gain";
    default:
      return plan.issues.map((issue) => issue.message).join(", ");
  }
}

export const syncFileOperationsService = new SyncFileOperationsService();

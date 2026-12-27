import type { CardFile } from "@romper/shared/db/schema.js";

import { isEdited } from "@romper/shared/sampleEdit.js";
import * as fs from "node:fs";
import * as path from "node:path";
import { setImmediate as yieldToEventLoop } from "node:timers/promises";

import type { SyncFileOperation } from "./syncFileOperations.js";

import {
  getCardFiles,
  updateCardFiles,
} from "../db/operations/cardFileOperations.js";
import { CONVERSION_VERSION } from "../wavConversion.js";
import { cardPathKey } from "./sdCardSafety.js";

/**
 * How far apart a card file's modification times can be and still be the
 * same one. FAT stores them in steps of 2 seconds, so the time read right
 * after a write can differ from the one read once the card is back.
 */
const CARD_MTIME_STEP_MS = 2000;

/** Records saved in one transaction */
const SAVE_BATCH_SIZE = 500;

/**
 * What the last write put in each file on the card (`card_files`), so a
 * write can leave the files that haven't changed alone without reading them.
 * Comparing them (`cardFileMatch.ts`) means reading the whole card and
 * converting every sample again, only to find the same bytes.
 *
 * A file is left alone only when nothing differs: the sample it was made
 * from, that file's size and modification time, how it was made, and the
 * card file's own size and modification time. Anything else, such as a file
 * something else wrote, another card or a store that was never recorded, is
 * compared as before. What this can't see is a card file whose contents
 * went bad while its size and time stayed the same; the write panel's
 * "Check every file" is for that.
 */
export class CardFileRecords {
  private readonly planned = new Set<string>();
  private readonly unsaved: CardFile[] = [];

  private constructor(
    private readonly dbDir: string,
    private readonly sdCardPath: string,
    private readonly recorded: Map<string, CardFile>,
    private readonly checkEveryFile: boolean,
  ) {}

  /**
   * Read the store's records. With `checkEveryFile`, no file counts as
   * unchanged, but what the write finds is still recorded. Records that
   * can't be read only mean every file is compared.
   */
  static load(
    dbDir: string,
    sdCardPath: string,
    checkEveryFile = false,
  ): CardFileRecords {
    const loaded = getCardFiles(dbDir);
    if (!loaded.success) {
      console.warn("Couldn't read the card file records:", loaded.error);
    }
    return new CardFileRecords(
      dbDir,
      sdCardPath,
      new Map((loaded.data ?? []).map((file) => [file.card_path, file])),
      checkEveryFile,
    );
  }

  /**
   * Forget files that aren't in the library's card any more. Only for a
   * write that finished: one that stopped early hasn't seen every file.
   */
  forgetOthers(): void {
    const others = [...this.recorded.keys()].filter(
      (key) => !this.planned.has(key),
    );
    if (others.length === 0) return;
    const forgotten = updateCardFiles(this.dbDir, [], others);
    if (!forgotten.success) {
      console.warn("Couldn't tidy the card file records:", forgotten.error);
    }
  }

  /** Save what the write recorded, however it ended */
  async save(): Promise<void> {
    while (this.unsaved.length > 0) {
      const batch = this.unsaved.splice(0, SAVE_BATCH_SIZE);
      const saved = updateCardFiles(this.dbDir, batch);
      if (!saved.success) {
        // The next write compares these files, so nothing is lost but time
        console.warn("Couldn't record the card's files:", saved.error);
        return;
      }
      await yieldToEventLoop(); // NOSONAR: yields between batches on purpose
    }
  }

  /**
   * Put `fileOp`'s file on the card with `write`, unless the card already
   * has it, and record it. The source is looked at before it's read, so one
   * that changes meanwhile is written again next time.
   */
  async writeUnlessUnchanged(
    fileOp: SyncFileOperation,
    write: () => Promise<void>,
  ): Promise<void> {
    const key = cardPathKey(
      path.relative(this.sdCardPath, fileOp.destinationPath),
    );
    this.planned.add(key);
    const recipe = cardFileRecipe(fileOp);
    const [source, onCard] = await Promise.all([
      statOrNull(fileOp.sourcePath),
      statOrNull(fileOp.destinationPath),
    ]);
    const before = this.recorded.get(key);
    if (
      !this.checkEveryFile &&
      before &&
      source &&
      onCard &&
      before.source_path === fileOp.sourcePath &&
      before.source_size === source.size &&
      before.source_mtime_ms === source.mtimeMs &&
      before.recipe === recipe &&
      before.card_size === onCard.size &&
      Math.abs(before.card_mtime_ms - onCard.mtimeMs) <= CARD_MTIME_STEP_MS
    ) {
      return;
    }

    await write();

    const written = await statOrNull(fileOp.destinationPath);
    if (!source || !written) return;
    this.unsaved.push({
      card_mtime_ms: written.mtimeMs,
      card_path: key,
      card_size: written.size,
      recipe,
      source_mtime_ms: source.mtimeMs,
      source_path: fileOp.sourcePath,
      source_size: source.size,
    });
  }
}

/**
 * How a card file is made from its sample, as text that differs whenever
 * the file would. It has to cover everything `executeFileOperation` uses.
 */
export function cardFileRecipe(fileOp: SyncFileOperation): string {
  const gainDb = fileOp.gainDb ?? 0;
  const edit = isEdited(fileOp.edit) ? fileOp.edit : null;
  if (fileOp.operation === "copy" && gainDb === 0 && !edit) return "copy";
  const channels = fileOp.forceMonoConversion ? "mono" : "as-is";
  const recipe = `convert v${CONVERSION_VERSION} channels=${channels} gain=${gainDb}`;
  if (!edit) return recipe;
  const trim = `${edit.trimStartFrames ?? 0}-${edit.trimEndFrames ?? "end"}`;
  return `${recipe} trim=${trim} tune=${edit.tuneCents}`;
}

/** A file's size and modification time in whole ms; null if there's none */
async function statOrNull(
  filePath: string,
): Promise<{ mtimeMs: number; size: number } | null> {
  try {
    const stats = await fs.promises.stat(filePath);
    if (!stats.isFile()) return null;
    return { mtimeMs: Math.floor(stats.mtimeMs), size: stats.size };
  } catch {
    return null;
  }
}

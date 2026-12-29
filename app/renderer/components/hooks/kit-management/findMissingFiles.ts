import type {
  FoundFile,
  KitMissingFiles,
  MissingFileSearch,
  RestoredMissingFile,
} from "@romper/shared/electronApi";
import type {
  RestoreMissingFileAction,
  RestoreMissingFilesAction,
} from "@romper/shared/undoTypes";

import {
  describeRestoredMissingFile,
  describeRestoredMissingFiles,
} from "@romper/shared/storeCheckWording";
import { createActionId } from "@romper/shared/undoTypes";

import {
  ADD_UNDO_ACTION_EVENT,
  requestKitRefresh,
} from "./removeMissingSamples";

/** What `restoreClearMatches` did */
export interface ClearMatchesRestored {
  /** Main's first error, when a file couldn't be put back */
  error: null | string;
  /** Samples put back, and the kits they are in */
  fixed: number;
  fixedKits: number;
  /** The kits with the files still to look at */
  left: KitMissingFiles[];
}

/** The undo entry for a found file put back (#823) */
export function restoreAction(
  kitName: string,
  restored: RestoredMissingFile,
): RestoreMissingFileAction {
  return {
    data: { kitName, restored },
    description: describeRestoredMissingFile(restored.kind, restored.fileName),
    id: createActionId(),
    timestamp: new Date(),
    type: "RESTORE_MISSING_FILE",
  };
}

/**
 * Put back every clear match a search across kits found, one at a time as
 * `restoreFoundFile` does, with one undo entry for all of them. One that
 * fails is left for the user to look at, and the rest go on.
 */
export async function restoreClearMatches(
  kits: KitMissingFiles[],
): Promise<ClearMatchesRestored> {
  const restores: RestoreMissingFilesAction["data"]["restores"] = [];
  const left: KitMissingFiles[] = [];
  let error: null | string = null;
  for (const kit of kits) {
    const files: KitMissingFiles["files"] = [];
    for (const file of kit.files) {
      if (file.clearMatch === null) {
        files.push(file);
        continue;
      }
      const result = await putBack(kit.kitName, file.sampleId, file.clearMatch);
      if (result.restored) {
        restores.push({ kitName: kit.kitName, restored: result.restored });
      } else {
        error ??= result.error;
        files.push(file);
      }
    }
    if (files.length > 0) left.push({ ...kit, files });
  }
  const fixedKits = new Set(restores.map(({ kitName }) => kitName));
  if (restores.length > 0) {
    const action: RestoreMissingFilesAction = {
      data: { kitName: restores[0].kitName, restores },
      description: describeRestoredMissingFiles(restores.length),
      id: createActionId(),
      timestamp: new Date(),
      type: "RESTORE_MISSING_FILES",
    };
    document.dispatchEvent(
      new CustomEvent(ADD_UNDO_ACTION_EVENT, { detail: action }),
    );
    fixedKits.forEach(requestKitRefresh);
  }
  return { error, fixed: restores.length, fixedKits: fixedKits.size, left };
}

/** The found file a restore used: what redo puts back again */
export function restoredFoundPath(restored: RestoredMissingFile): string {
  return restored.kind === "copy" ? restored.foundPath : restored.to;
}

/**
 * Put a found file back for a missing sample (#823, stage 6 of
 * docs/developer/store-check.md): copied to its old place in the store, or
 * the sample pointed at it (D2). Main checks everything again first and
 * then checks the kit again, so its badge, the status bar and the Library
 * check follow. The kit is reloaded and one undo entry goes on the undo
 * stack. Resolves to main's error, shown as the kit editor shows main's
 * scan errors (#821), or null.
 */
export async function restoreFoundFile(
  kitName: string,
  file: MissingFileSearch,
  found: FoundFile,
): Promise<null | string> {
  const result = await globalThis.electronAPI?.restoreMissingFile?.(kitName, {
    foundPath: found.path,
    kind: "restore",
    sampleId: file.sampleId,
  });
  if (!result?.success || !result.data?.restored) {
    return result?.error ?? null;
  }
  document.dispatchEvent(
    new CustomEvent(ADD_UNDO_ACTION_EVENT, {
      detail: restoreAction(kitName, result.data.restored),
    }),
  );
  requestKitRefresh(kitName);
  return null;
}

/** Ask main to put one file back; its error, or an exception's, as text */
async function putBack(
  kitName: string,
  sampleId: number,
  foundPath: string,
): Promise<{ error: null | string; restored: null | RestoredMissingFile }> {
  try {
    const result = await globalThis.electronAPI?.restoreMissingFile?.(kitName, {
      foundPath,
      kind: "restore",
      sampleId,
    });
    const restored = (result?.success && result.data?.restored) || null;
    return { error: result?.error ?? null, restored };
  } catch (error) {
    return {
      error: error instanceof Error ? error.message : String(error),
      restored: null,
    };
  }
}

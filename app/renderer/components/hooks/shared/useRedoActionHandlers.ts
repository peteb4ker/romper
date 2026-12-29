import type {
  AnyUndoAction,
  RemoveMissingSamplesAction,
  RestoreMissingFileAction,
  RestoreMissingFilesAction,
} from "@romper/shared/undoTypes";

import { restoredFoundPath } from "../kit-management/findMissingFiles";
import { requestKitRefresh } from "../kit-management/removeMissingSamples";
import { applySequenceEdit } from "./sequenceUndo";

/**
 * Hook for handling redo operations for different action types
 * Extracted from useUndoRedo to reduce complexity. Each redo acts on the
 * kit its action was made in, never on whichever kit is open (#887).
 */
export function useRedoActionHandlers() {
  // Main redo action executor
  const executeRedoAction = async (action: AnyUndoAction) => {
    switch (action.type) {
      case "ADD_SAMPLE":
        return globalThis.electronAPI?.addSampleToSlot?.(
          action.data.kitName,
          action.data.voice,
          action.data.slot,
          action.data.addedSample.source_path,
        );
      case "DELETE_SAMPLE":
        return globalThis.electronAPI?.deleteSampleFromSlot?.(
          action.data.kitName,
          action.data.voice,
          action.data.slot,
        );
      case "EDIT_SAMPLES":
        return globalThis.electronAPI?.updateSampleEdits?.(
          action.data.kitName,
          action.data.after,
        );
      case "MOVE_SAMPLE":
        return globalThis.electronAPI?.moveSampleInKit?.(
          action.data.kitName,
          action.data.fromVoice,
          action.data.fromSlot,
          action.data.toVoice,
          action.data.toSlot,
        );
      case "MOVE_SAMPLE_BETWEEN_KITS":
        return globalThis.electronAPI?.moveSampleBetweenKits?.(
          action.data.fromKit,
          action.data.fromVoice,
          action.data.fromSlot,
          action.data.toKit,
          action.data.toVoice,
          action.data.toSlot,
          action.data.mode,
        );
      case "REINDEX_SAMPLES":
        return globalThis.electronAPI?.deleteSampleFromSlot?.(
          action.data.kitName,
          action.data.voice,
          action.data.deletedSlot,
        );
      case "REMOVE_MISSING_SAMPLES":
        return redoRemoveMissingSamples(action);
      case "RESTORE_MISSING_FILE":
        return redoRestoreMissingFile(action);
      case "RESTORE_MISSING_FILES":
        return redoRestoreMissingFiles(action);
      case "SEQUENCE_EDIT":
        return applySequenceEdit(action, "redo");
      default:
        throw new Error(
          `Unknown action type: ${(action as AnyUndoAction).type}`,
        );
    }
  };

  return {
    executeRedoAction,
  };
}

/**
 * Remove the kit's missing samples again (#822). Main checks the files
 * again, so what goes may differ from the first time: the entry keeps what
 * this removal returned, which is what the next undo puts back.
 */
async function redoRemoveMissingSamples(action: RemoveMissingSamplesAction) {
  const { kitName } = action.data;
  const result = await globalThis.electronAPI?.removeMissingSamples?.(kitName);
  if (result?.success && result.data) {
    action.data.samples = result.data.samples;
    action.data.voicesBefore = result.data.voicesBefore;
    requestKitRefresh(kitName);
  }
  return result;
}

/**
 * Put the found file back again (#823). Main checks everything again; the
 * entry keeps what this restore did, which is what the next undo reverses.
 */
async function redoRestoreMissingFile(action: RestoreMissingFileAction) {
  const { kitName, restored } = action.data;
  const result = await globalThis.electronAPI?.restoreMissingFile?.(kitName, {
    foundPath: restoredFoundPath(restored),
    kind: "restore",
    sampleId: restored.sampleId,
  });
  if (result?.success && result.data?.restored) {
    action.data.restored = result.data.restored;
    requestKitRefresh(kitName);
  }
  return result;
}

/**
 * Put back again every file a search across kits did. The entry keeps the
 * ones that went back, which is what the next undo reverses; it fails only
 * when none did.
 */
async function redoRestoreMissingFiles(action: RestoreMissingFilesAction) {
  const restores: RestoreMissingFilesAction["data"]["restores"] = [];
  let error: string | undefined;
  for (const { kitName, restored } of action.data.restores) {
    const result = await globalThis.electronAPI?.restoreMissingFile?.(kitName, {
      foundPath: restoredFoundPath(restored),
      kind: "restore",
      sampleId: restored.sampleId,
    });
    if (result?.success && result.data?.restored) {
      restores.push({ kitName, restored: result.data.restored });
    } else {
      error ??= result?.error;
    }
  }
  if (restores.length === 0) return { error, success: false };
  action.data.restores = restores;
  new Set(restores.map(({ kitName }) => kitName)).forEach(requestKitRefresh);
  return { success: true };
}

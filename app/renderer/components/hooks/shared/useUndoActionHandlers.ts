import type {
  AddSampleAction,
  AnyUndoAction,
  DeleteSampleAction,
  MoveSampleAction,
  MoveSampleBetweenKitsAction,
  ReindexSamplesAction,
  RemoveMissingSamplesAction,
  RestoreMissingFileAction,
  RestoreMissingFilesAction,
  VoiceSnapshot,
} from "@romper/shared/undoTypes";

import {
  describeCopiesChanged,
  describeCopyChanged,
} from "@romper/shared/storeCheckWording";

import { createLogger } from "../../../utils/logger";
import { requestKitRefresh } from "../kit-management/removeMissingSamples";
import { applySequenceEdit } from "./sequenceUndo";

const log = createLogger("UNDO");

/**
 * Hook for handling undo operations for different action types
 * Extracted from useUndoRedo to reduce complexity. Each undo acts on the
 * kit its action was made in, never on whichever kit is open (#887).
 */
export function useUndoActionHandlers() {
  /**
   * Put the voices an edit touched back as they were before it: one
   * transactional call that restores full rows, gain included
   */
  const restoreVoices = async (
    kitName: string,
    voicesBefore: VoiceSnapshot[],
  ) => {
    const restore = globalThis.electronAPI?.restoreKitVoices;
    if (!restore) {
      return { error: "Undo isn't available", success: false };
    }
    return restore(kitName, voicesBefore);
  };

  // Individual undo action handlers
  const undoDeleteSample = async (action: DeleteSampleAction) => {
    log.debug(" Undoing DELETE_SAMPLE - adding sample back");
    const result = await globalThis.electronAPI?.addSampleToSlot?.(
      action.data.kitName,
      action.data.voice,
      action.data.slot,
      action.data.deletedSample.source_path,
    );
    log.debug(" DELETE_SAMPLE undo result:", result);
    return result;
  };

  const undoAddSample = async (action: AddSampleAction) => {
    log.debug(" Undoing ADD_SAMPLE - deleting sample");
    const result = await globalThis.electronAPI?.deleteSampleFromSlot?.(
      action.data.kitName,
      action.data.voice,
      action.data.slot,
    );
    log.debug(" ADD_SAMPLE undo result:", result);
    return result;
  };

  const undoMoveSample = async (action: MoveSampleAction) => {
    log.debug(" Undoing MOVE_SAMPLE - restoring both voices");
    return restoreVoices(action.data.kitName, action.data.voicesBefore);
  };

  const undoMoveSampleBetweenKits = async (
    action: MoveSampleBetweenKitsAction,
  ) => {
    try {
      return await globalThis.electronAPI?.moveSampleBetweenKits?.(
        action.data.toKit,
        action.data.toVoice,
        action.data.toSlot,
        action.data.fromKit,
        action.data.fromVoice,
        action.data.fromSlot,
        action.data.mode,
      );
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : String(error),
        success: false,
      };
    }
  };

  const undoReindexSamples = async (action: ReindexSamplesAction) => {
    log.debug("Undoing REINDEX_SAMPLES - restoring the voice");
    return restoreVoices(action.data.kitName, action.data.voicesBefore);
  };

  // Puts back what "Remove missing samples" took, through its own channel:
  // the kit may be read-only (D5), and may not be the open one (#822)
  const undoRemoveMissingSamples = async (
    action: RemoveMissingSamplesAction,
  ) => {
    const { kitName: kit, voicesBefore } = action.data;
    const result = await globalThis.electronAPI?.removeMissingSamples?.(
      kit,
      voicesBefore,
    );
    if (result?.success) requestKitRefresh(kit);
    return result;
  };

  // Deletes the copy a restore made, if unchanged, or points the sample
  // back (#823). A copy that changed since stays, and the user is told.
  const undoRestoreMissingFile = async (action: RestoreMissingFileAction) => {
    const { kitName: kit, restored } = action.data;
    const result = await globalThis.electronAPI?.restoreMissingFile?.(kit, {
      kind: "undo",
      restored,
    });
    if (!result?.success) return result;
    requestKitRefresh(kit);
    return result.data?.changed
      ? { ...result, notice: describeCopyChanged(restored.fileName) }
      : result;
  };

  // Undoes every file a search across kits put back. When some can't be,
  // the entry keeps those, so undoing again tries only them.
  const undoRestoreMissingFiles = async (action: RestoreMissingFilesAction) => {
    const failed: RestoreMissingFilesAction["data"]["restores"] = [];
    const undone = new Set<string>();
    const changed: string[] = [];
    let error: string | undefined;
    for (const entry of action.data.restores) {
      const result = await globalThis.electronAPI?.restoreMissingFile?.(
        entry.kitName,
        { kind: "undo", restored: entry.restored },
      );
      if (result?.success) {
        undone.add(entry.kitName);
        if (result.data?.changed) changed.push(entry.restored.fileName);
      } else {
        error ??= result?.error;
        failed.push(entry);
      }
    }
    undone.forEach(requestKitRefresh);
    if (failed.length > 0) {
      action.data.restores = failed;
      return { error, success: false };
    }
    return changed.length > 0
      ? { notice: describeCopiesChanged(changed), success: true }
      : { success: true };
  };

  // Main undo action executor
  const executeUndoAction = async (action: AnyUndoAction) => {
    switch (action.type) {
      case "ADD_SAMPLE":
        return await undoAddSample(action);
      case "DELETE_SAMPLE":
        return await undoDeleteSample(action);
      case "EDIT_SAMPLES":
        return globalThis.electronAPI?.updateSampleEdits?.(
          action.data.kitName,
          action.data.before,
        );
      case "MOVE_SAMPLE":
        return await undoMoveSample(action);
      case "MOVE_SAMPLE_BETWEEN_KITS":
        return await undoMoveSampleBetweenKits(action);
      case "REINDEX_SAMPLES":
        return await undoReindexSamples(action);
      case "REMOVE_MISSING_SAMPLES":
        return await undoRemoveMissingSamples(action);
      case "RESTORE_MISSING_FILE":
        return await undoRestoreMissingFile(action);
      case "RESTORE_MISSING_FILES":
        return await undoRestoreMissingFiles(action);
      case "SEQUENCE_EDIT":
        return await applySequenceEdit(action, "undo");
      default:
        throw new Error(
          `Unknown action type: ${(action as AnyUndoAction).type}`,
        );
    }
  };

  return {
    executeUndoAction,
  };
}

import type { KitWithRelations } from "@romper/shared/db/schema";
import type { AnyUndoAction } from "@romper/shared/undoTypes";

import { useCallback } from "react";

import { useSampleManagementUndoActions } from "./useSampleManagementUndoActions";

export interface UseSampleManagementMoveOpsOptions {
  kitName: string;
  onAddUndoAction?: (action: AnyUndoAction) => void;
  onMessage?: (text: string, type?: string, duration?: number) => void;
  /** Shows the kit after a sample edit: as the edit returned it, or read again (#452) */
  onSamplesChanged?: (edited?: KitWithRelations) => Promise<void>;
  skipUndoRecording: boolean;
}

/**
 * Hook for sample move operations within a kit
 * Extracted from useSampleManagement to reduce complexity
 */
export function useSampleManagementMoveOps({
  kitName,
  onAddUndoAction,
  onMessage,
  onSamplesChanged,
  skipUndoRecording,
}: UseSampleManagementMoveOpsOptions) {
  // Get undo action creators
  const undoActions = useSampleManagementUndoActions({ kitName });

  // Resolves true once the sample has moved, false when it didn't (and a
  // message says why), so the move keys know where the sample is (#522)
  const handleSampleMove = useCallback(
    async (
      fromVoice: number,
      fromSlot: number,
      toVoice: number,
      toSlot: number,
    ): Promise<boolean> => {
      if (!globalThis.electronAPI?.moveSampleInKit) {
        onMessage?.("Sample move not available", "error");
        return false;
      }

      try {
        const result = await globalThis.electronAPI.moveSampleInKit(
          kitName,
          fromVoice,
          fromSlot,
          toVoice,
          toSlot,
        );
        if (result.success) {
          // Main returns the voices as they were, read right before the
          // move: full rows, so undo brings back gain and WAV details too
          // (#452)
          const voicesBefore = result.data?.voicesBefore;
          if (!skipUndoRecording && onAddUndoAction && voicesBefore) {
            onAddUndoAction(
              undoActions.createSameKitMoveAction({
                fromSlot,
                fromVoice,
                result,
                toSlot,
                toVoice,
                voicesBefore,
              }),
            );
          }
          // Show the kit as the move left it (#452)
          await onSamplesChanged?.(result.data?.kit);
          return true;
        }
        onMessage?.(result?.error || "Failed to move sample", "error");
        return false;
      } catch (error) {
        onMessage?.(
          `Failed to move sample: ${error instanceof Error ? error.message : String(error)}`,
          "error",
        );
        return false;
      }
    },
    [
      kitName,
      undoActions,
      skipUndoRecording,
      onAddUndoAction,
      onMessage,
      onSamplesChanged,
    ],
  );

  return {
    handleSampleMove,
  };
}

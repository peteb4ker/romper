import type { SequenceId } from "@romper/shared/sequenceTypes";
import type {
  AnyUndoAction,
  SequenceEditAction,
  SequenceSnapshot,
} from "@romper/shared/undoTypes";

import { createActionId } from "@romper/shared/undoTypes";

/** Consecutive edits with the same merge key this close together merge. */
export const SEQUENCE_MERGE_WINDOW_MS = 1000;

export function createSequenceEditAction(
  kitName: string,
  description: string,
  before: SequenceSnapshot,
  after: SequenceSnapshot,
  sequence: SequenceId,
  mergeKey?: string,
): SequenceEditAction {
  return {
    data: { after, before, kitName, mergeKey, sequence },
    description,
    id: createActionId(),
    timestamp: new Date(),
    type: "SEQUENCE_EDIT",
  };
}

/**
 * Fold `next` into `top` when both are sequencer edits with the same merge
 * key, made within the merge window: the merged action keeps `top`'s
 * before-state and takes `next`'s after-state. Returns null otherwise.
 */
export function mergeSequenceEdit(
  top: AnyUndoAction | undefined,
  next: AnyUndoAction,
): null | SequenceEditAction {
  if (
    top?.type !== "SEQUENCE_EDIT" ||
    next.type !== "SEQUENCE_EDIT" ||
    !next.data.mergeKey ||
    top.data.mergeKey !== next.data.mergeKey ||
    top.data.sequence !== next.data.sequence ||
    next.timestamp.getTime() - top.timestamp.getTime() >
      SEQUENCE_MERGE_WINDOW_MS
  ) {
    return null;
  }
  return {
    ...next,
    data: { ...next.data, before: top.data.before },
  };
}

/** Sent when an undo or redo changed a kit's sequence, so it can be shown */
export const SEQUENCE_RESTORED_EVENT = "romper:sequence-restored";

export interface SequenceRestored {
  kitName: string;
  sequence: SequenceId;
}

/**
 * Undo or redo a sequencer edit, then tell the sequencer which sequence
 * changed.
 */
export async function applySequenceEdit(
  { data }: SequenceEditAction,
  direction: "redo" | "undo",
): Promise<{ error?: string; success: boolean }> {
  const [target, other] =
    direction === "undo"
      ? [data.before, data.after]
      : [data.after, data.before];
  const result = await writeSequenceSnapshot(data.kitName, target, other);
  if (result.success) {
    document.dispatchEvent(
      new CustomEvent<SequenceRestored>(SEQUENCE_RESTORED_EVENT, {
        detail: { kitName: data.kitName, sequence: data.sequence },
      }),
    );
  }
  return result;
}

/**
 * Save `target` as the kit's sequences. Only the parts that differ from
 * `other` (the state being replaced) are written, in one call that saves
 * all of them or none, so a failed undo leaves the kit as it was (#570).
 */
export async function writeSequenceSnapshot(
  kitName: string,
  target: SequenceSnapshot,
  other: SequenceSnapshot,
): Promise<{ error?: string; success: boolean }> {
  const parts: Partial<SequenceSnapshot> = {};
  if (!sameGrid(target.stepPattern, other.stepPattern)) {
    parts.stepPattern = target.stepPattern;
  }
  if (!sameGrid(target.stepPatternB, other.stepPatternB)) {
    parts.stepPatternB = target.stepPatternB;
  }
  if (!sameGrid(target.sliceSteps, other.sliceSteps)) {
    parts.sliceSteps = target.sliceSteps;
  }
  if (!sameGrid(target.sliceStepsB, other.sliceStepsB)) {
    parts.sliceStepsB = target.sliceStepsB;
  }
  if (Object.keys(parts).length === 0) return { success: true };
  const result = await globalThis.electronAPI?.restoreKitSequence?.(
    kitName,
    parts,
  );
  if (result?.success) return { success: true };
  return {
    error: result?.error ?? "Could not save the sequence",
    success: false,
  };
}

function sameGrid(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

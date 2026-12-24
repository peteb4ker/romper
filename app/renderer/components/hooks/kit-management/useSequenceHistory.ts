import type { SliceStep } from "@romper/shared/sliceTypes";
import type { AnyUndoAction, SequenceSnapshot } from "@romper/shared/undoTypes";

import React from "react";

import {
  createSequenceEditAction,
  writeSequenceSnapshot,
} from "../shared/sequenceUndo";
import { ensureValidStepPattern } from "../shared/stepPatternConstants";
import { useLatestRef } from "../shared/useLatestRef";

/** How an edit appears in the undo history. */
export interface SequenceEditMeta {
  description?: string;
  /** Edits with the same key in quick succession merge into one undo step. */
  mergeKey?: string;
}

type SliceSteps = (null | SliceStep)[][];
type SliceStepsUpdate = ((prev: SliceSteps) => SliceSteps) | SliceSteps;

/** Each setter resolves to whether main saved the change */
interface UseSequenceHistoryParams {
  /** The kit whose sequence is edited; its edits' undo entries name it (#887) */
  kitName: string;
  onAddUndoAction?: (action: AnyUndoAction) => void;
  /** Shows the kit again after an edit of several parts was saved */
  onReplaced?: () => Promise<void> | void;
  setSliceSteps: (update: SliceStepsUpdate) => Promise<boolean>;
  setStepPattern: (pattern: number[][]) => Promise<boolean>;
  setTriggerConditions: (conditions: (null | string)[][]) => Promise<boolean>;
  sliceSteps: SliceSteps;
  stepPattern: null | number[][];
  triggerConditions: (null | string)[][];
}

/**
 * Wraps the sequencer's setters so every edit (steps, conditions, slices)
 * lands on the kit's undo stack with its before and after state, once main
 * has saved it: a refused edit is put back on screen and isn't undoable
 * (#570).
 */
export function useSequenceHistory({
  kitName,
  onAddUndoAction,
  onReplaced,
  setSliceSteps,
  setStepPattern,
  setTriggerConditions,
  sliceSteps,
  stepPattern,
  triggerConditions,
}: UseSequenceHistoryParams) {
  // The current sequence. Updated on every commit and by each edit, so
  // several edits in one event see each other.
  const latestRef = useLatestRef<SequenceSnapshot>({
    sliceSteps,
    stepPattern: ensureValidStepPattern(stepPattern),
    triggerConditions,
  });

  // The edit's before and after are taken now, so the next edit in the same
  // event builds on it; it goes on the stack once `save` succeeds
  const record = React.useCallback(
    async (
      change: Partial<SequenceSnapshot>,
      fallbackDescription: string,
      meta: SequenceEditMeta | undefined,
      save: () => Promise<boolean>,
    ) => {
      const before = latestRef.current;
      const after = { ...before, ...change };
      latestRef.current = after;
      const action = createSequenceEditAction(
        kitName,
        meta?.description ?? fallbackDescription,
        before,
        after,
        meta?.mergeKey,
      );
      if (await save()) onAddUndoAction?.(action);
    },
    [kitName, latestRef, onAddUndoAction],
  );

  const recordStepPattern = React.useCallback(
    (pattern: number[][], meta?: SequenceEditMeta) =>
      record({ stepPattern: pattern }, "Edit steps", meta, () =>
        setStepPattern(pattern),
      ),
    [record, setStepPattern],
  );

  const recordTriggerConditions = React.useCallback(
    (conditions: (null | string)[][], meta?: SequenceEditMeta) =>
      record({ triggerConditions: conditions }, "Change condition", meta, () =>
        setTriggerConditions(conditions),
      ),
    [record, setTriggerConditions],
  );

  const recordSliceSteps = React.useCallback(
    (update: SliceStepsUpdate, meta?: SequenceEditMeta) => {
      const next =
        typeof update === "function"
          ? update(latestRef.current.sliceSteps)
          : update;
      return record({ sliceSteps: next }, "Edit slices", meta, () =>
        setSliceSteps(next),
      );
    },
    [latestRef, record, setSliceSteps],
  );

  /**
   * Change several parts of the sequence as one edit: they save together
   * and undo together. Resolves to whether main saved it.
   */
  const replaceSequence = React.useCallback(
    async (
      change: (current: SequenceSnapshot) => Partial<SequenceSnapshot>,
      description: string,
    ): Promise<boolean> => {
      const before = latestRef.current;
      const after = { ...before, ...change(before) };
      const { success } = await writeSequenceSnapshot(kitName, after, before);
      if (!success) return false;
      onAddUndoAction?.(
        createSequenceEditAction(kitName, description, before, after),
      );
      await onReplaced?.();
      return true;
    },
    [kitName, latestRef, onAddUndoAction, onReplaced],
  );

  return {
    replaceSequence,
    setSliceSteps: recordSliceSteps,
    setStepPattern: recordStepPattern,
    setTriggerConditions: recordTriggerConditions,
  };
}

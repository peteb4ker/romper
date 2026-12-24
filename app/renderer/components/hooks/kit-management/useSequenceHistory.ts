import type { SequenceId } from "@romper/shared/sequenceTypes";
import type { SliceStep } from "@romper/shared/sliceTypes";
import type { AnyUndoAction, SequenceSnapshot } from "@romper/shared/undoTypes";

import React from "react";

import { sequenceOf, toSnapshot } from "../shared/sequences";
import {
  createSequenceEditAction,
  writeSequenceSnapshot,
} from "../shared/sequenceUndo";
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
  /** The sequence on screen, which the edits change */
  sequence: SequenceId;
  setSliceSteps: (update: SliceSteps, sequence: SequenceId) => Promise<boolean>;
  setStepPattern: (
    pattern: number[][],
    sequence: SequenceId,
  ) => Promise<boolean>;
  /** Both sequences, as they're saved or being saved */
  snapshot: SequenceSnapshot;
}

/**
 * Wraps the sequencer's setters so every edit (steps, slices) lands on the
 * kit's undo stack with its before and after state, once main has saved it:
 * a refused edit is put back on screen and isn't undoable (#570).
 */
export function useSequenceHistory({
  kitName,
  onAddUndoAction,
  onReplaced,
  sequence,
  setSliceSteps,
  setStepPattern,
  snapshot,
}: UseSequenceHistoryParams) {
  // The current sequences. Updated on every commit and by each edit, so
  // several edits in one event see each other.
  const latestRef = useLatestRef(snapshot);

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
        sequence,
        meta?.mergeKey,
      );
      if (await save()) onAddUndoAction?.(action);
    },
    [kitName, latestRef, onAddUndoAction, sequence],
  );

  const recordStepPattern = React.useCallback(
    (pattern: number[][], meta?: SequenceEditMeta) =>
      record(
        toSnapshot(sequence, { stepPattern: pattern }),
        "Edit steps",
        meta,
        () => setStepPattern(pattern, sequence),
      ),
    [record, sequence, setStepPattern],
  );

  const recordSliceSteps = React.useCallback(
    (update: SliceStepsUpdate, meta?: SequenceEditMeta) => {
      const next =
        typeof update === "function"
          ? update(sequenceOf(latestRef.current, sequence).sliceSteps)
          : update;
      return record(
        toSnapshot(sequence, { sliceSteps: next }),
        "Edit slices",
        meta,
        () => setSliceSteps(next, sequence),
      );
    },
    [latestRef, record, sequence, setSliceSteps],
  );

  /** Save a change to several parts together, without an undo step */
  const write = React.useCallback(
    async (
      change: (current: SequenceSnapshot) => Partial<SequenceSnapshot>,
    ) => {
      const before = latestRef.current;
      const after = { ...before, ...change(before) };
      const { success } = await writeSequenceSnapshot(kitName, after, before);
      return success ? { after, before } : null;
    },
    [kitName, latestRef],
  );

  /**
   * Change several parts of the sequences as one edit: they save together
   * and undo together. Resolves to whether main saved it.
   */
  const replaceSequence = React.useCallback(
    async (
      change: (current: SequenceSnapshot) => Partial<SequenceSnapshot>,
      description: string,
      /** The sequence undo shows, if it isn't the one on screen */
      changed: SequenceId = sequence,
    ): Promise<boolean> => {
      const written = await write(change);
      if (!written) return false;
      onAddUndoAction?.(
        createSequenceEditAction(
          kitName,
          description,
          written.before,
          written.after,
          changed,
        ),
      );
      await onReplaced?.();
      return true;
    },
    [kitName, onAddUndoAction, onReplaced, sequence, write],
  );

  /**
   * Give B its own steps, as a copy of A, the first time it's used. It isn't
   * an undo step, since nothing sounds different. Resolves to whether B is
   * there.
   */
  const startB = React.useCallback(async (): Promise<boolean> => {
    if (latestRef.current.stepPatternB) return true;
    const written = await write((now) => ({
      sliceStepsB: now.sliceSteps,
      stepPatternB: now.stepPattern,
    }));
    if (!written) return false;
    await onReplaced?.();
    return true;
  }, [latestRef, onReplaced, write]);

  return {
    replaceSequence,
    setSliceSteps: recordSliceSteps,
    setStepPattern: recordStepPattern,
    startB,
  };
}

import type { KitEdit } from "@romper/shared/db/schema";
import type { SequenceId } from "@romper/shared/sequenceTypes";

import { useCallback, useEffect, useState } from "react";

import { ensureValidStepPattern } from "./stepPatternConstants";
import { useLatestRef } from "./useLatestRef";
import { useSettingSave } from "./useSettingSave";

export interface UseStepPatternParams {
  initialPattern?: null | number[][];
  kitName: string;
  /** Tells the user the steps weren't saved */
  onMessage?: (text: string, type?: string, duration?: number) => void;
  /** Called once main saved the pattern, with the kit it returned (#452) */
  onSaved?: (edited?: KitEdit) => Promise<void> | void;
  /** Which of the kit's sequences the steps are */
  sequence?: SequenceId;
}

export const STEPS_NOT_SAVED =
  "Couldn't save the steps, so they're back as they were. Try again.";

/**
 * The steps of one of the kit's sequences. An unused sequence B has none of
 * its own: its pattern is null.
 */
export function useStepPattern({
  initialPattern,
  kitName,
  onMessage,
  onSaved,
  sequence = "A",
}: UseStepPatternParams) {
  // useState is already destructured as [value, setter]; NOSONAR
  // suppresses S6754 false positive.
  // prettier-ignore
  const [stepPatternState, setStepPatternState] = useState<null | number[][]>(() => patternOf(sequence, initialPattern)); // NOSONAR

  // The pattern on screen, so rapid edits each see the one before
  const latestRef = useLatestRef(stepPatternState);
  const kitRef = useLatestRef(kitName);

  // A failed save puts the last saved pattern back and says so (#511)
  const { pending, reset, save } = useSettingSave<
    string,
    null | number[][],
    KitEdit
  >();

  // Show the kit's saved pattern whenever it's loaded or reloaded. While a
  // step edit is still saving, a kit that comes back without it (another
  // save's, or an older read) doesn't take it off screen: the edit stays
  // until its own save answers (#778).
  const [shown, setShown] = useState({ initialPattern, kitName });
  if (shown.initialPattern !== initialPattern || shown.kitName !== kitName) {
    setShown({ initialPattern, kitName });
    const saving = pending(kitName);
    setStepPatternState(
      saving ? saving.value : patternOf(sequence, initialPattern),
    );
  }
  useEffect(() => {
    reset();
  }, [initialPattern, reset]);

  // Resolves to whether main saved the pattern and the kit is still open,
  // so the sequencer's undo history only keeps saved edits (#570)
  const updateStepPattern = useCallback(
    async (pattern: number[][]): Promise<boolean> => {
      if (!globalThis.electronAPI?.updateStepPattern || !kitName) return false;

      // Update UI state immediately for responsive feedback
      const current = latestRef.current;
      latestRef.current = pattern;
      setStepPatternState(pattern);

      const saved = await save({
        current,
        key: kitName,
        onSaved: (edited) => void onSaved?.(edited),
        report: () => onMessage?.(STEPS_NOT_SAVED, "error"),
        restore: (saved) => {
          // The kit changed while this was saving; its steps are on screen
          if (kitRef.current !== kitName) return;
          latestRef.current = saved;
          setStepPatternState(saved);
        },
        send: () =>
          globalThis.electronAPI.updateStepPattern(kitName, pattern, sequence),
        value: pattern,
        what: `the steps of sequence ${sequence} for kit ${kitName}`,
      });
      return saved && kitRef.current === kitName;
    },
    [kitName, kitRef, latestRef, onMessage, onSaved, save, sequence],
  );

  return {
    setStepPattern: updateStepPattern,
    stepPattern: stepPatternState,
  };
}

function patternOf(
  sequence: SequenceId,
  pattern: null | number[][] | undefined,
): null | number[][] {
  return sequence === "B" && !pattern ? null : ensureValidStepPattern(pattern);
}

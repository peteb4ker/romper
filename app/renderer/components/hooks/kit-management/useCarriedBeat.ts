import type { SequenceOrder } from "@romper/shared/sequenceTypes";

import React from "react";

/** What carries over from kit to kit: the rhythm, not the sounds */
export interface Beat {
  bpm: number;
  /** The order sequences A and B play in */
  order: SequenceOrder;
  stepPattern: number[][];
  /** Sequence B's steps; null while it's unused */
  stepPatternB: null | number[][];
  swing: number;
}

interface CarriedBeat {
  beat: Beat;
  /** The kit it came from */
  from: string;
}

interface UseCarriedBeatParams {
  keepBeat: boolean;
  kitName: string;
  /** The open kit's saved beat */
  own: Beat;
}

/**
 * The beat the sequencer shows and plays. With `keepBeat` on, stepping to
 * another kit carries the beat on screen along, without saving it there;
 * otherwise it's the kit's own. An empty beat isn't carried. See
 * docs/developer/sequencer-beats.md.
 */
export function useCarriedBeat({
  keepBeat,
  kitName,
  own,
}: UseCarriedBeatParams) {
  const [carried, setCarried] = React.useState<CarriedBeat | null>(null);
  const beat = carried?.beat ?? own;

  // The beat last on screen, which is what a kit change carries along
  const [seen, setSeen] = React.useState({ beat, kitName });
  if (seen.kitName !== kitName) {
    const from = carried?.from ?? seen.kitName;
    // Back at the kit it came from, its own beat shows
    const next =
      keepBeat && from !== kitName && hasSteps(seen.beat)
        ? { beat: seen.beat, from }
        : null;
    setCarried(next);
    setSeen({ beat: next?.beat ?? own, kitName });
  } else if (!keepBeat && carried) {
    setCarried(null);
  } else if (seen.beat !== beat) {
    setSeen({ beat, kitName });
  }

  /** Change the carried beat's tempo, swing or order, without saving it */
  const adjust = React.useCallback(
    (change: Partial<Pick<Beat, "bpm" | "order" | "swing">>) =>
      setCarried((prev) =>
        prev ? { ...prev, beat: { ...prev.beat, ...change } } : prev,
      ),
    [],
  );
  /** Show the open kit's own beat again */
  const drop = React.useCallback(() => setCarried(null), []);

  return { adjust, beat, carriedFrom: carried?.from ?? null, drop };
}

function hasSteps(beat: Beat): boolean {
  return [beat.stepPattern, beat.stepPatternB].some((pattern) =>
    pattern?.some((row) => row.some((velocity) => velocity > 0)),
  );
}

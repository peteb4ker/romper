import type { SequenceId, SequenceOrder } from "@romper/shared/sequenceTypes";
import type { SliceStep } from "@romper/shared/sliceTypes";
import type { SequenceSnapshot } from "@romper/shared/undoTypes";

/**
 * Sequences A and B and the order they play in (see
 * docs/developer/step-grid.md). Until B is first used it's null, and shows
 * and plays as A.
 */

/** One sequence: the steps of every voice, and their slices */
export interface Sequence {
  sliceSteps: (null | SliceStep)[][];
  stepPattern: number[][];
}

/** The sequence that plays at `bar` bars into an order, which repeats */
export function sequenceAt(order: SequenceOrder, bar: number): SequenceId {
  return order[bar % order.length] as SequenceId;
}

/** One of a kit's two sequences, with A standing in for an unused B */
export function sequenceOf(kit: SequenceSnapshot, id: SequenceId): Sequence {
  if (id === "A") {
    return { sliceSteps: kit.sliceSteps, stepPattern: kit.stepPattern };
  }
  return {
    sliceSteps: kit.sliceStepsB ?? kit.sliceSteps,
    stepPattern: kit.stepPatternB ?? kit.stepPattern,
  };
}

/** A change to one sequence, as a change to the kit's two */
export function toSnapshot(
  id: SequenceId,
  { sliceSteps, stepPattern }: Partial<Sequence>,
): Partial<SequenceSnapshot> {
  return id === "A"
    ? { ...(sliceSteps && { sliceSteps }), ...(stepPattern && { stepPattern }) }
    : {
        ...(sliceSteps && { sliceStepsB: sliceSteps }),
        ...(stepPattern && { stepPatternB: stepPattern }),
      };
}

/** Whether an order plays sequence B at all */
export function usesB(order: SequenceOrder): boolean {
  return order.includes("B");
}

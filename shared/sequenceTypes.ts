/**
 * A kit's step sequencer holds up to two sequences, A and B, played in an
 * order (docs/developer/step-grid.md). This is Romper's design; the Rample
 * manual describes no step sequencer.
 */

export type SequenceId = "A" | "B";

/** The play orders: each letter is one bar, and the order repeats */
export const SEQUENCE_ORDERS = ["A", "B", "ABAB", "AABB", "AAAB"] as const;
export type SequenceOrder = (typeof SEQUENCE_ORDERS)[number];

export const DEFAULT_SEQUENCE_ORDER: SequenceOrder = "A";

export function isSequenceOrder(value: unknown): value is SequenceOrder {
  return (SEQUENCE_ORDERS as readonly unknown[]).includes(value);
}

import type { SampleEdit } from "@romper/shared/sampleEdit";

/** Semitones as the panel and a sample's row show them: "+2", "−1.5", "0" */
export function semitonesText(cents: number): string {
  const tenths = Math.round(cents / 10);
  if (tenths === 0) return "0";
  const size = Math.abs(tenths) / 10;
  return `${tenths > 0 ? "+" : "−"}${size}`;
}

/** A sample's row label: its key, or how far it was moved by hand */
export function tuningLabel(edit: SampleEdit): null | string {
  if (edit.tuneKey) return edit.tuneKey;
  return edit.tuneCents === 0 ? null : semitonesText(edit.tuneCents);
}

/** What the label means, for its tooltip and for screen readers */
export function tuningTitle(edit: SampleEdit): string {
  return edit.tuneKey
    ? `Tuned to ${edit.tuneKey}`
    : `Pitch changed by ${semitonesText(edit.tuneCents)} semitones`;
}

/** What tuning a voice did */
export function voiceTunedText(
  voice: string,
  key: string,
  tuned: number,
  left: number,
): string {
  if (tuned === 0) {
    return `No sample in ${voice} has a clear note, so nothing changed.`;
  }
  const done = `${voice}: ${tuned} ${tuned === 1 ? "sample" : "samples"} tuned to ${key}.`;
  if (left === 0) return done;
  return `${done} ${left} without a clear note left as ${left === 1 ? "it is" : "they are"}.`;
}

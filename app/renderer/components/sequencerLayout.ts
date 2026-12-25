import type React from "react";

import { KIT_SWING_MAX, KIT_SWING_MIN } from "@romper/shared/kitSettingLimits";

/**
 * Shared geometry for the step sequencer, so the slice strip's waveform can
 * line up with the step columns below it: at /16, slice n sits right above
 * step n.
 *
 * Pads scale with the window (CSS variables on the sequencer root); the
 * fixed columns either side of them are constants here.
 */

/** Row number chip, the voice's sound, and the buttons after it. */
export const LABEL_WIDTH = 28;
export const SOUND_WIDTH = 124;
export const TRY_WIDTH = 24;
export const MUTE_WIDTH = 28;
export const SOLO_WIDTH = 28;
/** Between those, and between the last of them and the pads. */
export const LABEL_GAP = 4;
export const PADS_GAP = 12;
/** Height of the grid's header (step ruler and column titles). */
export const HEADER_HEIGHT = 18;
/** Space between pads, and between rows. */
export const PAD_GAP = 5;
export const ROW_GAP = 6;

/** From the sequencer block's left edge to the first pad. */
export const PADS_LEFT =
  LABEL_WIDTH +
  SOUND_WIDTH +
  TRY_WIDTH +
  MUTE_WIDTH +
  SOLO_WIDTH +
  4 * LABEL_GAP +
  PADS_GAP;

/**
 * CSS variables for the sequencer root. Pads grow with the window between
 * 32 px and 56 px wide. Their height follows their width up to 40 px, to
 * leave room for the voice panels, and up to 60 px in a tall window;
 * `--seq-pitch` is one step's width including its gap.
 */
export const SEQUENCER_VARS = {
  "--seq-gap": `${PAD_GAP}px`,
  "--seq-pad": "clamp(32px, calc((100vw - 592px) / 16 - 5px), 56px)",
  "--seq-pad-h":
    "clamp(32px, calc(var(--seq-pad) + 4px), clamp(40px, calc(40px + (100vh - 860px) / 2), 44px))",
  "--seq-pitch": "calc(var(--seq-pad) + var(--seq-gap))",
} as React.CSSProperties;

/** How far swing moves an off-beat pad to the right at its most, in px. */
const SWING_SHIFT_MAX = 4;

/** Left offset of step `step`'s column, from the first pad. */
export function stepOffset(step: number): string {
  return `calc(var(--seq-pitch) * ${step})`;
}

/** How far to the right a step's pad sits, as a picture of the swing. */
export function swingShift(step: number, swing: number): number {
  if (step % 2 === 0) return 0;
  const amount = (swing - KIT_SWING_MIN) / (KIT_SWING_MAX - KIT_SWING_MIN);
  return Math.round(amount * SWING_SHIFT_MAX * 10) / 10;
}

/** Width of all 16 step columns, each with its share of the gap. */
export const STEPS_SPAN = "calc(var(--seq-pitch) * 16)";

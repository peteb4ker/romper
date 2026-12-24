import { KIT_SWING_MIN } from "@romper/shared/kitSettingLimits";
import React from "react";

import { NUM_VOICES } from "./stepPatternConstants";

export const SWING_NOT_HEARD =
  "Swing moves the even steps (2, 4, 6 and so on). This beat has no hits on them, so it sounds the same.";

interface UseSwingHintParams {
  kitName: string;
  onMessage?: (text: string, type?: string, duration?: number) => void;
  /** Files per voice; a voice without any plays nothing */
  samples: Record<number, string[]>;
  setSwing: (swing: number) => Promise<void> | void;
  /** The steps of each sequence the order plays */
  stepPatterns: number[][][];
}

/**
 * Whether swing changes how a beat sounds: only the second sixteenth of
 * each pair moves, so a beat of plain eighths stays the same.
 */
export function swingIsHeard(
  stepPatterns: number[][][],
  samples: Record<number, string[]>,
): boolean {
  return Array.from({ length: NUM_VOICES }, (_, i) => i).some(
    (voiceIdx) =>
      (samples[voiceIdx + 1] ?? []).some(Boolean) &&
      stepPatterns.some((steps) =>
        steps[voiceIdx]?.some((v, step) => step % 2 === 1 && v > 0),
      ),
  );
}

/**
 * The swing setter, saying so when the beat has nothing for swing to move.
 * Said once per kit, not on every notch of the dial, and again only after
 * swing has been heard.
 */
export function useSwingHint({
  kitName,
  onMessage,
  samples,
  setSwing,
  stepPatterns,
}: UseSwingHintParams) {
  const saidFor = React.useRef<null | string>(null);
  return (swing: number) => {
    void setSwing(swing);
    if (swingIsHeard(stepPatterns, samples)) {
      saidFor.current = null;
    } else if (swing > KIT_SWING_MIN && saidFor.current !== kitName) {
      saidFor.current = kitName;
      onMessage?.(SWING_NOT_HEARD, "info");
    }
  };
}

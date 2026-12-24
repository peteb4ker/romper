import { useCallback } from "react";

import { usesSpaceItself } from "../../../utils/keyboardShortcuts";

export interface UseKeyboardNavigationOptions {
  isActive: boolean;
  onPlay: (voice: number, slot: number) => void;
  samples: string[];
  selectedIdx: number;
  voice: number;
}

/**
 * Hook for managing keyboard navigation within voice panel sample slots
 * Extracted from KitVoicePanel to reduce component complexity
 */
export function useKeyboardNavigation({
  isActive,
  onPlay,
  samples,
  selectedIdx,
  voice,
}: UseKeyboardNavigationOptions) {
  // Only handle Space for play when focused, not up/down navigation
  // Enter key removed to prevent conflicts with kit name editing
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLUListElement>) => {
      if (!samples.length) return;
      if (!isActive) return;
      // Space on a button in a row presses that button
      if (e.key === " " && !usesSpaceItself(e.target)) {
        e.preventDefault();
        if (samples[selectedIdx]) onPlay(voice, selectedIdx);
      }
    },
    [samples, isActive, selectedIdx, voice, onPlay],
  );

  return {
    handleKeyDown,
  };
}

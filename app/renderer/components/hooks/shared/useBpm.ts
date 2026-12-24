import { KIT_BPM_MAX, KIT_BPM_MIN } from "@romper/shared/kitSettingLimits";
import React from "react";

import { useKitNumber } from "./useKitNumber";

interface UseBpmParams {
  initialBpm?: number;
  kitName: string;
  /** Tells the user the BPM wasn't saved */
  onMessage?: (text: string, type?: string, duration?: number) => void;
  /**
   * Called once main has saved a kit's BPM, so the kit's loaded copy can be
   * patched: a save doesn't reload the kit (#565)
   */
  onSaved?: (kitName: string, bpm: number) => void;
}

export function bpmNotSaved(bpm: number): string {
  return `Couldn't save the BPM, so it's back to ${bpm}. Try again.`;
}

/**
 * Hook for managing BPM state and persistence
 * Provides BPM state, validation, and persistence functionality
 */
export function useBpm({
  initialBpm = 120,
  kitName,
  onMessage,
  onSaved,
}: UseBpmParams) {
  const [isEditing, setIsEditing] = React.useState(false); // NOSONAR - S6754 false positive
  const { setValue, validate, value } = useKitNumber({
    initial: initialBpm,
    kitName,
    max: KIT_BPM_MAX,
    min: KIT_BPM_MIN,
    notSaved: bpmNotSaved,
    onMessage,
    onSaved,
    send: () => globalThis.electronAPI?.updateKitBpm,
    what: "the BPM",
  });
  return {
    bpm: value,
    isEditing,
    setBpm: setValue,
    setIsEditing,
    validateBpm: validate,
  };
}

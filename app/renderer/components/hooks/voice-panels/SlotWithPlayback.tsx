import React from "react";

import {
  type SlotPlayback,
  type SlotPlaybackStore,
  type SlotPlayer,
  useSlotPlayback,
} from "../kit-management/slotPlaybackStore";

interface SlotWithPlaybackProps {
  children: (
    playback: SlotPlayback,
    /** For the slot's waveform: lets the sequencer play it directly (#900) */
    registerPlayer: (player: SlotPlayer) => () => void,
  ) => React.ReactElement;
  slotKey: string;
  store: SlotPlaybackStore;
}

/**
 * Renders a slot from its own playback. It subscribes to that slot alone,
 * so a trigger re-renders the slots it plays or stops, and not the voice
 * panels, the other slots or the sequencer (#482).
 */
export function SlotWithPlayback({
  children,
  slotKey,
  store,
}: SlotWithPlaybackProps) {
  const registerPlayer = React.useCallback(
    (player: SlotPlayer) => store.registerPlayer(slotKey, player),
    [slotKey, store],
  );
  return children(useSlotPlayback(store, slotKey), registerPlayer);
}

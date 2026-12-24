import type { SequenceId } from "@romper/shared/sequenceTypes";

import React from "react";

import {
  SEQUENCE_RESTORED_EVENT,
  type SequenceRestored,
} from "../shared/sequenceUndo";
import { NUM_VOICES } from "../shared/stepPatternConstants";

interface UseSequencerSessionParams {
  /** The beat on screen was carried over from another kit */
  isCarried: boolean;
  kitName: string;
}

/**
 * What the sequencer keeps for the session and never saves: the sequence on
 * screen, Follow, mutes, solos and the samples being tried. The editor isn't
 * remounted when you step to another kit, so all but Follow start again for
 * each kit here (#565).
 */
export function useSequencerSession({
  isCarried,
  kitName,
}: UseSequencerSessionParams) {
  // The sequence the grid shows and edits. Each kit opens on A.
  const [shown, setShown] = React.useState<SequenceId>("A");
  // Show whichever sequence plays
  const [follow, setFollow] = React.useState(false);
  const [voiceMutes, setVoiceMutes] =
    React.useState<Record<number, boolean>>(unmutedVoices);
  const [soloed, setSoloed] = React.useState<ReadonlySet<number>>(new Set());
  // The slot each voice tries in place of its sample mode's choice
  const [triedSlots, setTriedSlots] = React.useState<
    Record<number, number | undefined>
  >({});

  const [sessionKit, setSessionKit] = React.useState(kitName);
  if (sessionKit !== kitName) {
    setSessionKit(kitName);
    setVoiceMutes(unmutedVoices());
    setSoloed(new Set());
    setTriedSlots({});
    if (!isCarried) setShown("A");
  }

  // Undoing or redoing an edit shows the sequence it changed
  React.useEffect(() => {
    const onRestored = (event: Event) => {
      const { detail } = event as CustomEvent<SequenceRestored>;
      if (detail.kitName === kitName) setShown(detail.sequence);
    };
    document.addEventListener(SEQUENCE_RESTORED_EVENT, onRestored);
    return () =>
      document.removeEventListener(SEQUENCE_RESTORED_EVENT, onRestored);
  }, [kitName]);

  // Solo silences the other voices, and wins over mute
  const silentVoices = React.useMemo(() => {
    if (soloed.size === 0) return voiceMutes;
    const silent: Record<number, boolean> = {};
    for (let v = 1; v <= NUM_VOICES; v++) silent[v] = !soloed.has(v);
    return silent;
  }, [soloed, voiceMutes]);

  const toggleMute = React.useCallback((voiceNumber: number) => {
    setVoiceMutes((prev) => ({ ...prev, [voiceNumber]: !prev[voiceNumber] }));
  }, []);
  const toggleSolo = React.useCallback((voiceNumber: number) => {
    setSoloed((prev) => {
      const next = new Set(prev);
      if (!next.delete(voiceNumber)) next.add(voiceNumber);
      return next;
    });
  }, []);
  const trySlot = React.useCallback(
    (voiceNumber: number, slot: number | undefined) =>
      setTriedSlots((prev) => ({ ...prev, [voiceNumber]: slot })),
    [],
  );
  const stopTrying = React.useCallback(
    (voiceNumber: number) => trySlot(voiceNumber, undefined),
    [trySlot],
  );

  /** With Follow on, show the sequence that's playing. Called on render. */
  const followPlaying = (playing: SequenceId | undefined) => {
    if (follow && playing && playing !== shown) setShown(playing);
  };

  return {
    follow,
    followPlaying,
    setFollow,
    setShown,
    shown,
    silentVoices,
    soloed,
    stopTrying,
    toggleMute,
    toggleSolo,
    triedSlots,
    trySlot,
    voiceMutes,
  };
}

function unmutedVoices(): Record<number, boolean> {
  const mutes: Record<number, boolean> = {};
  for (let v = 1; v <= NUM_VOICES; v++) mutes[v] = false;
  return mutes;
}

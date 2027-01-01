import type { NoteName, SampleEdit } from "@romper/shared/sampleEdit";

import React from "react";

/** Trimming and tuning, for the parts of the kit editor that offer it */
export interface SampleTools {
  /** Save one sample's trim and tuning, and play it */
  editSample: (voice: number, slot: number, edit: SampleEdit) => void;
  /** The slot whose panel is open */
  openSlot: { slot: number; voice: number } | null;
  /** Open the slot's panel, or close it if it's the open one */
  togglePanel: (voice: number, slot: number, anchor: HTMLElement) => void;
  /** Tune every sample in a voice that has a clear note */
  tuneVoice: (voice: number, key: NoteName) => Promise<void>;
  /** Put a voice's samples back at their original pitch */
  untuneVoice: (voice: number) => Promise<void>;
  /** The key a voice is tuned to, or the one it would be */
  voiceTuning: (voice: number) => VoiceTuning;
}

export interface VoiceTuning {
  /** No sample is tuned, or moved by hand */
  atOriginalPitch: boolean;
  hasSamples: boolean;
  key: NoteName;
  name: string;
  /** Every sample with a clear note is tuned to the key */
  tuned: boolean;
}

/** Null where samples can't be edited: a read-only kit */
export const SampleToolsContext = React.createContext<null | SampleTools>(null);

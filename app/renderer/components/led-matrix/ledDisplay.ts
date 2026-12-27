/**
 * What the LED matrix has to show. The kit editor, the sequencer, the card
 * write and the kit search each say what they're doing here, and the matrix
 * reads it on every frame. Module state, not React state, as audioLevels is:
 * a sequencer step mustn't render the header. Times are performance.now()
 * in seconds.
 */
import type { EditedSample } from "../../utils/editedAudio";
import type { SyncProgressState } from "../dialogs/SyncUpdateDialog.types";

export interface LedBeat {
  bpm: number;
  kitName: string;
  playing: boolean;
  /** The step that's sounding */
  step: number;
  /** Velocities by voice and step; 0 where nothing sounds */
  steps: number[][];
}

export interface LedDisplay {
  /** The last beat shown, kept after its kit closes */
  beat: LedBeat | null;
  /** The open kit */
  kit: { name: string; openedAt: number; title: string } | null;
  /** When "snake" was typed in the kit search; null while it isn't there */
  snakeSince: null | number;
  /** The samples of the last kit that was open */
  sounds: LedKitSounds | null;
  /** When the tempo last changed */
  tempoAt: number;
  /** The write to the card; `doneAt` once it has finished */
  write: { doneAt: null | number; progress: number } | null;
}

export interface LedKitSounds {
  kitName: string;
  /** Each voice's first sample, and its level (0 to 100) */
  voices: { sample: LedSample | null; volume: number }[];
}

export interface LedSample {
  /** The sample's trim and tuning */
  edit?: EditedSample;
  gainDb: number;
  /** Zero-based */
  slot: number;
  source: string;
}

/** A kit's own tempo can arrive just after its beat: that isn't a change */
const SETTLE_SECONDS = 0.5;

const display: LedDisplay = emptyDisplay();
let beatKitSince = 0;

/** The sequencer went away: keep its beat, but it isn't playing */
export function endBeat(): void {
  if (display.beat) display.beat = { ...display.beat, playing: false, step: 0 };
}

export function getLedDisplay(): Readonly<LedDisplay> {
  return display;
}

/** For tests */
export function resetLedDisplay(): void {
  Object.assign(display, emptyDisplay());
  beatKitSince = 0;
}

export function showBeat(beat: LedBeat): void {
  const before = display.beat;
  const now = seconds();
  if (before?.kitName !== beat.kitName) beatKitSince = now;
  else if (before.bpm !== beat.bpm && now - beatKitSince > SETTLE_SECONDS) {
    display.tempoAt = now;
  }
  display.beat = beat;
}

/** Show the open kit's name. Returns what to call when it closes. */
export function showKit(name: string, title: string): () => void {
  const kit = { name, openedAt: seconds(), title };
  display.kit = kit;
  return () => {
    if (display.kit === kit) display.kit = null;
  };
}

/** Typing "snake" in the kit search starts the game */
export function showSearch(query: string): void {
  const isSnake = query.trim().toLowerCase() === "snake";
  if (!isSnake) display.snakeSince = null;
  else display.snakeSince ??= seconds();
}

export function showSounds(sounds: LedKitSounds): void {
  display.sounds = sounds;
}

export function showWrite(progress: null | SyncProgressState): void {
  if (!progress) {
    display.write = null;
    return;
  }
  switch (progress.status) {
    case "cancelled":
    case "error":
      display.write = null;
      return;
    case "completed":
      if (display.write?.doneAt === null) {
        display.write = { doneAt: seconds(), progress: 1 };
      }
      return;
    default: {
      const { filesCompleted, totalFiles } = progress;
      display.write = {
        doneAt: null,
        progress: totalFiles > 0 ? filesCompleted / totalFiles : 0,
      };
    }
  }
}

function emptyDisplay(): LedDisplay {
  return {
    beat: null,
    kit: null,
    snakeSince: null,
    sounds: null,
    tempoAt: -Infinity,
    write: null,
  };
}

function seconds(): number {
  return performance.now() / 1000;
}

// Trimming and tuning a sample (docs/developer/trim-and-tune.md). One set of
// rules for main, which makes the card's file, and the renderer, which plays
// it, so a preview and the card can't differ. The user's file never changes.

import type { Sample } from "./db/schema.js";

/** The keys a sample can be tuned to, by semitones above C */
export const NOTE_NAMES = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
] as const;
export type NoteName = (typeof NOTE_NAMES)[number];

/** The key offered until the user picks another in Preferences */
export const DEFAULT_TUNING_KEY: NoteName = "C";

/** How far a sample can be tuned: an octave each way (Romper's choice) */
export const TUNE_CENTS_MIN = -1200;
export const TUNE_CENTS_MAX = 1200;

/** How long a cut end fades, so it doesn't click */
const FADE_MS = 1;

/** Tuned rates are rounded to this, which keeps the resampler quick */
const RATE_STEP_HZ = 10;

/** What the user did to a sample. Frames are the source file's own. */
export interface SampleEdit {
  /** The frame it stops before; null plays to the end */
  trimEndFrames: null | number;
  /** The first frame it plays; null plays from the start */
  trimStartFrames: null | number;
  /** Pitch change in cents (hundredths of a semitone) */
  tuneCents: number;
  /** The key it was tuned to, or null when set by hand or not tuned */
  tuneKey: NoteName | null;
}

/** One slot's edit, as it's saved */
export interface SampleEditChange {
  edit: SampleEdit;
  slotNumber: number;
  voiceNumber: number;
}

/** The columns of `samples` that hold an edit */
export type SampleEditColumns = Pick<
  Sample,
  "trim_end_frames" | "trim_start_frames" | "tune_cents" | "tune_key"
>;

export const NO_SAMPLE_EDIT: SampleEdit = Object.freeze({
  trimEndFrames: null,
  trimStartFrames: null,
  tuneCents: 0,
  tuneKey: null,
});

/**
 * The channels as trimmed, each cut end faded. A file that has got shorter
 * is kept up to its end. The same arrays when nothing is cut.
 */
export function applyTrim(
  channels: Float32Array[],
  edit: SampleEdit,
  sampleRate: number,
): Float32Array[] {
  const frames = channels[0]?.length ?? 0;
  const { end, start } = keptFrames(edit, frames);
  if (start === 0 && end === frames) return channels;
  const fade = Math.min(
    Math.round((sampleRate * FADE_MS) / 1000),
    Math.floor((end - start) / 2),
  );
  return channels.map((channel) => {
    const kept = channel.slice(start, end);
    for (let i = 0; i < fade; i++) {
      if (start > 0) kept[i] *= i / fade;
      if (end < frames) kept[kept.length - 1 - i] *= i / fade;
    }
    return kept;
  });
}

/**
 * The cents that move a note to the nearest one of a key: never more than
 * half an octave, so a low kick stays low. `midi` is a MIDI note number,
 * with a fraction for a note between two.
 */
export function centsToKey(midi: number, key: NoteName): number {
  const semitones = NOTE_NAMES.indexOf(key) - midi;
  const octave = Math.round(semitones / 12) * 12;
  return Math.round((semitones - octave) * 100);
}

/** An edit as the columns that hold it */
export function columnsOfEdit(edit: SampleEdit): SampleEditColumns {
  return {
    trim_end_frames: edit.trimEndFrames,
    trim_start_frames: edit.trimStartFrames,
    tune_cents: edit.tuneCents,
    tune_key: edit.tuneKey,
  };
}

/** A sample's edit, from its row */
export function editOfSample(row: Partial<SampleEditColumns>): SampleEdit {
  return {
    trimEndFrames: row.trim_end_frames ?? null,
    trimStartFrames: row.trim_start_frames ?? null,
    tuneCents: row.tune_cents ?? 0,
    tuneKey: isNoteName(row.tune_key) ? row.tune_key : null,
  };
}

/** Whether the edit changes the sound (its key alone is only a label) */
export function isEdited(edit?: null | SampleEdit): edit is SampleEdit {
  return (
    edit != null &&
    (edit.tuneCents !== 0 ||
      edit.trimEndFrames !== null ||
      (edit.trimStartFrames ?? 0) > 0)
  );
}

export function isNoteName(value: unknown): value is NoteName {
  return (NOTE_NAMES as readonly unknown[]).includes(value);
}

/**
 * The frames an edit keeps of a file this long. A trim that would leave
 * nothing, because the file has been replaced by a much shorter one, is
 * ignored.
 */
export function keptFrames(
  edit: SampleEdit,
  frames: number,
): { end: number; start: number } {
  const start = edit.trimStartFrames ?? 0;
  const end = Math.min(edit.trimEndFrames ?? frames, frames);
  return start < end ? { end, start } : { end: frames, start: 0 };
}

/** The name of the nearest note, without its octave */
export function noteNameOf(midi: number): NoteName {
  return NOTE_NAMES[((Math.round(midi) % 12) + 12) % 12];
}

/**
 * The note a sample tuned to a key has at its original pitch, as a MIDI note
 * number whose octave means nothing, or null for one not tuned to a key. A
 * tuned sample keeps its note this way, whatever is trimmed off it later.
 */
export function originalNote(edit: SampleEdit): null | number {
  return edit.tuneKey === null
    ? null
    : 60 + NOTE_NAMES.indexOf(edit.tuneKey) - edit.tuneCents / 100;
}

/** What's wrong with an edit sent to be saved, or null */
export function sampleEditError(edit: unknown): null | string {
  if (typeof edit !== "object" || edit === null) {
    return "A trim or tuning is missing";
  }
  const { trimEndFrames, trimStartFrames, tuneCents, tuneKey } =
    edit as Partial<SampleEdit>;
  const isFrame = (value: unknown) =>
    value === null || (Number.isSafeInteger(value) && Number(value) >= 0);
  if (
    !isFrame(trimStartFrames) ||
    !isFrame(trimEndFrames) ||
    (trimEndFrames != null && trimEndFrames <= (trimStartFrames ?? 0))
  ) {
    return "A trim must end after it starts";
  }
  if (
    !Number.isInteger(tuneCents) ||
    Number(tuneCents) < TUNE_CENTS_MIN ||
    Number(tuneCents) > TUNE_CENTS_MAX
  ) {
    return `Tuning must be a whole number of cents from ${TUNE_CENTS_MIN} to ${TUNE_CENTS_MAX}`;
  }
  return tuneKey === null || isNoteName(tuneKey)
    ? null
    : "The key isn't a note Romper knows";
}

/**
 * The rate that plays a sample at its tuned pitch: a sample tuned up plays
 * faster, and so shorter. Rounded, which at 44.1 kHz moves the pitch by a
 * fifth of a cent at most.
 */
export function tunedRate(sampleRate: number, tuneCents: number): number {
  if (tuneCents === 0) return sampleRate;
  const rate = sampleRate * 2 ** (tuneCents / 1200);
  return Math.round(rate / RATE_STEP_HZ) * RATE_STEP_HZ;
}

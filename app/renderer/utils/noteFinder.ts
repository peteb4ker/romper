import type { SampleEdit } from "@romper/shared/sampleEdit";

import type { NoteRequest, NoteResult } from "./noteWorker";

import { editedAudio, editKey } from "./editedAudio";
import { NOTE_SECONDS } from "./noteDetect";
import NoteWorker from "./noteWorker?worker&inline";

/** Started with the first sample to find a note in, then kept */
let worker: null | Worker = null;
let nextId = 0;
const waiting = new Map<number, (note: null | number) => void>();

/** Notes found, by buffer and trim */
const notes = new WeakMap<AudioBuffer, Map<string, Promise<null | number>>>();

/**
 * The note a sample settles on at its original pitch, as trimmed: a MIDI
 * number with a fraction, or null when it has no clear one. `buffer` is the
 * file as decoded, and `fileRate` its own sample rate.
 */
export function findNote(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  edit: SampleEdit,
  fileRate?: null | number,
): Promise<null | number> {
  const trim = { ...edit, tuneCents: 0 };
  const key = editKey(trim);
  const found = notes.get(buffer) ?? new Map<string, Promise<null | number>>();
  notes.set(buffer, found);
  const known = found.get(key);
  if (known) return known;
  const note = ask(editedAudio(ctx, buffer, trim, fileRate));
  found.set(key, note);
  return note;
}

function ask(buffer: AudioBuffer): Promise<null | number> {
  const request: NoteRequest = {
    audio: buffer
      .getChannelData(0)
      .slice(0, Math.ceil(NOTE_SECONDS * buffer.sampleRate)),
    id: nextId++,
    sampleRate: buffer.sampleRate,
  };
  return new Promise((resolve) => {
    waiting.set(request.id, resolve);
    startWorker().postMessage(request, [request.audio.buffer as ArrayBuffer]);
  });
}

function startWorker(): Worker {
  if (worker) return worker;
  worker = new NoteWorker();
  worker.onmessage = ({ data }: MessageEvent<NoteResult>) => {
    waiting.get(data.id)?.(data.note);
    waiting.delete(data.id);
  };
  // A sample it can't answer for has no clear note, rather than no answer
  worker.onerror = (event) => {
    console.warn("[noteFinder] Couldn't look for a note:", event.message);
    for (const resolve of waiting.values()) resolve(null);
    waiting.clear();
  };
  return worker;
}

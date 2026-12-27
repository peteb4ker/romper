// Finds notes off the main thread: a sample takes tens of milliseconds, and
// a voice holds twelve
import { detectNote } from "./noteDetect";

export interface NoteRequest {
  audio: Float32Array;
  id: number;
  sampleRate: number;
}

export interface NoteResult {
  id: number;
  note: null | number;
}

globalThis.onmessage = ({ data }: MessageEvent<NoteRequest>) => {
  const { audio, id, sampleRate } = data;
  const result: NoteResult = { id, note: detectNote(audio, sampleRate) };
  globalThis.postMessage(result);
};

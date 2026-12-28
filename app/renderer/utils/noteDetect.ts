// Finds the note a drum or one-shot settles on, for tuning it to a key
// (docs/developer/trim-and-tune.md). Pure arithmetic: noteWorker.ts runs it.

/** The highest and lowest notes looked for */
const HIGHEST_HZ = 1200;
const LOWEST_HZ = 28;

/** Audio looked at: enough for the note, and quick for a long loop */
export const NOTE_SECONDS = 1.5;

const WINDOW_SECONDS = 0.1;
const HOP_SECONDS = 0.01;

/** How alike a window and the same window a period later must be */
const MIN_LIKENESS = 0.7;

/**
 * How much of the sound, by loudness, must hold the note. High on purpose:
 * tuning is for sounds that plainly have a pitch, and a sample left alone is
 * better than one tuned from a wrong note.
 */
const MIN_CONFIDENCE = 0.8;
const MIN_WINDOWS = 3;

/** One window's pitch */
interface Pitch {
  energy: number;
  likeness: number;
  /** MIDI note number, with a fraction */
  midi: number;
}

interface Range {
  /** Shortest and longest periods, in frames */
  longest: number;
  shortest: number;
}

/**
 * The note as a MIDI number with a fraction, or null when there's no clear
 * one: noise, a pitch that keeps moving, or a tone out of range.
 */
export function detectNote(
  audio: Float32Array,
  sampleRate: number,
): null | number {
  const step = Math.max(1, Math.round(sampleRate / 11025));
  const rate = sampleRate / step;
  const start = audio.subarray(0, Math.round(NOTE_SECONDS * sampleRate));
  const data = averageEvery(start, step);
  const window = Math.min(
    Math.round(WINDOW_SECONDS * rate),
    Math.floor(data.length / 2),
  );
  if (window < rate * 0.03) return null;
  const { pitches, total } = pitchesOf(data, rate, window);
  if (pitches.length < MIN_WINDOWS) return null;

  const held = longestHeld(pitches);
  // Averaging takes hiss out of the windows, but it's heard, so it counts
  const notHiss = Math.min(1, powerOf(data) / powerOf(start));
  const pitched =
    (notHiss * pitches.reduce((sum, p) => sum + p.energy, 0)) / total;
  // Up to a quarter may be a click or a sweep: a kick starts with one
  if (held.share * Math.min(1, pitched * 1.3) < MIN_CONFIDENCE) return null;
  const note = lowestSounding(data, rate, settledPitch(pitches, held.midi));
  return note === null || note > hzToMidi(HIGHEST_HZ) ? null : note;
}

/** Lower the rate by averaging each `step` frames */
function averageEvery(audio: Float32Array, step: number): Float32Array {
  const out = new Float32Array(Math.floor(audio.length / step));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let k = 0; k < step; k++) sum += audio[i * step + k];
    out[i] = sum / step;
  }
  return out;
}

function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

/**
 * How alike a window and the audio `lag` frames later are, from -1 to 1:
 * normalized autocorrelation, so a decaying hit isn't marked down
 */
function likenessAt(
  data: Float32Array,
  at: number,
  window: number,
  lag: number,
): number {
  let product = 0;
  let power = 0;
  for (let i = at; i < at + window; i++) {
    const a = data[i];
    const b = i + lag < data.length ? data[i + lag] : 0;
    product += a * b;
    power += a * a + b * b;
  }
  return power > 0 ? (2 * product) / power : 0;
}

/** The pitch held longest, by loudness, and its share of the sound */
function longestHeld(pitches: Pitch[]): { midi: number; share: number } {
  const total = pitches.reduce((sum, p) => sum + Math.sqrt(p.energy), 0);
  let best = { midi: 0, weight: 0 };
  for (const { midi } of pitches) {
    let weight = 0;
    let sum = 0;
    for (const other of pitches) {
      if (Math.abs(other.midi - midi) >= 0.6) continue;
      const w = Math.sqrt(other.energy) * other.likeness;
      weight += w;
      sum += w * other.midi;
    }
    if (weight > best.weight) best = { midi: sum / weight, weight };
  }
  return { midi: best.midi, share: best.weight / total };
}

/**
 * The lowest harmonic of a pitch that's really there. Two or three tones
 * together, as in a 909 tom, repeat at a note below all of them. Null when
 * that harmonic is another note, not an octave: which one it is isn't certain.
 */
function lowestSounding(
  data: Float32Array,
  rate: number,
  midi: number,
): null | number {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const frames = Math.min(data.length, Math.round(rate / 2));
  const powers: number[] = [];
  for (let n = 1; n <= 6 && n * hz < rate / 2; n++) {
    powers.push(powerAt(data, frames, (2 * Math.PI * n * hz) / rate));
  }
  const floor = 0.03 * Math.max(...powers);
  const harmonic =
    Math.max(
      0,
      powers.findIndex((power) => power >= floor),
    ) + 1;
  const octaves = Math.log2(harmonic);
  return Number.isInteger(octaves) ? midi + 12 * octaves : null;
}

/** A window's pitch, or null if it has none */
function pitchAt(
  data: Float32Array,
  rate: number,
  at: number,
  window: number,
  range: Range,
): null | Omit<Pitch, "energy"> {
  const longest = Math.min(range.longest, window - 2);
  const likeness = new Float32Array(longest + 2);
  for (let lag = 1; lag <= longest + 1; lag++) {
    likeness[lag] = likenessAt(data, at, window, lag);
  }
  // Every sound is like itself a frame later: start past the first dip
  let from = 1;
  while (from < longest && likeness[from] > 0) from++;
  let best = 0;
  for (let lag = from; lag <= longest; lag++) {
    best = Math.max(best, likeness[lag]);
  }
  if (best < MIN_LIKENESS) return null;
  // The first peak nearly as good as the best: later ones are its multiples
  for (let lag = from + 1; lag < longest; lag++) {
    const here = likeness[lag];
    const before = likeness[lag - 1];
    const after = likeness[lag + 1];
    if (here <= 0.9 * best || here < before || here < after) continue;
    if (lag < range.shortest) return null;
    const curve = before - 2 * here + after;
    const offset = curve === 0 ? 0 : (0.5 * (before - after)) / curve;
    return { likeness: here, midi: hzToMidi(rate / (lag + offset)) };
  }
  return null;
}

/** Each window's pitch, for those with one, and the whole sound's energy */
function pitchesOf(
  data: Float32Array,
  rate: number,
  window: number,
): { pitches: Pitch[]; total: number } {
  const range: Range = {
    longest: Math.ceil(rate / LOWEST_HZ),
    shortest: Math.floor(rate / HIGHEST_HZ),
  };
  const hop = Math.round(HOP_SECONDS * rate);
  const pitches: Pitch[] = [];
  let total = 0;
  for (let at = 0; at + window < data.length; at += hop) {
    const size = Math.min(window, Math.floor((data.length - at) / 2));
    if (size < rate * 0.025) break;
    let energy = 0;
    for (let i = at; i < at + size; i++) energy += data[i] ** 2;
    total += energy;
    if (energy / size < 1e-6) continue; // silence
    const pitch = pitchAt(data, rate, at, size, range);
    if (pitch) pitches.push({ ...pitch, energy });
  }
  return { pitches, total };
}

/** The power of one frequency (radians a frame) in the first frames */
function powerAt(data: Float32Array, frames: number, omega: number): number {
  let re = 0;
  let im = 0;
  for (let i = 0; i < frames; i++) {
    const fade = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / frames);
    re += data[i] * fade * Math.cos(omega * i);
    im += data[i] * fade * Math.sin(omega * i);
  }
  return re * re + im * im;
}

/** The mean square of the audio */
function powerOf(audio: Float32Array): number {
  let sum = 0;
  for (const value of audio) sum += value * value;
  return sum / audio.length;
}

/** Where the held pitch ends up: a kick starts high and falls to its note */
function settledPitch(pitches: Pitch[], held: number): number {
  const last = Math.max(3, Math.ceil(pitches.length / 2));
  const near = pitches
    .map((p) => p.midi)
    .filter((midi) => Math.abs(midi - held) < 1)
    .slice(-last)
    .sort((a, b) => a - b);
  return near[Math.floor(near.length / 2)] ?? held;
}

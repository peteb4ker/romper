import { describe, expect, it } from "vitest";

import { detectNote } from "../noteDetect";

const RATE = 44100;

type Sound = (t: number) => number;

const midiOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);

const hear = (sound: Sound, seconds = 0.5, rate = RATE) =>
  detectNote(
    Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) =>
      sound(i / rate),
    ),
    rate,
  );

const decay =
  (sound: Sound, speed: number): Sound =>
  (t) =>
    sound(t) * Math.exp(-t * speed);

const tone =
  (hz: number): Sound =>
  (t) =>
    Math.sin(2 * Math.PI * hz * t);

/** Noise that's the same on every run (mulberry32) */
function noise(seed: number): Sound {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

describe("[UC-38] finding a sample's note", () => {
  it.each([41.2, 65.4, 110, 233.1, 440, 880])(
    "hears a decaying %d Hz tone within a tenth of a semitone",
    (hz) => {
      const note = hear(decay(tone(hz), 5));
      expect(note).not.toBeNull();
      expect(Math.abs(note! - midiOf(hz))).toBeLessThan(0.1);
    },
  );

  it.each([22050, 48000, 96000])("hears the same note at %d Hz", (rate) => {
    expect(hear(decay(tone(110), 4), 0.5, rate)).toBeCloseTo(45, 1);
  });

  it("hears where a kick settles, not where it starts", () => {
    const kick: Sound = (t) =>
      Math.sin(2 * Math.PI * (49 * t + 4 * (1 - Math.exp(-t * 40))));
    const note = hear(decay(kick, 4), 0.8);
    expect(Math.abs(note! - midiOf(49))).toBeLessThan(0.3);
  });

  it("hears a bass's note, not its overtones", () => {
    const bass: Sound = (t) =>
      0.5 * tone(55)(t) + 0.4 * tone(110)(t) + 0.3 * tone(165)(t);
    expect(hear(decay(bass, 3))).toBeCloseTo(33, 1);
  });

  it("doesn't put two tones together at a note below both", () => {
    // They repeat every 50 Hz, where nothing sounds
    const tom: Sound = (t) => tone(100)(t) + 0.6 * tone(150)(t);
    expect(hear(decay(tom, 6))).toBeCloseTo(midiOf(100), 0);
  });

  it("says nothing when two notes could be it", () => {
    // They repeat at 100 Hz, a fifth away from the lower of them
    const chord: Sound = (t) => tone(300)(t) + 0.6 * tone(400)(t);
    expect(hear(decay(chord, 3))).toBeNull();
  });

  it("says nothing about a pitch heard in only part of the sound", () => {
    const hiss = noise(3);
    const half: Sound = (t) => (t < 0.3 ? tone(110)(t) : 1.2 * hiss(t));
    expect(hear(half, 0.6)).toBeNull();
  });

  it("says nothing about noise", () => {
    expect(hear(decay(noise(1), 8))).toBeNull();
    expect(hear(decay(noise(2), 40), 0.15)).toBeNull();
  });

  it("says nothing about a tone too high to be sure of", () => {
    expect(hear(tone(3000))).toBeNull();
  });

  it("says nothing about a pitch that never settles", () => {
    const sweep: Sound = (t) => Math.sin(2 * Math.PI * (100 * t + 900 * t * t));
    expect(hear(sweep, 0.6)).toBeNull();
  });

  it("says nothing about silence, or a sample too short to tell", () => {
    expect(hear(() => 0)).toBeNull();
    expect(hear(tone(110), 0.02)).toBeNull();
    expect(detectNote(new Float32Array(0), RATE)).toBeNull();
  });
});

import { NO_SAMPLE_EDIT } from "@romper/shared/sampleEdit.js";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { decodeWav, encodeWav } from "../wavCodec.js";
import {
  CONVERSION_VERSION,
  convertWav,
  type WavConversion,
} from "../wavConversion.js";

/** The converted files' bytes, as one hash */
function converted(): string {
  const base: WavConversion = { bitDepth: 16, channels: 2, sampleRate: 44100 };
  const hash = createHash("sha256");
  for (const to of [
    base,
    { ...base, sampleRate: 48000 },
    { ...base, channels: 1 },
    { ...base, gainDb: -6 },
  ]) {
    hash.update(convertWav(source(), to).bytes);
  }
  return hash.digest("hex").slice(0, 16);
}

/** Stereo ramps at 48 kHz: plain arithmetic, the same on every computer */
function source(): Buffer {
  const channel = (step: number) =>
    Float32Array.from(
      { length: 480 },
      (_, i) => ((i * step) % 200) / 128 - 0.75,
    );
  return Buffer.from(encodeWav([channel(3), channel(7)], 48000, 24));
}

describe("[UC-34] [Q-08] the bytes convertWav gives", () => {
  // If this fails, converted files have changed: add 1 to CONVERSION_VERSION
  // so that cards get the new ones, and record the new hash under it here
  it("are the ones this conversion version stands for", () => {
    const bytesOf: Record<number, string> = {
      1: "7dcfada7210edb59",
      2: "bbe041264252ac3c",
    };
    expect(converted()).toBe(bytesOf[CONVERSION_VERSION]);
  });
});

describe("[UC-38] a trimmed or tuned sample", () => {
  const RATE = 44100;
  const to: WavConversion = { bitDepth: 16, sampleRate: RATE };
  const sine = (hz: number, frames: number) =>
    Float32Array.from(
      { length: frames },
      (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / RATE),
    );
  const wavOf = (channels: Float32Array[]) =>
    Buffer.from(encodeWav(channels, RATE, 16));
  const samplesOf = (bytes: Uint8Array) =>
    decodeWav(Buffer.from(bytes)).channelData;

  it("gives today's bytes when it has neither", () => {
    const file = wavOf([sine(220, 4410)]);
    const plain = Buffer.from(convertWav(file, to).bytes);
    for (const edit of [
      NO_SAMPLE_EDIT,
      { ...NO_SAMPLE_EDIT, tuneKey: "C" as const },
    ]) {
      expect(plain.equals(convertWav(file, { ...to, edit }).bytes)).toBe(true);
    }
  });

  it("keeps exactly the trimmed part", () => {
    const tone = sine(220, 8820);
    const [kept] = samplesOf(
      convertWav(wavOf([tone]), {
        ...to,
        edit: { ...NO_SAMPLE_EDIT, trimEndFrames: 6000, trimStartFrames: 1000 },
      }).bytes,
    );
    expect(kept).toHaveLength(5000);
    expect(kept[0]).toBe(0);
    for (let i = 100; i < 4900; i += 97) {
      expect(kept[i]).toBeCloseTo(tone[1000 + i], 3);
    }
  });

  it("is an octave higher and half as long, tuned up by 12", () => {
    const [heard] = samplesOf(
      convertWav(wavOf([sine(220, 8820)]), {
        ...to,
        edit: { ...NO_SAMPLE_EDIT, tuneCents: 1200 },
      }).bytes,
    );
    expect(heard).toHaveLength(4410);
    const wanted = sine(440, 4410);
    for (let i = 200; i < 4200; i += 53) {
      expect(heard[i]).toBeCloseTo(wanted[i], 2);
    }
  });

  it("trims every channel alike", () => {
    const channels = samplesOf(
      convertWav(wavOf([sine(220, 8820), sine(330, 8820)]), {
        ...to,
        edit: {
          trimEndFrames: 5000,
          trimStartFrames: 0,
          tuneCents: -300,
          tuneKey: "A",
        },
      }).bytes,
    );
    expect(channels).toHaveLength(2);
    expect(channels[0]).toHaveLength(channels[1].length);
    // Tuned down, it lasts longer
    expect(channels[0].length).toBeGreaterThan(5900);
  });
});

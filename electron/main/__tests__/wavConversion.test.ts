import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import { encodeWav } from "../wavCodec.js";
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

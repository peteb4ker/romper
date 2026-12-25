// @vitest-environment node
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

import { getAudioMetadata, getAudioMetadataAsync } from "../audioUtils.js";
import { decodeSampleFile } from "../sampleDecoder.js";
import { decodeWav } from "../wavCodec.js";
import { CONVERSION_VERSION, convertSample } from "../wavConversion.js";

// The same sounds in each format, made with ffmpeg from the two WAVs
const FIXTURES = path.resolve("tests/fixtures/formats");
const fixture = (name: string) => path.join(FIXTURES, name);
const read = (name: string) => fs.readFileSync(fixture(name));

function largestDifference(a: Float32Array, b: Float32Array): number {
  let largest = 0;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    largest = Math.max(largest, Math.abs((a[i] ?? 0) - (b[i] ?? 0)));
  }
  return largest;
}

describe("[UC-19] reading the header of each sample format", () => {
  it.each([
    ["stereo.aiff", { bitDepth: 24, channels: 2, fileType: "aiff" }],
    ["stereo.flac", { bitDepth: 24, channels: 2, fileType: "flac" }],
    ["stereo.mp3", { bitDepth: undefined, channels: 2, fileType: "mp3" }],
  ])("reads %s", async (name, expected) => {
    const metadata = getAudioMetadata(fixture(name));
    expect(metadata.error).toBeUndefined();
    expect(metadata.data).toMatchObject({
      channels: expected.channels,
      fileType: expected.fileType,
      frames: 9600,
      sampleRate: 48000,
    });
    expect(metadata.data?.bitDepth).toBe(expected.bitDepth);
    expect(metadata.data?.duration).toBeCloseTo(0.2);
    expect(await getAudioMetadataAsync(fixture(name))).toEqual(metadata);
  });

  it("reads a mono MP3's length without the silence LAME adds", () => {
    expect(getAudioMetadata(fixture("mono.mp3")).data).toMatchObject({
      channels: 1,
      frames: 8820,
      sampleRate: 44100,
    });
  });

  it.each([
    ["mono-8bit.aif", 8, "pcm"],
    ["mono-sowt.aifc", 16, "pcm"],
    ["mono-float.aifc", 32, "float"],
  ])("reads %s", (name, bitDepth, encoding) => {
    expect(getAudioMetadata(fixture(name)).data).toMatchObject({
      bitDepth,
      channels: 1,
      encoding,
      frames: 8820,
    });
  });

  it("says so when a file isn't what its extension says", () => {
    const dir = fs.mkdtempSync(path.join(FIXTURES, "..", "tmp-"));
    try {
      for (const [extension, reason] of [
        ["aiff", "Not an AIFF file"],
        ["flac", "Not a FLAC file"],
        ["mp3", "Not an MP3 file"],
      ]) {
        const file = path.join(dir, `wrong.${extension}`);
        fs.copyFileSync(fixture("mono.wav"), file);
        const metadata = getAudioMetadata(file);
        expect(metadata.success).toBe(false);
        expect(metadata.error).toContain(reason);
        fs.writeFileSync(file, "");
        expect(getAudioMetadata(file).success).toBe(false);
      }
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });
});

describe("[UC-34] decoding each sample format", () => {
  it.each([
    ["stereo.aiff", "aiff", "stereo.wav"],
    ["stereo.flac", "flac", "stereo.wav"],
    ["mono.flac", "flac", "mono.wav"],
    ["mono-8bit.aif", "aiff", "mono-8bit.wav"],
    ["mono-sowt.aifc", "aiff", "mono.wav"],
  ] as const)("gives %s the samples of its WAV", async (name, type, wav) => {
    const decoded = await decodeSampleFile(read(name), type);
    const expected = decodeWav(read(wav));
    expect(decoded.sampleRate).toBe(expected.sampleRate);
    expect(decoded.channelData).toHaveLength(expected.channelData.length);
    // Exactly the same: neither format loses anything
    const to = { bitDepth: 24 } as const;
    expect(
      Buffer.from(
        (await convertSample(read(name), { ...to, from: type })).bytes,
      ).equals(Buffer.from((await convertSample(read(wav), to)).bytes)),
    ).toBe(true);
  });

  it("decodes a float AIFF", async () => {
    const decoded = await decodeSampleFile(read("mono-float.aifc"), "aiff");
    const expected = decodeWav(read("mono.wav"));
    expect(
      largestDifference(decoded.channelData[0], expected.channelData[0]),
    ).toBeLessThan(0.0001);
  });

  it.each(["mono", "stereo"])(
    "decodes a %s MP3 in time with its WAV",
    async (name) => {
      const decoded = await decodeSampleFile(read(`${name}.mp3`), "mp3");
      const expected = decodeWav(read(`${name}.wav`));
      expect(decoded.sampleRate).toBe(expected.sampleRate);
      expect(decoded.channelData).toHaveLength(expected.channelData.length);
      decoded.channelData.forEach((channel, i) => {
        expect(channel).toHaveLength(expected.channelData[i].length);
        // Away from the edges, where MP3 smears the sudden start and end
        expect(
          largestDifference(
            channel.subarray(2000, 6000),
            expected.channelData[i].subarray(2000, 6000),
          ),
        ).toBeLessThan(0.05);
      });
    },
  );

  it("plays what's there of a file that was cut off", async () => {
    for (const [name, type] of [
      ["stereo.aiff", "aiff"],
      ["stereo.flac", "flac"],
      ["stereo.mp3", "mp3"],
    ] as const) {
      const whole = read(name);
      const part = Buffer.from(whole.subarray(0, whole.length * 0.75));
      const decoded = await decodeSampleFile(part, type);
      expect(decoded.channelData[0].length).toBeGreaterThan(1000);
      expect(decoded.channelData[0].length).toBeLessThan(9600);
    }
  });

  it("keeps each version's converted bytes the same", async () => {
    // If this fails, a decoder now gives different samples: add 1 to
    // CONVERSION_VERSION, so that cards get the new files, and record the
    // new hash under it here
    const hash = createHash("sha256");
    for (const [name, from] of [
      ["stereo.aiff", "aiff"],
      ["stereo.flac", "flac"],
      ["stereo.mp3", "mp3"],
      ["mono.flac", "flac"],
      ["mono.mp3", "mp3"],
    ] as const) {
      const to = {
        bitDepth: 16,
        channels: 1,
        from,
        sampleRate: 44100,
      } as const;
      hash.update((await convertSample(read(name), to)).bytes);
    }
    const bytesOf: Record<number, string> = { 2: "5a974135d6ffb435" };
    expect(hash.digest("hex").slice(0, 16)).toBe(bytesOf[CONVERSION_VERSION]);
  });
});

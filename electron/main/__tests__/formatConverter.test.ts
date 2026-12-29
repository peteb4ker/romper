import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { writeWavFile } from "../../../tests/utils/wavFiles";
import { encodeTestWav, sine } from "../../../tests/validation/support/wav";
import { getAudioMetadata, validateSampleFormat } from "../audioUtils";
import {
  type ConversionOptions,
  convertSampleToRampleFormat,
  convertToRampleDefault,
} from "../formatConverter";
import { decodeWav } from "../wavCodec";

// Real files, converted and read back. Decoding, resampling and encoding
// have their own tests (wavCodec, resample, wavConversion).
describe("[UC-34] formatConverter", () => {
  let dir: string;
  let input: string;
  let output: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "romper-format-converter-"));
    input = path.join(dir, "input.wav");
    output = path.join(dir, "output.wav");
  });

  afterEach(() => {
    fs.rmSync(dir, { force: true, recursive: true });
  });

  /** Write a 0.1 s, 16-bit input file, one tone per channel */
  function writeTones(
    tones: { amplitude?: number; hz: number }[],
    rate = 44100,
  ): Float64Array[] {
    const channels = tones.map(({ amplitude, hz }) =>
      sine(hz, 0.1, rate, amplitude),
    );
    fs.writeFileSync(
      input,
      encodeTestWav(channels, {
        bitDepth: 16,
        encoding: "pcm",
        sampleRate: rate,
      }),
    );
    return channels;
  }

  /** Convert the input file, and read the output back */
  async function convert(options?: ConversionOptions) {
    const result = await convertSampleToRampleFormat(input, output, options);
    expect(result.error).toBeUndefined();
    return { ...decodeWav(fs.readFileSync(output)), result: result.data! };
  }

  function expectSamples(actual: Float32Array, expected: number[]) {
    expected.forEach((value, i) => {
      expect(actual[i], `sample ${i}`).toBeCloseTo(value, 2);
    });
  }

  const TONE = [{ hz: 440 }];
  const STEREO = [{ hz: 440 }, { hz: 880 }];

  describe("channels", () => {
    it("mixes stereo down to the average of its channels", async () => {
      const [left, right] = writeTones(STEREO);

      const { channelData, result } = await convert({
        forceMonoConversion: true,
      });

      expect(result.originalFormat.channels).toBe(2);
      expect(result.convertedFormat.channels).toBe(1);
      expect(channelData).toHaveLength(1);
      expect(channelData[0]).toHaveLength(left.length);
      expectSamples(
        channelData[0],
        Array.from({ length: 50 }, (_, i) => (left[i] + right[i]) / 2),
      );
    });

    it("copies mono to every channel asked for", async () => {
      const [mono] = writeTones(TONE);

      const { channelData, result } = await convert({ targetChannels: 2 });

      expect(result.convertedFormat.channels).toBe(2);
      expect(channelData).toHaveLength(2);
      for (const channel of channelData) {
        expectSamples(channel, [...mono.slice(0, 50)]);
      }
    });

    it("leaves channels the source doesn't have silent", async () => {
      writeTones(STEREO);

      const { channelData } = await convert({ targetChannels: 3 });

      expect(channelData[2].every((sample) => sample === 0)).toBe(true);
    });

    it("keeps stereo unless told otherwise", async () => {
      writeTones(STEREO);

      expect((await convert()).channelData).toHaveLength(2);
    });

    it("keeps no more channels than the Rample plays", async () => {
      writeTones([...STEREO, ...STEREO]);

      const { result } = await convert();

      expect(result.originalFormat.channels).toBe(4);
      expect(result.convertedFormat.channels).toBe(2);
    });
  });

  describe("[UC-24] gain", () => {
    it.each([
      { amplitude: 0.1, gainDb: 6 },
      { amplitude: 0.9, gainDb: -6 },
      { amplitude: 0.9, gainDb: 0 },
      // Would go past full scale, so it's held there
      { amplitude: 0.9, gainDb: 20 },
    ])("of $gainDb dB on a level of $amplitude", async (tone) => {
      const [data] = writeTones([{ amplitude: tone.amplitude, hz: 440 }]);

      const { channelData } = await convert({ gainDb: tone.gainDb });

      const factor = 10 ** (tone.gainDb / 20);
      expectSamples(
        channelData[0],
        Array.from(data.slice(0, 100), (v) =>
          Math.max(-1, Math.min(1, v * factor)),
        ),
      );
    });
  });

  it.each([22050, 44100, 48000])(
    "gives a %d Hz file the same length at 44.1 kHz",
    async (rate) => {
      writeTones(TONE, rate);

      const { channelData, result, sampleRate } = await convert();

      expect(result.originalFormat.sampleRate).toBe(rate);
      expect(result.convertedFormat.sampleRate).toBe(44100);
      expect(sampleRate).toBe(44100);
      expect(channelData[0]).toHaveLength(4410);
    },
  );

  it("describes the files, making the output's folder", async () => {
    writeTones(TONE);
    output = path.join(dir, "nested", "deep", "output.wav");

    const { result } = await convert();

    expect(result.duration).toBeCloseTo(0.1, 5);
    expect(result).toMatchObject({
      fileSize: fs.statSync(output).size,
      inputPath: input,
      outputPath: output,
    });
  });

  it("doesn't write output the file already holds (#650)", async () => {
    writeTones(TONE);
    await convert();
    // A write renames a new file into place, so the inode would change
    const before = fs.statSync(output, { bigint: true });

    await convert();

    const after = fs.statSync(output, { bigint: true });
    expect([after.ino, after.mtimeNs]).toEqual([before.ino, before.mtimeNs]);
  });

  describe("refuses", () => {
    it.each<[string, ConversionOptions]>([
      ["Target bit depth 32 not supported", { targetBitDepth: 32 }],
      ["Target sample rate 96000 not supported", { targetSampleRate: 96000 }],
    ])("a format the Rample doesn't play: %s", async (error, options) => {
      writeTones(TONE);

      const result = await convertSampleToRampleFormat(input, output, options);

      expect(result.success).toBe(false);
      expect(result.error).toContain(error);
      expect(fs.existsSync(output)).toBe(false);
    });

    it("a missing input file", async () => {
      const result = await convertSampleToRampleFormat(input, output);

      expect(result.success).toBe(false);
      expect(result.error).toContain("Input file does not exist");
    });

    it("a file it can't read", async () => {
      fs.writeFileSync(input, "this is not a wav file at all");

      const result = await convertSampleToRampleFormat(input, output);

      expect(result.success).toBe(false);
      expect(result.error).toContain("Failed to read input file metadata");
    });

    it("an output it can't write", async () => {
      writeTones(TONE);

      // A file where the output's folder should go
      const result = await convertSampleToRampleFormat(
        input,
        path.join(input, "output.wav"),
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain("Audio conversion failed");
    });
  });

  describe("convertToRampleDefault", () => {
    it.each([
      { channels: 1, mono: true },
      { channels: 2, mono: false },
    ])(
      "writes a file the Rample plays as it is: $channels channels when forced to mono is $mono",
      async ({ channels, mono }) => {
        writeWavFile(input, { bits: 24, channels: 2, rate: 48000 });
        expect(validateSampleFormat(input).data?.isValid).toBe(false);

        const result = await convertToRampleDefault(input, output, mono, -3);

        const format = { bitDepth: 16, channels, sampleRate: 44100 };
        expect(result.data?.convertedFormat).toEqual(format);
        expect(getAudioMetadata(output).data).toMatchObject(format);
        expect(validateSampleFormat(output).data?.isValid).toBe(true);
      },
    );
  });
});

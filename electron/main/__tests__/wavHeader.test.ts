import { describe, expect, it } from "vitest";

import { chunk, fmtChunk, riff } from "../../../tests/utils/wavFiles";
import { decodeSamples as decodeWavSamples } from "../wavCodec";
import { parseWavHeader } from "../wavHeader";

/** Four 16-bit samples */
const pcm16 = (() => {
  const data = Buffer.alloc(8);
  [0, 16384, -16384, 32767].forEach((v, i) => data.writeInt16LE(v, i * 2));
  return data;
})();

function decodeSamples(buffer: Buffer): number[] {
  const header = parse(buffer);
  if (!header.success || !header.data) throw new Error(header.error);
  return [...decodeWavSamples(buffer, header.data).channelData[0]];
}

function parse(buffer: Buffer) {
  return parseWavHeader(
    (offset, length) => buffer.subarray(offset, offset + length),
    buffer.length,
  );
}

const PLAIN = riff(fmtChunk({ bits: 16, tag: 1 }), chunk("data", pcm16));

describe("parseWavHeader", () => {
  it("reads a plain PCM file", () => {
    expect(parse(PLAIN)).toEqual({
      data: {
        bitDepth: 16,
        blockAlign: 2,
        channels: 1,
        dataOffset: 44,
        dataSize: 8,
        encoding: "pcm",
        extensible: false,
        sampleRate: 44100,
      },
      success: true,
    });
  });

  it.each([
    [
      "a JUNK chunk first",
      riff(
        chunk("JUNK", Buffer.alloc(28)),
        fmtChunk({ bits: 16, tag: 1 }),
        chunk("data", pcm16),
      ),
    ],
    [
      "a junk chunk between fmt and data (as in the factory kits)",
      riff(
        fmtChunk({ bits: 16, tag: 1 }),
        chunk("junk", Buffer.alloc(36)),
        chunk("data", pcm16),
      ),
    ],
    [
      "an 18-byte fmt chunk",
      riff(fmtChunk({ bits: 16, fmtSize: 18, tag: 1 }), chunk("data", pcm16)),
    ],
    [
      "an odd-sized chunk with its pad byte",
      riff(
        fmtChunk({ bits: 16, tag: 1 }),
        chunk("LIST", Buffer.from("odd", "ascii")),
        chunk("data", pcm16),
      ),
    ],
    [
      "a bext chunk first",
      riff(
        chunk("bext", Buffer.alloc(602)),
        fmtChunk({ bits: 16, tag: 1 }),
        chunk("data", pcm16),
      ),
    ],
  ])("finds the format and samples past %s", (_label, buffer) => {
    const header = parse(buffer);
    expect(header.success).toBe(true);
    expect(header.data).toMatchObject({ bitDepth: 16, encoding: "pcm" });
    expect(decodeSamples(buffer)).toEqual(decodeSamples(PLAIN));
  });

  it("reads WAVE_FORMAT_EXTENSIBLE PCM and flags it", () => {
    const buffer = riff(
      fmtChunk({ bits: 16, fmtSize: 40, subFormat: 1, tag: 0xfffe }),
      chunk("data", pcm16),
    );

    expect(parse(buffer).data).toMatchObject({
      bitDepth: 16,
      encoding: "pcm",
      extensible: true,
    });
    expect(decodeSamples(buffer)).toEqual(decodeSamples(PLAIN));
  });

  it("reads IEEE float, plain or extensible", () => {
    const floats = Buffer.alloc(8);
    floats.writeFloatLE(0.5, 0);
    floats.writeFloatLE(-0.25, 4);
    for (const format of [
      { bits: 32, tag: 3 },
      { bits: 32, fmtSize: 40 as const, subFormat: 3, tag: 0xfffe },
    ]) {
      const buffer = riff(fmtChunk(format), chunk("data", floats));
      expect(parse(buffer).data?.encoding).toBe("float");
      expect(decodeSamples(buffer)).toEqual([0.5, -0.25]);
    }
  });

  it("rejects compressed encodings with a reason", () => {
    const adpcm = riff(fmtChunk({ bits: 4, tag: 2 }), chunk("data", pcm16));
    expect(parse(adpcm)).toEqual({
      error:
        "Unsupported WAV encoding (format 0x0002); only uncompressed PCM or float can be used",
      success: false,
    });
  });

  it("rejects bit depths it can't decode", () => {
    const twelveBit = riff(
      fmtChunk({ bits: 12, tag: 1 }),
      chunk("data", pcm16),
    );
    expect(parse(twelveBit).error).toBe("Unsupported bit depth (12-bit PCM)");
  });

  it.each([
    ["not RIFF", Buffer.from("not a wav file at all"), "Not a WAV file"],
    ["no fmt chunk", riff(chunk("data", pcm16)), "No fmt chunk"],
    ["no data chunk", riff(fmtChunk({ bits: 16, tag: 1 })), "No sample data"],
  ])("explains a file that is %s", (_label, buffer, error) => {
    const header = parse(buffer);
    expect(header.success).toBe(false);
    expect(header.error).toContain(error);
  });

  // Nothing says which of the four bytes are the sample, so decoding them
  // could write noise to the card (#910)
  it.each([
    ["24-bit samples in 4 bytes", { bits: 24, blockAlign: 4, tag: 1 }],
    ["16-bit samples in 4 bytes", { bits: 16, blockAlign: 4, tag: 1 }],
    [
      "24-bit stereo samples in 4 bytes each",
      { bits: 24, blockAlign: 8, channels: 2, tag: 1 },
    ],
  ])("[UC-34] refuses padded frames: %s", (_label, format) => {
    const padded = riff(fmtChunk(format), chunk("data", Buffer.alloc(16)));
    expect(parse(padded).error).toBe(
      `Its header doesn't add up: ${format.bits}-bit samples stored in 4 bytes each. Export it again as a 16-bit or 24-bit WAV`,
    );
  });

  it("[UC-34] corrects a frame size too small to hold the samples (#910)", () => {
    const wrong = riff(
      fmtChunk({ bits: 16, blockAlign: 1, tag: 1 }),
      chunk("data", pcm16),
    );
    expect(parse(wrong)).toEqual(parse(PLAIN));
  });

  it("reads only the samples a truncated file has", () => {
    const truncated = PLAIN.subarray(0, PLAIN.length - 4);
    expect(parse(truncated).data?.dataSize).toBe(4);
  });
});

import type { SampleFileType } from "@romper/shared/sampleFiles.js";

import { aiffHeaderParser } from "./aiffHeader.js";
import { flacHeaderParser } from "./flacHeader.js";
import {
  type HeaderParser,
  type ReadBytes,
  runHeaderParser,
} from "./headerParser.js";
import { mp3HeaderParser } from "./mp3Header.js";
import { type DecodedWav, decodeSamples, decodeWav } from "./wavCodec.js";

/**
 * Decode a whole sample file, of any format Romper takes, to per-channel
 * floats. Throws with the reason if it can't be.
 *
 * MP3 and FLAC are decoded by mpg123 and libFLAC, compiled to WebAssembly,
 * so a file decodes to the same samples on every platform. They're loaded
 * only when a file needs them. The browser's own decoder isn't used, even
 * for previews: what you hear is what the card gets.
 */
export async function decodeSampleFile(
  input: Buffer,
  type: SampleFileType,
): Promise<DecodedWav> {
  switch (type) {
    case "aiff":
      return decodeAiff(input);
    case "flac":
      return decodeFlac(input);
    case "mp3":
      return decodeMp3(input);
    case "wav":
      return decodeWav(input);
  }
}

/** An AIFF's samples are a WAV's with the bytes the other way round */
function decodeAiff(input: Buffer): DecodedWav {
  const header = readHeader(input, aiffHeaderParser(input.length));
  const { bitDepth, channels, dataOffset, dataSize, encoding, sampleRate } =
    header;
  const samples = Buffer.from(
    input.subarray(dataOffset, dataOffset + dataSize),
  );
  if (bitDepth === 8) {
    // A WAV's 8-bit samples have 128 as silence
    if (!header.unsigned) {
      for (let i = 0; i < samples.length; i++) samples[i] ^= 0x80;
    }
  } else if (!header.littleEndian) {
    swapBytes(samples, bitDepth / 8);
  }
  return decodeSamples(samples, {
    bitDepth,
    blockAlign: channels * (bitDepth / 8),
    channels,
    dataOffset: 0,
    dataSize,
    encoding,
    extensible: false,
    sampleRate,
  });
}

async function decodeFlac(input: Buffer): Promise<DecodedWav> {
  const { bitDepth, start } = readHeader(input, flacHeaderParser());
  const { FLACDecoder } = await import("@wasm-audio-decoders/flac");
  const decoder = new FLACDecoder();
  await decoder.ready;
  try {
    const decoded = await decoder.decodeFile(input.subarray(start));
    if (decoded.samplesDecoded === 0) throw new Error("No FLAC audio found");
    // libFLAC's build divides every sample by the largest positive one, and
    // decodeWav divides negative ones by one more (see wavCodec.ts). On the
    // same scale, a FLAC converts to the same bytes as the WAV it was made of
    const largest = 2 ** (bitDepth - 1);
    const scale = (largest - 1) / largest;
    for (const channel of decoded.channelData) {
      for (let i = 0; i < channel.length; i++) {
        if (channel[i] < 0) channel[i] *= scale;
      }
    }
    return {
      channelData: decoded.channelData,
      sampleRate: decoded.sampleRate,
    };
  } finally {
    decoder.free();
  }
}

async function decodeMp3(input: Buffer): Promise<DecodedWav> {
  const { channels } = readHeader(input, mp3HeaderParser(input.length));
  const { MPEGDecoder } = await import("mpg123-decoder");
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    const decoded = decoder.decode(input);
    if (decoded.samplesDecoded === 0) throw new Error("No MP3 audio found");
    return {
      // It gives two channels even for a mono file, both the same
      channelData: decoded.channelData.slice(0, channels),
      sampleRate: decoded.sampleRate,
    };
  } finally {
    decoder.free();
  }
}

function readHeader<T>(input: Buffer, parser: HeaderParser<T>): T {
  const read: ReadBytes = (offset, length) =>
    input.subarray(offset, offset + length);
  const header = runHeaderParser(parser, read);
  if (!header.success || !header.data) throw new Error(header.error);
  return header.data;
}

/** Reverse the bytes of every sample, in place */
function swapBytes(samples: Buffer, bytesPerSample: number): void {
  if (bytesPerSample === 2) samples.swap16();
  else if (bytesPerSample === 4) samples.swap32();
  else if (bytesPerSample === 8) samples.swap64();
  else {
    // 24-bit: the outer two of each three
    for (let i = 0; i + 2 < samples.length; i += 3) {
      const first = samples[i];
      samples[i] = samples[i + 2];
      samples[i + 2] = first;
    }
  }
}

import { type HeaderParser, skipId3Tags } from "./headerParser.js";

export interface FlacHeader {
  bitDepth: number;
  channels: number;
  /** Null when the file doesn't say, as one streamed to disk may not */
  frames: null | number;
  sampleRate: number;
  /** Where the FLAC data starts, after any ID3 tags */
  start: number;
}

/** Read a FLAC file's format from its first block, STREAMINFO. */
export function* flacHeaderParser(): HeaderParser<FlacHeader> {
  const start = yield* skipId3Tags();
  const bytes = yield { length: 26, offset: start };
  if (bytes.toString("latin1", 0, 4) !== "fLaC") {
    return { error: "Not a FLAC file (no fLaC marker)", success: false };
  }
  // The block's type is the low 7 bits; STREAMINFO is 0 and always first
  if (bytes.length < 26 || (bytes[4] & 0x7f) !== 0) {
    return { error: "No STREAMINFO block", success: false };
  }
  // 20 bits of sample rate, 3 of channels - 1, 5 of bit depth - 1 and 36 of
  // length, from byte 18
  const packed = bytes.readUInt32BE(18);
  const sampleRate = packed >>> 12;
  if (sampleRate === 0) {
    return { error: "The STREAMINFO block has no rate", success: false };
  }
  const frames = (packed & 0xf) * 2 ** 32 + bytes.readUInt32BE(22);
  return {
    data: {
      bitDepth: ((packed >>> 4) & 0x1f) + 1,
      channels: ((packed >>> 9) & 0x7) + 1,
      frames: frames || null,
      sampleRate,
      start,
    },
    success: true,
  };
}

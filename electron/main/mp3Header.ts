import { type HeaderParser, skipId3Tags } from "./headerParser.js";

export interface Mp3Header {
  channels: number;
  /**
   * The audio's length. Exact when the encoder wrote it in the file's first
   * frame, as most do; otherwise worked out from the file's size, which is
   * close for a constant bitrate.
   */
  frames: number;
  sampleRate: number;
}

/** One MPEG audio frame's header */
interface Mp3Frame {
  channels: number;
  /** Bytes from this frame's start to the next one's */
  length: number;
  mpeg1: boolean;
  sampleRate: number;
  /** Samples per channel the frame decodes to */
  samples: number;
}

/** How far into the file's audio to look for the first frame */
const SEARCH_BYTES = 64 * 1024;
/** The ID3v1 tag some files end with */
const ID3V1_BYTES = 128;

// kbit/s by bitrate index 1 to 14, for layer III
const BITRATES_MPEG1 = [
  32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320,
];
const BITRATES_MPEG2 = [
  8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160,
];
const SAMPLE_RATES_MPEG1 = [44100, 48000, 32000];

/** Read an MP3 file's format from its first frame. */
export function* mp3HeaderParser(fileSize: number): HeaderParser<Mp3Header> {
  const start = yield* skipId3Tags();
  const bytes = yield { length: SEARCH_BYTES, offset: start };
  const atEnd = start + bytes.length >= fileSize;
  for (let at = 0; at + 4 <= bytes.length; at++) {
    const frame = parseFrame(bytes, at);
    if (!frame || !isFollowed(bytes, at, frame, atEnd)) continue;
    return {
      data: {
        channels: frame.channels,
        frames:
          writtenLength(bytes.subarray(at, at + frame.length), frame) ??
          estimatedLength(fileSize - start - at, frame),
        sampleRate: frame.sampleRate,
      },
      success: true,
    };
  }
  return { error: "Not an MP3 file (no MP3 audio found)", success: false };
}

function estimatedLength(audioBytes: number, frame: Mp3Frame): number {
  const count = Math.max(
    1,
    Math.round((audioBytes - ID3V1_BYTES) / frame.length),
  );
  return count * frame.samples;
}

/**
 * Whether another frame of the same kind follows, or the file ends there.
 * Two bytes that look like a frame's start turn up in other data too.
 */
function isFollowed(
  bytes: Buffer,
  at: number,
  frame: Mp3Frame,
  atEnd: boolean,
): boolean {
  const next = at + frame.length;
  if (next + 4 > bytes.length) return atEnd && next <= bytes.length;
  const following = parseFrame(bytes, next);
  // The end of a one-frame file: its ID3v1 tag
  if (!following) return bytes.toString("latin1", next, next + 3) === "TAG";
  return (
    following.mpeg1 === frame.mpeg1 && following.sampleRate === frame.sampleRate
  );
}

function parseFrame(bytes: Buffer, at: number): Mp3Frame | null {
  if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) return null;
  const version = (bytes[at + 1] >> 3) & 0x3; // 0 is 2.5, 2 is 2, 3 is 1
  const layer = (bytes[at + 1] >> 1) & 0x3; // 1 is layer III
  const bitrateIndex = bytes[at + 2] >> 4;
  const rateIndex = (bytes[at + 2] >> 2) & 0x3;
  if (
    version === 1 ||
    layer !== 1 ||
    bitrateIndex === 0 ||
    bitrateIndex === 15 ||
    rateIndex === 3
  ) {
    return null;
  }
  const mpeg1 = version === 3;
  const rateDivider = { 0: 4, 2: 2, 3: 1 }[version] ?? 1;
  const sampleRate = SAMPLE_RATES_MPEG1[rateIndex] / rateDivider;
  const bitrates = mpeg1 ? BITRATES_MPEG1 : BITRATES_MPEG2;
  const bitrate = bitrates[bitrateIndex - 1] * 1000;
  const samples = mpeg1 ? 1152 : 576;
  const padding = (bytes[at + 2] >> 1) & 0x1;
  return {
    channels: bytes[at + 3] >> 6 === 3 ? 1 : 2,
    length: Math.floor(((samples / 8) * bitrate) / sampleRate) + padding,
    mpeg1,
    sampleRate,
    samples,
  };
}

/**
 * The length the encoder wrote in the first frame (a Xing or Info tag, with
 * LAME's count of the silence it added at each end), or null.
 */
function writtenLength(first: Buffer, frame: Mp3Frame): null | number {
  // The tag sits where the frame's audio would, after its side information
  let sideInfo = frame.channels === 1 ? 17 : 32;
  if (!frame.mpeg1) sideInfo = frame.channels === 1 ? 9 : 17;
  const tag = first.subarray(4 + sideInfo);
  const id = tag.toString("latin1", 0, 4);
  if (tag.length < 12 || (id !== "Xing" && id !== "Info")) return null;
  const flags = tag.readUInt32BE(4);
  if (!(flags & 0x1)) return null;
  const total = tag.readUInt32BE(8) * frame.samples;

  // The frame count, byte count, seek table and quality are each optional
  const lame =
    12 +
    (flags & 0x2 ? 4 : 0) +
    (flags & 0x4 ? 100 : 0) +
    (flags & 0x8 ? 4 : 0);
  if (tag.length < lame + 24 || tag[lame] === 0) return total;
  const delay = (tag[lame + 21] << 4) | (tag[lame + 22] >> 4);
  const padding = ((tag[lame + 22] & 0xf) << 8) | tag[lame + 23];
  return Math.max(0, total - delay - padding);
}

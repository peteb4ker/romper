import type { DbResult } from "@romper/shared/db/schema.js";

import type { HeaderParser } from "./headerParser.js";
import type { WavEncoding } from "./wavHeader.js";

/**
 * Reading AIFF and AIFF-C headers. Like WAV, a list of chunks after a
 * 12-byte header, but big-endian: `COMM` has the format and `SSND` the
 * samples, in either order. AIFF-C adds a compression type to `COMM`; the
 * ones here only change how plain samples are stored.
 */
export interface AiffHeader {
  /** Bits a sample takes up in the file: 12-bit samples are stored in 16 */
  bitDepth: number;
  channels: number;
  dataOffset: number;
  dataSize: number;
  encoding: WavEncoding;
  frames: number;
  littleEndian: boolean;
  sampleRate: number;
  /** 8-bit samples with 128 as silence, as in a WAV; AIFF's are signed */
  unsigned: boolean;
}

type AiffFormat = Omit<AiffHeader, "dataOffset" | "dataSize">;

type AiffStorage = {
  /** The type fixes the size, whatever COMM's sample size says */
  bitDepth?: number;
} & Pick<AiffFormat, "encoding" | "littleEndian" | "unsigned">;

/** Where the samples are in the file */
interface SoundData {
  offset: number;
  size: number;
}

const PCM: AiffStorage = {
  encoding: "pcm",
  littleEndian: false,
  unsigned: false,
};
const FLOAT_32: AiffStorage = { ...PCM, bitDepth: 32, encoding: "float" };
const FLOAT_64: AiffStorage = { ...PCM, bitDepth: 64, encoding: "float" };

const STORAGE_BY_COMPRESSION: ReadonlyMap<string, AiffStorage> = new Map([
  ["FL32", FLOAT_32],
  ["fl32", FLOAT_32],
  ["FL64", FLOAT_64],
  ["fl64", FLOAT_64],
  ["in24", { ...PCM, bitDepth: 24 }],
  ["in32", { ...PCM, bitDepth: 32 }],
  ["NONE", PCM],
  ["raw ", { ...PCM, bitDepth: 8, unsigned: true }],
  ["sowt", { ...PCM, littleEndian: true }],
  ["twos", PCM],
]);

/**
 * Find an AIFF file's format and sample data by walking its chunks. Fails
 * with a reason a user can act on.
 */
export function* aiffHeaderParser(fileSize: number): HeaderParser<AiffHeader> {
  const form = yield { length: 12, offset: 0 };
  const kind = form.toString("latin1", 8, 12);
  if (
    form.toString("latin1", 0, 4) !== "FORM" ||
    (kind !== "AIFF" && kind !== "AIFC")
  ) {
    return { error: "Not an AIFF file (no FORM/AIFF header)", success: false };
  }

  let format: AiffFormat | null = null;
  let data: null | SoundData = null;
  let offset = 12;
  while (offset + 8 <= fileSize && !(format && data)) {
    const chunkHeader = yield { length: 8, offset };
    if (chunkHeader.length < 8) break;
    const id = chunkHeader.toString("latin1", 0, 4);
    const size = chunkHeader.readUInt32BE(4);
    const body = offset + 8;

    if (id === "COMM") {
      const comm = yield { length: Math.min(size, 22), offset: body };
      const parsed = parseCommonChunk(comm, kind === "AIFC");
      if (!parsed.success || !parsed.data) {
        return { error: parsed.error, success: false };
      }
      format = parsed.data;
    } else if (id === "SSND") {
      // The samples start after two numbers, the first of them how far on
      const start = yield { length: 8, offset: body };
      data = soundData(start, body, size);
    }
    offset = body + size + (size % 2);
  }

  if (!format) return { error: "No COMM chunk", success: false };
  if (!data) {
    return { error: "No sample data (no SSND chunk)", success: false };
  }
  return { data: withData(format, data, fileSize), success: true };
}

function parseCommonChunk(
  comm: Buffer,
  compressed: boolean,
): DbResult<AiffFormat> {
  if (comm.length < (compressed ? 22 : 18)) {
    return { error: "The COMM chunk is too short", success: false };
  }
  const compression = compressed ? comm.toString("latin1", 18, 22) : "NONE";
  const storage = STORAGE_BY_COMPRESSION.get(compression);
  if (!storage) {
    return {
      error: `Unsupported AIFF encoding (${compression.trim()}); only uncompressed audio can be used`,
      success: false,
    };
  }

  const channels = comm.readUInt16BE(0);
  const sampleSize = comm.readUInt16BE(6);
  const sampleRate = readExtendedFloat(comm, 8);
  if (channels === 0 || sampleRate < 1 || !Number.isFinite(sampleRate)) {
    return { error: "The COMM chunk has no channels or rate", success: false };
  }
  if (sampleSize < 1 || sampleSize > 64) {
    return {
      error: `Unsupported bit depth (${sampleSize}-bit)`,
      success: false,
    };
  }
  const bitDepth = storage.bitDepth ?? Math.ceil(sampleSize / 8) * 8;
  if (storage.encoding === "pcm" && bitDepth > 32) {
    return {
      error: `Unsupported bit depth (${sampleSize}-bit PCM)`,
      success: false,
    };
  }
  return {
    data: {
      bitDepth,
      channels,
      encoding: storage.encoding,
      frames: comm.readUInt32BE(2),
      littleEndian: storage.littleEndian,
      sampleRate: Math.round(sampleRate),
      unsigned: storage.unsigned,
    },
    success: true,
  };
}

/** The 80-bit float AIFF stores its sample rate as */
function readExtendedFloat(buffer: Buffer, offset: number): number {
  const exponent = (buffer.readUInt16BE(offset) & 0x7fff) - 16383;
  return (
    buffer.readUInt32BE(offset + 2) * 2 ** (exponent - 31) +
    buffer.readUInt32BE(offset + 6) * 2 ** (exponent - 63)
  );
}

/** Where an SSND chunk's samples are, or null if the file ends before them */
function soundData(
  start: Buffer,
  body: number,
  size: number,
): null | SoundData {
  if (start.length < 8) return null;
  const skip = 8 + start.readUInt32BE(0);
  return { offset: body + skip, size: Math.max(0, size - skip) };
}

/** The header of a file whose samples start at `data.offset` */
function withData(
  format: AiffFormat,
  data: SoundData,
  fileSize: number,
): AiffHeader {
  // A truncated file holds less than its header says
  const frameSize = format.channels * (format.bitDepth / 8);
  const frames = Math.floor(
    Math.min(
      format.frames * frameSize,
      data.size,
      Math.max(0, fileSize - data.offset),
    ) / frameSize,
  );
  return {
    ...format,
    dataOffset: data.offset,
    dataSize: frames * frameSize,
    frames,
  };
}

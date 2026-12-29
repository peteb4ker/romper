// WAV files for tests, built chunk by chunk without Romper's own encoder,
// so a header can be anything a test needs, valid or not. For audio whose
// samples matter, use encodeTestWav in tests/validation/support/wav.ts.
import fs from "node:fs";
import path from "node:path";

export interface FmtSpec {
  bits?: number;
  /** Bytes per frame, when it isn't channels x bytes per sample */
  blockAlign?: number;
  channels?: number;
  fmtSize?: 16 | 18 | 40;
  rate?: number;
  /** For an extensible header: the real format tag in the sub-format */
  subFormat?: number;
  /** The format tag: 1 PCM, 3 float, 0xfffe extensible */
  tag?: number;
}

export interface WavSpec {
  bits?: number;
  channels?: number;
  extensible?: boolean;
  float?: boolean;
  frames?: number;
  rate?: number;
}

/** One RIFF chunk */
export function chunk(id: string, body: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.write(id, 0, "ascii");
  header.writeUInt32LE(body.length, 4);
  // RIFF bodies are padded to an even length; the size excludes the pad
  const pad = Buffer.alloc(body.length % 2);
  return Buffer.concat([header, body, pad]);
}

export function fmtChunk(spec: FmtSpec = {}): Buffer {
  const { bits = 16, channels = 1, rate = 44100, subFormat, tag = 1 } = spec;
  const fmtSize = spec.fmtSize ?? (subFormat === undefined ? 16 : 40);
  const blockAlign = spec.blockAlign ?? Math.max(1, channels * (bits / 8));
  const body = Buffer.alloc(fmtSize);
  body.writeUInt16LE(tag, 0);
  body.writeUInt16LE(channels, 2);
  body.writeUInt32LE(rate, 4);
  body.writeUInt32LE(rate * blockAlign, 8);
  body.writeUInt16LE(blockAlign, 12);
  body.writeUInt16LE(bits, 14);
  if (fmtSize === 40) {
    body.writeUInt16LE(22, 16); // extension size
    body.writeUInt16LE(bits, 18); // valid bits
    body.writeUInt16LE(subFormat ?? 1, 24);
  }
  return chunk("fmt ", body);
}

export function riff(...chunks: Buffer[]): Buffer {
  return chunk(
    "RIFF",
    Buffer.concat([Buffer.from("WAVE", "ascii"), ...chunks]),
  );
}

/** A readable WAV file: 0.1 s of 16-bit mono at 44.1 kHz unless told */
export function wavFile({
  bits = 16,
  channels = 1,
  extensible = false,
  float = false,
  frames = 4410,
  rate = 44100,
}: WavSpec = {}): Buffer {
  const data = Buffer.alloc((frames * channels * bits) / 8);
  if (float) {
    for (let i = 0; i < frames * channels; i++) {
      data.writeFloatLE(Math.sin(i / 10) * 0.5, i * 4);
    }
  } else {
    for (let i = 0; i < data.length; i++) data[i] = (i * 7) % 251;
  }
  const tag = float ? 3 : 1;
  const format = extensible ? { subFormat: tag, tag: 0xfffe } : { tag };
  return riff(
    fmtChunk({ bits, channels, rate, ...format }),
    chunk("data", data),
  );
}

/** Write {@link wavFile} to `file`, making its folder. Returns `file`. */
export function writeWavFile(file: string, spec?: WavSpec): string {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, wavFile(spec));
  return file;
}

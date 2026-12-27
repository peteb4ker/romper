import type { SampleFileType } from "@romper/shared/sampleFiles.js";

import {
  applyTrim,
  isEdited,
  type SampleEdit,
  tunedRate,
} from "@romper/shared/sampleEdit.js";

import { resample } from "./resample.js";
import { decodeSampleFile } from "./sampleDecoder.js";
import {
  type DecodedWav,
  decodeWav,
  type EncodeBitDepth,
  encodeWav,
} from "./wavCodec.js";

/**
 * Add 1 whenever a change here, in `resample.ts`, in `wavCodec.ts`, in
 * `sampleDecoder.ts` or its decoder packages, or in the settings
 * `formatConverter.ts` converts with makes `convertSample` give different
 * bytes for the same file. A write leaves a card file alone when nothing
 * about it has changed (`cardFileRecords.ts`), and this is how it learns
 * that the conversion has. Tests pin the bytes of this version.
 */
export const CONVERSION_VERSION = 2;

export interface ConvertedWav {
  /** The whole file, header included */
  bytes: Uint8Array<ArrayBuffer>;
  /** Samples per channel */
  frames: number;
}

/** What a sample is converted to */
export interface WavConversion {
  bitDepth: EncodeBitDepth;
  /** The file's own number when left out */
  channels?: number;
  /** The sample's trim and tuning */
  edit?: SampleEdit;
  /** The kind of file it's converted from: a WAV when left out */
  from?: SampleFileType;
  gainDb?: number;
  /** The file's own rate when left out */
  sampleRate?: number;
}

/**
 * Convert a sample file held in memory to a WAV: channels, trim, gain, then
 * sample rate and tuning in one pass. Pure computation that can take a
 * second or two per minute of stereo audio, so the app runs it in a worker
 * (`convertInBackground`). Throws if the file can't be decoded.
 */
export async function convertSample(
  input: Buffer,
  to: WavConversion,
): Promise<ConvertedWav> {
  return convertDecoded(await decodeSampleFile(input, to.from ?? "wav"), to);
}

/** {@link convertSample} for a WAV file, which needs no decoder loaded */
export function convertWav(input: Buffer, to: WavConversion): ConvertedWav {
  return convertDecoded(decodeWav(input), to);
}

/**
 * Adjust channel count by truncating or padding
 */
function adjustChannelCount(
  channelData: Float32Array[],
  targetChannels: number,
  inputSamples: number,
): Float32Array[] {
  const inputChannels = channelData.length;
  const outputChannelData: Float32Array[] = [];

  for (let ch = 0; ch < targetChannels; ch++) {
    if (ch < inputChannels) {
      outputChannelData.push(channelData[ch]);
    } else {
      // Pad with silence for missing channels
      outputChannelData.push(new Float32Array(inputSamples));
    }
  }

  return outputChannelData;
}

/**
 * Apply gain (in dB) to all channels, clamping to [-1.0, 1.0]
 */
function applyGain(
  channelData: Float32Array[],
  gainDb: number,
): Float32Array[] {
  const linearGain = Math.pow(10, gainDb / 20);
  return channelData.map((channel) => {
    const output = new Float32Array(channel.length);
    for (let i = 0; i < channel.length; i++) {
      output[i] = Math.max(-1, Math.min(1, channel[i] * linearGain));
    }
    return output;
  });
}

/**
 * Converts channel data to target channel count
 */
function convertChannelData(
  channelData: Float32Array[],
  targetChannels: number,
  inputSamples: number,
): Float32Array[] {
  const inputChannels = channelData.length;

  if (targetChannels === 1 && inputChannels > 1) {
    return convertToMono(channelData, inputSamples);
  }

  if (targetChannels === 2 && inputChannels === 1) {
    return convertToStereo(channelData[0]);
  }

  return adjustChannelCount(channelData, targetChannels, inputSamples);
}

function convertDecoded(decoded: DecodedWav, to: WavConversion): ConvertedWav {
  if (!decoded?.channelData?.length) {
    throw new Error("Failed to decode input file");
  }

  let channelData = convertChannelData(
    [...decoded.channelData],
    to.channels ?? decoded.channelData.length,
    decoded.channelData[0].length,
  );
  const edit = isEdited(to.edit) ? to.edit : null;
  if (edit) channelData = applyTrim(channelData, edit, decoded.sampleRate);
  if (to.gainDb) channelData = applyGain(channelData, to.gainDb);
  const sampleRate = to.sampleRate ?? decoded.sampleRate;
  // Tuned up, the file is read as if recorded at a higher rate
  const playedRate = tunedRate(decoded.sampleRate, edit?.tuneCents ?? 0);
  if (sampleRate !== playedRate) {
    channelData = resample(channelData, playedRate, sampleRate);
  }
  // encodeWav's buffer is never from the shared pool, so it can be moved
  // between threads
  const bytes = encodeWav(
    channelData,
    sampleRate,
    to.bitDepth,
  ) as Uint8Array<ArrayBuffer>;
  return { bytes, frames: channelData[0].length };
}

/**
 * Convert multi-channel to mono by averaging
 */
function convertToMono(
  channelData: Float32Array[],
  inputSamples: number,
): Float32Array[] {
  const inputChannels = channelData.length;
  const monoData = new Float32Array(inputSamples);

  for (let i = 0; i < inputSamples; i++) {
    let sum = 0;
    for (let ch = 0; ch < inputChannels; ch++) {
      sum += channelData[ch][i];
    }
    monoData[i] = sum / inputChannels;
  }

  return [monoData];
}

/**
 * Convert mono to stereo by duplicating channel
 */
function convertToStereo(monoChannel: Float32Array): Float32Array[] {
  const leftChannel = monoChannel;
  const rightChannel = new Float32Array(leftChannel);
  return [leftChannel, rightChannel];
}

import { decodeWav, type EncodeBitDepth, encodeWav } from "./wavCodec.js";

/**
 * Add 1 whenever a change here, in `wavCodec.ts` or in the settings
 * `formatConverter.ts` converts with makes `convertWav` give different bytes
 * for the same file. A write leaves a card file alone when nothing about it
 * has changed (`cardFileRecords.ts`), and this is how it learns that the
 * conversion has. A test pins the bytes of this version.
 */
export const CONVERSION_VERSION = 1;

export interface ConvertedWav {
  /** The whole file, header included */
  bytes: Uint8Array<ArrayBuffer>;
  /** Samples per channel */
  frames: number;
}

/** What a WAV is converted to */
export interface WavConversion {
  bitDepth: EncodeBitDepth;
  channels: number;
  gainDb?: number;
  sampleRate: number;
}

/**
 * Convert a WAV file held in memory: channels, then gain, then sample rate.
 * Pure computation that takes about a tenth of a second or more per minute
 * of stereo audio, so the app runs it in a worker (`convertInBackground`).
 * Throws if the file can't be decoded.
 */
export function convertWav(input: Buffer, to: WavConversion): ConvertedWav {
  const decoded = decodeWav(input);
  if (!decoded?.channelData?.length) {
    throw new Error("Failed to decode input WAV file");
  }

  let channelData = convertChannelData(
    [...decoded.channelData],
    to.channels,
    decoded.channelData[0].length,
  );
  if (to.gainDb) channelData = applyGain(channelData, to.gainDb);
  if (to.sampleRate !== decoded.sampleRate) {
    channelData = resampleAudio(channelData, decoded.sampleRate, to.sampleRate);
  }
  // encodeWav's buffer is never from the shared pool, so it can be moved
  // between threads
  const bytes = encodeWav(
    channelData,
    to.sampleRate,
    to.bitDepth,
  ) as Uint8Array<ArrayBuffer>;
  return { bytes, frames: channelData[0].length };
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

/**
 * Performs sample rate conversion using linear interpolation
 */
function resampleAudio(
  channelData: Float32Array[],
  inputSampleRate: number,
  targetSampleRate: number,
): Float32Array[] {
  const ratio = targetSampleRate / inputSampleRate;
  const outputSamples = Math.floor(channelData[0].length * ratio);

  const resampledChannelData: Float32Array[] = [];
  for (const inputChannel of channelData) {
    const outputChannel = new Float32Array(outputSamples);

    for (let i = 0; i < outputSamples; i++) {
      const sourceIndex = i / ratio;
      const leftIndex = Math.floor(sourceIndex);
      const rightIndex = Math.min(leftIndex + 1, inputChannel.length - 1);
      const fraction = sourceIndex - leftIndex;

      // Linear interpolation
      outputChannel[i] =
        inputChannel[leftIndex] * (1 - fraction) +
        inputChannel[rightIndex] * fraction;
    }
    resampledChannelData.push(outputChannel);
  }
  return resampledChannelData;
}

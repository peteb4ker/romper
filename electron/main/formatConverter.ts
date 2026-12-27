import type { DbResult } from "@romper/shared/db/schema.js";
import type { SampleEdit } from "@romper/shared/sampleEdit.js";

import { sampleFileType } from "@romper/shared/sampleFiles.js";
import * as fs from "node:fs";
import * as path from "node:path";

import type { EncodeBitDepth } from "./wavCodec.js";

import {
  getAudioMetadataAsync,
  RAMPLE_FORMAT_REQUIREMENTS,
} from "./audioUtils.js";
import { cardFileHolds } from "./cardFileMatch.js";
import { writeCardFileAtomically } from "./cardFileWrite.js";
import { convertInBackground } from "./conversionWorkerClient.js";

export interface ConversionOptions {
  /** The sample's trim and tuning */
  edit?: SampleEdit;
  forceMonoConversion?: boolean;
  gainDb?: number;
  targetBitDepth?: number;
  targetChannels?: number;
  targetSampleRate?: number;
}

export interface ConversionResult {
  convertedFormat: {
    bitDepth: number;
    channels: number;
    sampleRate: number;
  };
  duration?: number;
  fileSize: number;
  inputPath: string;
  originalFormat: {
    bitDepth: number;
    channels: number;
    sampleRate: number;
  };
  outputPath: string;
}

/**
 * Converts a sample file to Rample-compatible format
 * Handles bit depth, sample rate, and channel conversion
 */
export async function convertSampleToRampleFormat(
  inputPath: string,
  outputPath: string,
  options: ConversionOptions = {},
): Promise<DbResult<ConversionResult>> {
  try {
    // Validate input file exists
    if (!(await fileExists(inputPath))) {
      return {
        error: `Input file does not exist: ${inputPath}`,
        success: false,
      };
    }

    // Get input file metadata, without blocking the main process
    const metadataResult = await getAudioMetadataAsync(inputPath);
    if (!metadataResult.success || !metadataResult.data) {
      return {
        error: `Failed to read input file metadata: ${metadataResult.error}`,
        success: false,
      };
    }

    const inputMetadata = metadataResult.data;
    const targetBitDepth = options.targetBitDepth || 16;
    const targetSampleRate = options.targetSampleRate || 44100;
    const targetChannels = determineTargetChannels(
      options,
      inputMetadata.channels || 1,
    );

    // Validate target format
    const validationResult = validateTargetFormat(
      targetBitDepth,
      targetSampleRate,
    );
    if (!validationResult.success) {
      return {
        error: validationResult.error,
        success: false,
      };
    }

    // Decode, mix, resample and encode off the main thread, so a long
    // sample doesn't freeze the app while it converts
    const converted = await convertInBackground(
      await fs.promises.readFile(inputPath),
      {
        // validateTargetFormat has checked the depth against the Rample's
        bitDepth: targetBitDepth as EncodeBitDepth,
        channels: targetChannels,
        edit: options.edit,
        from: sampleFileType(inputPath) ?? undefined,
        gainDb: options.gainDb,
        sampleRate: targetSampleRate,
      },
    );

    await writeOutputFile(outputPath, converted.bytes);

    // Get output file stats and calculate result
    const outputStats = await fs.promises.stat(outputPath);
    const duration = converted.frames / targetSampleRate;

    const result: ConversionResult = {
      convertedFormat: {
        bitDepth: targetBitDepth,
        channels: targetChannels,
        sampleRate: targetSampleRate,
      },
      duration,
      fileSize: outputStats.size,
      inputPath,
      originalFormat: {
        bitDepth: inputMetadata.bitDepth || 16,
        channels: inputMetadata.channels || 1,
        sampleRate: inputMetadata.sampleRate || 44100,
      },
      outputPath,
    };

    return { data: result, success: true };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return {
      error: `Audio conversion failed: ${errorMessage}`,
      success: false,
    };
  }
}

/**
 * Converts sample to Rample format with default settings
 * This is a convenience function that applies the most common conversion settings
 */
export async function convertToRampleDefault(
  inputPath: string,
  outputPath: string,
  forceMonoConversion = false,
  gainDb?: number,
  edit?: SampleEdit,
): Promise<DbResult<ConversionResult>> {
  return convertSampleToRampleFormat(inputPath, outputPath, {
    edit,
    forceMonoConversion,
    gainDb,
    targetBitDepth: 16,
    targetSampleRate: 44100,
  });
}

/**
 * Determines target channel count based on options and input metadata
 */
function determineTargetChannels(
  options: ConversionOptions,
  inputChannels: number,
): number {
  if (options.forceMonoConversion && inputChannels > 1) {
    return 1;
  }

  if (options.targetChannels) {
    return options.targetChannels;
  }

  return Math.min(inputChannels, RAMPLE_FORMAT_REQUIREMENTS.maxChannels);
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.promises.access(filePath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validates target format against Rample requirements
 */
function validateTargetFormat(
  targetBitDepth: number,
  targetSampleRate: number,
): DbResult<void> {
  if (!RAMPLE_FORMAT_REQUIREMENTS.bitDepths.includes(targetBitDepth)) {
    return {
      error: `Target bit depth ${targetBitDepth} not supported by Rample`,
      success: false,
    };
  }

  if (!RAMPLE_FORMAT_REQUIREMENTS.sampleRates.includes(targetSampleRate)) {
    return {
      error: `Target sample rate ${targetSampleRate} not supported by Rample`,
      success: false,
    };
  }

  return { success: true };
}

/**
 * Writes audio data to output file, unless the file there already holds
 * exactly these bytes, as the card's copy does when the sample hasn't
 * changed since the last write (#650). It's written to a temporary name and
 * renamed into place once complete (#882).
 */
async function writeOutputFile(
  outputPath: string,
  bytes: Uint8Array,
): Promise<void> {
  if (await cardFileHolds(outputPath, bytes)) return;
  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });
  await writeCardFileAtomically(outputPath, (tempPath) =>
    fs.promises.writeFile(tempPath, bytes),
  );
}

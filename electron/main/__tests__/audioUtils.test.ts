import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  getAudioMetadata,
  isFormatIssueCritical,
  validateAudioFormat,
  validateFileExtension,
  validateSampleFormat,
} from "../audioUtils.js";

describe("audioUtils", () => {
  const testDir = "/tmp/romper-audio-test";

  beforeEach(() => {
    // Clean up any existing test directory
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { force: true, recursive: true });
    }
    fs.mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    // Clean up test directory
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { force: true, recursive: true });
    }
  });

  describe("getAudioMetadata", () => {
    it("should return error for non-existent file", () => {
      const result = getAudioMetadata("/non/existent/file.wav");

      expect(result.success).toBe(false);
      expect(result.error).toContain("does not exist");
    });

    it("should return error for files of other kinds", () => {
      const filePath = path.join(testDir, "test.ogg");
      fs.writeFileSync(filePath, "fake ogg content");

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(false);
      expect(result.error).toContain(
        "Only WAV, AIFF, FLAC and MP3 files are supported",
      );
    });

    it("should return error for files that are too short", () => {
      const filePath = path.join(testDir, "short.wav");
      fs.writeFileSync(filePath, "short");

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(false);
      expect(result.error).toContain("Not a WAV file");
    });

    it("should return error for files without RIFF header", () => {
      const filePath = path.join(testDir, "invalid.wav");
      const buffer = Buffer.alloc(44);
      buffer.write("FAKE", 0); // Invalid RIFF header
      fs.writeFileSync(filePath, buffer);

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(false);
      expect(result.error).toContain("Not a WAV file");
    });

    it("should return error for files without WAVE format", () => {
      const filePath = path.join(testDir, "invalid.wav");
      const buffer = Buffer.alloc(44);
      buffer.write("RIFF", 0);
      buffer.write("FAKE", 8); // Invalid WAVE format
      fs.writeFileSync(filePath, buffer);

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(false);
      expect(result.error).toContain("Not a WAV file");
    });

    it("should return error for files without fmt chunk", () => {
      const filePath = path.join(testDir, "invalid.wav");
      const buffer = Buffer.alloc(44);
      buffer.write("RIFF", 0);
      buffer.write("WAVE", 8);
      buffer.write("FAKE", 12); // Invalid fmt chunk
      fs.writeFileSync(filePath, buffer);

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(false);
      expect(result.error).toContain("No fmt chunk");
    });

    it("rejects compressed formats", () => {
      const filePath = path.join(testDir, "invalid.wav");
      const buffer = createValidWavHeader({
        audioFormat: 2, // Non-PCM format
        bitsPerSample: 16,
        channels: 1,
        sampleRate: 44100,
      });
      fs.writeFileSync(filePath, buffer);

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(false);
      expect(result.error).toContain(
        "Unsupported WAV encoding (format 0x0002)",
      );
    });

    it("should parse valid mono 16-bit 44100Hz WAV file", () => {
      const filePath = path.join(testDir, "valid.wav");
      const buffer = createValidWavHeader({
        audioFormat: 1,
        bitsPerSample: 16,
        channels: 1,
        sampleRate: 44100,
      });
      fs.writeFileSync(filePath, buffer);

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.channels).toBe(1);
      expect(result.data!.sampleRate).toBe(44100);
      expect(result.data!.bitDepth).toBe(16);
      expect(result.data!.fileSize).toBe(buffer.length);
    });

    it("should parse valid stereo 8-bit 44100Hz WAV file", () => {
      const filePath = path.join(testDir, "valid.wav");
      const buffer = createValidWavHeader({
        audioFormat: 1,
        bitsPerSample: 8,
        channels: 2,
        sampleRate: 44100,
      });
      fs.writeFileSync(filePath, buffer);

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.channels).toBe(2);
      expect(result.data!.sampleRate).toBe(44100);
      expect(result.data!.bitDepth).toBe(8);
    });

    it("should calculate duration from data chunk", () => {
      const filePath = path.join(testDir, "valid.wav");
      const dataSize = 44100 * 2 * 2; // 1 second of stereo 16-bit audio
      const buffer = createValidWavHeaderWithData({
        audioFormat: 1,
        bitsPerSample: 16,
        channels: 2,
        dataSize,
        sampleRate: 44100,
      });
      fs.writeFileSync(filePath, buffer);

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(true);
      expect(result.data!.duration).toBeCloseTo(1.0, 2);
    });

    it("reports zero duration for an empty data chunk", () => {
      const filePath = path.join(testDir, "no-data.wav");
      const buffer = createValidWavHeader({
        audioFormat: 1,
        bitsPerSample: 16,
        channels: 1,
        sampleRate: 44100,
      });
      fs.writeFileSync(filePath, buffer);

      const result = getAudioMetadata(filePath);

      expect(result.success).toBe(true);
      expect(result.data!.duration).toBe(0);
    });
  });

  describe("validateFileExtension", () => {
    it("should accept .wav files", () => {
      const result = validateFileExtension("/path/to/sample.wav");
      expect(result).toBeNull();
    });

    it("should accept .WAV files (case insensitive)", () => {
      const result = validateFileExtension("/path/to/sample.WAV");
      expect(result).toBeNull();
    });

    it("should reject files of other kinds", () => {
      const result = validateFileExtension("/path/to/sample.ogg");
      expect(result).not.toBeNull();
      expect(result?.type).toBe("extension");
      expect(result?.message).toContain("not supported");
      expect(result?.current).toBe(".ogg");
    });
  });

  describe("validateAudioFormat", () => {
    it("should accept valid 16-bit 44100Hz mono metadata", () => {
      const metadata = {
        bitDepth: 16,
        channels: 1,
        duration: 5.0,
        fileSize: 441000,
        sampleRate: 44100,
      };

      const issues = validateAudioFormat(metadata);
      expect(issues).toHaveLength(0);
    });

    it("should reject invalid bit depth", () => {
      const metadata = {
        bitDepth: 24,
        channels: 1,
        sampleRate: 44100,
      };

      const issues = validateAudioFormat(metadata);
      expect(issues).toHaveLength(1);
      expect(issues[0].type).toBe("bitDepth");
      expect(issues[0].current).toBe(24);
    });

    it("should reject invalid sample rate", () => {
      const metadata = {
        bitDepth: 16,
        channels: 1,
        sampleRate: 48000,
      };

      const issues = validateAudioFormat(metadata);
      expect(issues).toHaveLength(1);
      expect(issues[0].type).toBe("sampleRate");
      expect(issues[0].current).toBe(48000);
    });
  });

  describe("validateAudioFormat encodings", () => {
    it("asks to convert float samples, once", () => {
      const issues = validateAudioFormat({
        bitDepth: 32,
        channels: 1,
        encoding: "float",
        sampleRate: 44100,
      });
      expect(issues.map((i) => i.type)).toEqual(["encoding"]);
      expect(issues[0].message).toBe(
        "32-bit float samples will be converted to 16-bit PCM.",
      );
      expect(isFormatIssueCritical(issues[0])).toBe(false);
    });

    it("asks to rewrite an extensible header, even for 16-bit 44.1 kHz", () => {
      const issues = validateAudioFormat({
        bitDepth: 16,
        channels: 2,
        encoding: "pcm",
        extensible: true,
        sampleRate: 44100,
      });
      expect(issues.map((i) => i.type)).toEqual(["encoding"]);
      expect(isFormatIssueCritical(issues[0])).toBe(false);
    });
  });

  describe("validateSampleFormat", () => {
    it("should return invalid for files of other kinds", () => {
      const filePath = path.join(testDir, "test.ogg");
      fs.writeFileSync(filePath, "fake ogg content");

      const result = validateSampleFormat(filePath);

      expect(result.success).toBe(true);
      expect(result.data?.isValid).toBe(false);
      expect(result.data?.issues[0].type).toBe("extension");
    });

    it("should return valid for correct wav files", () => {
      const filePath = path.join(testDir, "valid.wav");
      const buffer = createValidWavHeader({
        audioFormat: 1,
        bitsPerSample: 16,
        channels: 1,
        sampleRate: 44100,
      });
      fs.writeFileSync(filePath, buffer);

      const result = validateSampleFormat(filePath);

      expect(result.success).toBe(true);
      expect(result.data?.isValid).toBe(true);
      expect(result.data?.issues).toHaveLength(0);
      expect(result.data?.metadata?.bitDepth).toBe(16);
    });
  });

  describe("isFormatIssueCritical", () => {
    it("should mark extension issues as critical", () => {
      expect(
        isFormatIssueCritical({
          message: "Wrong file type",
          type: "extension",
        }),
      ).toBe(true);
    });

    it("should mark fileAccess issues as critical", () => {
      expect(
        isFormatIssueCritical({
          message: "File not found",
          type: "fileAccess",
        }),
      ).toBe(true);
    });

    it("should mark invalidFormat issues as critical", () => {
      expect(
        isFormatIssueCritical({
          message: "Corrupt file",
          type: "invalidFormat",
        }),
      ).toBe(true);
    });

    it("should mark audio format issues as non-critical (convertible)", () => {
      expect(
        isFormatIssueCritical({
          message: "Wrong bit depth",
          type: "bitDepth",
        }),
      ).toBe(false);

      expect(
        isFormatIssueCritical({
          message: "Wrong sample rate",
          type: "sampleRate",
        }),
      ).toBe(false);

      expect(
        isFormatIssueCritical({
          message: "Too many channels",
          type: "channels",
        }),
      ).toBe(false);
    });
  });
});

/**
 * Helper function to create a valid WAV header for testing
 */
function createValidWavHeader(config: {
  audioFormat: number;
  bitsPerSample: number;
  channels: number;
  sampleRate: number;
}): Buffer {
  const buffer = Buffer.alloc(44);

  // RIFF header
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36, 4); // File size - 8
  buffer.write("WAVE", 8);

  // fmt chunk
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // fmt chunk size
  buffer.writeUInt16LE(config.audioFormat, 20);
  buffer.writeUInt16LE(config.channels, 22);
  buffer.writeUInt32LE(config.sampleRate, 24);

  const bytesPerSecond =
    config.sampleRate * config.channels * (config.bitsPerSample / 8);
  buffer.writeUInt32LE(bytesPerSecond, 28);

  const blockAlign = config.channels * (config.bitsPerSample / 8);
  buffer.writeUInt16LE(blockAlign, 32);

  buffer.writeUInt16LE(config.bitsPerSample, 34);

  // data chunk header (but no actual data)
  buffer.write("data", 36);
  buffer.writeUInt32LE(0, 40); // data size = 0

  return buffer;
}

/**
 * Helper function to create a valid WAV header with data chunk
 */
function createValidWavHeaderWithData(config: {
  audioFormat: number;
  bitsPerSample: number;
  channels: number;
  dataSize: number;
  sampleRate: number;
}): Buffer {
  const headerSize = 44;
  const buffer = Buffer.alloc(headerSize + config.dataSize);

  // RIFF header
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + config.dataSize, 4); // File size - 8
  buffer.write("WAVE", 8);

  // fmt chunk
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // fmt chunk size
  buffer.writeUInt16LE(config.audioFormat, 20);
  buffer.writeUInt16LE(config.channels, 22);
  buffer.writeUInt32LE(config.sampleRate, 24);

  const bytesPerSecond =
    config.sampleRate * config.channels * (config.bitsPerSample / 8);
  buffer.writeUInt32LE(bytesPerSecond, 28);

  const blockAlign = config.channels * (config.bitsPerSample / 8);
  buffer.writeUInt16LE(blockAlign, 32);

  buffer.writeUInt16LE(config.bitsPerSample, 34);

  // data chunk
  buffer.write("data", 36);
  buffer.writeUInt32LE(config.dataSize, 40);

  // Fill data section with zeros (silence)
  buffer.fill(0, headerSize);

  return buffer;
}

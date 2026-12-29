import type { FormatIssue } from "@romper/shared/audioTypes.js";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  chunk,
  fmtChunk,
  riff,
  wavFile,
  type WavSpec,
  writeWavFile,
} from "../../../tests/utils/wavFiles.js";
import {
  getAudioMetadata,
  getAudioMetadataAsync,
  isFormatIssueCritical,
  validateAudioFormat,
  validateFileExtension,
  validateSampleFormat,
  validateSampleFormatAsync,
} from "../audioUtils.js";

// What each header means is tested in wavHeader.test.ts and
// sampleFormats.test.ts. These read files from disk.
describe("audioUtils", () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "romper-audio-utils-"));
  });

  afterEach(() => {
    fs.rmSync(dir, { force: true, recursive: true });
  });

  /** Write `contents`, if there are any, and return the file's path */
  function file(name: string, contents?: Buffer | string): string {
    const filePath = path.join(dir, name);
    if (contents !== undefined) fs.writeFileSync(filePath, contents);
    return filePath;
  }

  const UNREADABLE: [string, string, Buffer | string | undefined, string][] = [
    ["a missing file", "missing.wav", undefined, "File does not exist"],
    [
      "a file of another kind",
      "sample.ogg",
      "fake ogg",
      "Only WAV, AIFF, FLAC and MP3 files are supported",
    ],
    ["an MP3 with no audio", "sample.mp3", "fake mp3", "Not an MP3 file"],
    ["a file cut short", "short.wav", Buffer.alloc(20), "Not a WAV file"],
    [
      "a RIFF file that isn't WAVE",
      "avi.wav",
      chunk("RIFF", Buffer.from("AVI ".padEnd(36))),
      "Not a WAV file",
    ],
    [
      "a WAV with no fmt chunk",
      "no-fmt.wav",
      riff(chunk("data", Buffer.alloc(24))),
      "No fmt chunk",
    ],
    [
      "a compressed WAV",
      "adpcm.wav",
      riff(fmtChunk({ tag: 2 }), chunk("data", Buffer.alloc(8))),
      "Unsupported WAV encoding (format 0x0002)",
    ],
  ];

  const READABLE: [string, WavSpec][] = [
    ["16-bit mono", {}],
    ["8-bit stereo", { bits: 8, channels: 2 }],
    ["48 kHz", { frames: 4800, rate: 48000 }],
    ["32-bit float", { bits: 32, float: true }],
    ["empty", { frames: 0 }],
  ];

  describe("getAudioMetadata", () => {
    it.each(READABLE)("reads a WAV file: %s", (_kind, spec) => {
      const { bits, channels, float, frames, rate } = {
        bits: 16,
        channels: 1,
        float: false,
        frames: 4410,
        rate: 44100,
        ...spec,
      };
      const filePath = writeWavFile(path.join(dir, "sample.wav"), spec);

      expect(getAudioMetadata(filePath)).toMatchObject({
        data: {
          bitDepth: bits,
          channels,
          duration: frames / rate,
          encoding: float ? "float" : "pcm",
          fileSize: fs.statSync(filePath).size,
          sampleRate: rate,
        },
        success: true,
      });
    });

    it.each(UNREADABLE)("refuses %s", (_kind, name, contents, error) => {
      const result = getAudioMetadata(file(name, contents));

      expect(result.success).toBe(false);
      expect(result.error).toContain(error);
    });
  });

  // Sync planning reads every header with the asynchronous readers,
  // so they must agree with the synchronous ones on every kind of file
  describe("[Q-01] asynchronous readers agree with the synchronous ones", () => {
    it.each([
      ...READABLE.map(([kind, spec]) => [kind, "ok.wav", wavFile(spec)]),
      ...UNREADABLE,
    ] as typeof UNREADABLE)("on %s", async (_kind, name, contents) => {
      const filePath = file(name, contents);

      expect(await getAudioMetadataAsync(filePath)).toEqual(
        getAudioMetadata(filePath),
      );
      expect(await validateSampleFormatAsync(filePath)).toEqual(
        validateSampleFormat(filePath),
      );
    });
  });

  describe("validateSampleFormat", () => {
    it.each<[string, WavSpec]>([
      ["16-bit mono", {}],
      ["8-bit stereo", { bits: 8, channels: 2 }],
    ])("passes %s at 44.1 kHz", (_kind, spec) => {
      const filePath = writeWavFile(path.join(dir, "ok.wav"), spec);

      expect(validateSampleFormat(filePath)).toMatchObject({
        data: {
          issues: [],
          isValid: true,
          metadata: { bitDepth: spec.bits ?? 16, sampleRate: 44100 },
        },
        success: true,
      });
    });

    it.each<[string, string, Buffer | string | undefined, FormatIssue["type"]]>(
      [
        ["48 kHz", "a.wav", wavFile({ rate: 48000 }), "sampleRate"],
        ["another kind of file", "a.ogg", "fake", "extension"],
        ["a corrupt file", "a.wav", "not a wav file", "fileAccess"],
        ["a missing file", "a.wav", undefined, "fileAccess"],
      ],
    )("reports %s as an issue", (_kind, name, contents, type) => {
      const result = validateSampleFormat(file(name, contents));

      expect(result.success).toBe(true);
      expect(result.data?.isValid).toBe(false);
      expect(result.data?.issues.map((issue) => issue.type)).toEqual([type]);
    });
  });

  describe("validateAudioFormat", () => {
    const native = { bitDepth: 16, channels: 1, sampleRate: 44100 };

    it.each([
      ["8-bit", { ...native, bitDepth: 8 }],
      ["16-bit mono", native],
      ["stereo", { ...native, channels: 2 }],
      ["a file nothing is known about", {}],
    ])("accepts %s", (_kind, metadata) => {
      expect(validateAudioFormat(metadata)).toEqual([]);
    });

    it.each([
      ["bitDepth", 24, { ...native, bitDepth: 24 }],
      ["bitDepth", 24, { bitDepth: 24 }],
      ["channels", 3, { ...native, channels: 3 }],
      ["sampleRate", 22050, { ...native, sampleRate: 22050 }],
      ["sampleRate", 48000, { ...native, sampleRate: 48000 }],
    ])("reports %s %d", (type, current, metadata) => {
      expect(validateAudioFormat(metadata)).toEqual([
        expect.objectContaining({ current, type }),
      ]);
    });

    it("reports every issue a file has", () => {
      const issues = validateAudioFormat({
        bitDepth: 24,
        channels: 8,
        sampleRate: 96000,
      });

      expect(issues.map((issue) => issue.type).sort()).toEqual([
        "bitDepth",
        "channels",
        "sampleRate",
      ]);
    });

    it("asks to convert float samples, once", () => {
      const issues = validateAudioFormat({
        ...native,
        bitDepth: 32,
        encoding: "float",
      });

      expect(issues.map((issue) => issue.type)).toEqual(["encoding"]);
      expect(issues[0].message).toBe(
        "32-bit float samples will be converted to 16-bit PCM.",
      );
    });

    it("asks to rewrite an extensible header, even for 16-bit 44.1 kHz", () => {
      const issues = validateAudioFormat({
        ...native,
        encoding: "pcm",
        extensible: true,
      });

      expect(issues.map((issue) => issue.type)).toEqual(["encoding"]);
    });
  });

  describe("validateFileExtension", () => {
    it.each(["wav", "WAV", "Wav", "aif", "aifc", "aiff", "flac", "mp3", "MP3"])(
      "accepts .%s",
      (extension) => {
        expect(validateFileExtension(`/path/to/file.${extension}`)).toBeNull();
      },
    );

    it.each([".ogg", ""])("refuses '%s'", (extension) => {
      const issue = validateFileExtension(`/path/to/file${extension}`);

      expect(issue).toMatchObject({ current: extension, type: "extension" });
      expect(issue?.message).toContain("not supported");
    });
  });

  it.each<[FormatIssue["type"], boolean]>([
    ["extension", true],
    ["fileAccess", true],
    ["invalidFormat", true],
    ["bitDepth", false],
    ["channels", false],
    ["encoding", false],
    ["sampleRate", false],
  ])("a %s issue stops a file being assigned: %s", (type, critical) => {
    expect(isFormatIssueCritical({ message: "", type })).toBe(critical);
  });
});

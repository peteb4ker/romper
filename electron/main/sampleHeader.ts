import type { AudioMetadata } from "@romper/shared/audioTypes.js";
import type { DbResult } from "@romper/shared/db/schema.js";
import type { SampleFileType } from "@romper/shared/sampleFiles.js";

import { aiffHeaderParser } from "./aiffHeader.js";
import { flacHeaderParser } from "./flacHeader.js";
import { type HeaderParser } from "./headerParser.js";
import { mp3HeaderParser } from "./mp3Header.js";
import { wavHeaderParser } from "./wavHeader.js";

/** What a sample file's header says, whatever its format */
export type SampleHeader = Omit<AudioMetadata, "duration" | "fileSize">;

/** Read the format of a sample file of the given type from its header. */
export function* sampleHeaderParser(
  type: SampleFileType,
  fileSize: number,
): HeaderParser<SampleHeader> {
  switch (type) {
    case "aiff": {
      const header = yield* aiffHeaderParser(fileSize);
      return mapHeader(header, (aiff) => ({
        bitDepth: aiff.bitDepth,
        channels: aiff.channels,
        encoding: aiff.encoding,
        fileType: type,
        frames: aiff.frames,
        sampleRate: aiff.sampleRate,
      }));
    }
    case "flac": {
      const header = yield* flacHeaderParser();
      return mapHeader(header, (flac) => ({
        bitDepth: flac.bitDepth,
        channels: flac.channels,
        encoding: "pcm",
        fileType: type,
        frames: flac.frames ?? undefined,
        sampleRate: flac.sampleRate,
      }));
    }
    case "mp3": {
      // An MP3 has no bit depth
      const header = yield* mp3HeaderParser(fileSize);
      return mapHeader(header, (mp3) => ({ ...mp3, fileType: type }));
    }
    case "wav": {
      const header = yield* wavHeaderParser(fileSize);
      return mapHeader(header, (wav) => ({
        bitDepth: wav.bitDepth,
        channels: wav.channels,
        encoding: wav.encoding,
        extensible: wav.extensible,
        fileType: type,
        frames: Math.floor(wav.dataSize / wav.blockAlign),
        sampleRate: wav.sampleRate,
      }));
    }
  }
}

function mapHeader<T>(
  header: DbResult<T>,
  map: (data: T) => SampleHeader,
): DbResult<SampleHeader> {
  return header.success && header.data
    ? { data: map(header.data), success: true }
    : { error: header.error, success: false };
}

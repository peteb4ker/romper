// The files Romper takes as samples. The Rample plays only WAV files
// (rampleFormat.ts), so a write converts the others. Main and the renderer
// both go by a file's extension, so they agree on what can be added.

/** The formats a sample can be in */
export type SampleFileType = "aiff" | "flac" | "mp3" | "wav";

const TYPE_BY_EXTENSION: Readonly<Record<string, SampleFileType>> = {
  ".aif": "aiff",
  ".aifc": "aiff",
  ".aiff": "aiff",
  ".flac": "flac",
  ".mp3": "mp3",
  ".wav": "wav",
};

/** Every extension a sample can have, in lower case with its dot */
export const SAMPLE_FILE_EXTENSIONS: readonly string[] =
  Object.keys(TYPE_BY_EXTENSION);

/** The formats, as messages name them */
export const SAMPLE_FORMATS_TEXT = "WAV, AIFF, FLAC and MP3";

const EXTENSION = /\.[a-z\d]+$/i;

/** A file's format from its extension, or null when Romper can't take it */
export function sampleFileType(fileName: string): null | SampleFileType {
  const extension = EXTENSION.exec(fileName)?.[0].toLowerCase();
  return (extension && TYPE_BY_EXTENSION[extension]) || null;
}

/** A sample's name without its extension; other names are left alone */
export function withoutSampleExtension(fileName: string): string {
  return sampleFileType(fileName) ? fileName.replace(EXTENSION, "") : fileName;
}

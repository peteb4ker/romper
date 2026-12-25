import type { DbResult } from "@romper/shared/db/schema.js";

/**
 * Running the header parsers (wavHeader.ts, aiffHeader.ts and so on). Each
 * is a generator that yields the reads it needs and is resumed with the
 * bytes, so one parser serves synchronous and asynchronous callers.
 */
export type HeaderParser<T> = Generator<ReadRequest, DbResult<T>, Buffer>;

/** Reads `length` bytes at `offset` (fewer at the end of the file). */
export type ReadBytes = (offset: number, length: number) => Buffer;

/** {@link ReadBytes}, for a file read without blocking the main thread */
export type ReadBytesAsync = (
  offset: number,
  length: number,
) => Promise<Buffer>;

/** The bytes a parser needs next; it resumes with them */
export interface ReadRequest {
  length: number;
  offset: number;
}

export function runHeaderParser<T>(
  parser: HeaderParser<T>,
  read: ReadBytes,
): DbResult<T> {
  let step = parser.next();
  while (!step.done) {
    step = parser.next(read(step.value.offset, step.value.length));
  }
  return step.value;
}

/**
 * {@link runHeaderParser} with asynchronous reads, so a caller reading many
 * headers (sync planning) doesn't hold the main thread.
 */
export async function runHeaderParserAsync<T>(
  parser: HeaderParser<T>,
  read: ReadBytesAsync,
): Promise<DbResult<T>> {
  let step = parser.next();
  while (!step.done) {
    const { length, offset } = step.value;
    // Each read's offset comes from the bytes read before it
    const bytes = await read(offset, length); // NOSONAR: sequential by nature
    step = parser.next(bytes);
  }
  return step.value;
}

/**
 * Where the audio starts in a file that can have ID3v2 tags in front of it
 * (MP3, and FLAC from some apps): past them all, or at 0.
 */
export function* skipId3Tags(): Generator<ReadRequest, number, Buffer> {
  let offset = 0;
  for (;;) {
    const tag = yield { length: 10, offset };
    if (tag.length < 10 || tag.toString("latin1", 0, 3) !== "ID3") {
      return offset;
    }
    // Four bytes of seven bits each
    const size =
      ((tag[6] & 0x7f) << 21) |
      ((tag[7] & 0x7f) << 14) |
      ((tag[8] & 0x7f) << 7) |
      (tag[9] & 0x7f);
    const footer = tag[5] & 0x10 ? 10 : 0;
    offset += 10 + size + footer;
  }
}

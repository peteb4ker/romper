/**
 * A watchdog for SD card operations (#653).
 *
 * A card's file system driver can stop responding: on a real card, macOS's
 * FSKit MS-DOS driver hung and an `unlinkat` never returned. Card I/O runs
 * off the main thread (fs.promises, on libuv's thread pool), so the window
 * stays responsive, but an operation that never finishes would leave the
 * write waiting forever. The watchdog gives up on an operation that takes
 * longer than any card should, so the write fails with a message saying
 * the card stopped responding. The operation itself can't be cancelled: a
 * thread blocked in the kernel only returns when the driver does.
 */

import {
  CARD_NOT_RESPONDING_MESSAGE,
  CARD_REMOVED_MESSAGE,
} from "@romper/shared/cardMessages.js";

/**
 * How long one card operation (writing a file, removing a kit folder) may
 * take. Generous: a 30 MB sample on a slow card takes seconds, not a
 * minute.
 */
export const CARD_OPERATION_TIMEOUT_MS = 60_000;

/** The watchdog's limit; tests shorten it */
export const cardWatchdogSettings = { timeoutMs: CARD_OPERATION_TIMEOUT_MS };

/**
 * Shown when the watchdog gives up: the write's message, and setup's
 * (#724), which setup's channels report instead
 */
export { CARD_NOT_RESPONDING_MESSAGE };
export {
  CARD_NOT_RESPONDING_SETUP_MESSAGE,
  CARD_REMOVED_SETUP_MESSAGE,
} from "@romper/shared/cardMessages.js";

/** A card operation didn't finish within the watchdog's limit */
export class CardNotRespondingError extends Error {
  constructor() {
    super(CARD_NOT_RESPONDING_MESSAGE);
    this.name = "CardNotRespondingError";
  }
}

/** The card isn't there any more: it was taken out during a write or setup */
export class CardRemovedError extends Error {
  constructor() {
    super(CARD_REMOVED_MESSAGE);
    this.name = "CardRemovedError";
  }
}

/**
 * Wait for a card operation, but no longer than `timeoutMs`: past that it
 * rejects with {@link CardNotRespondingError}. The operation keeps running;
 * if it fails later, that failure is ignored.
 */
export async function withCardWatchdog<T>(
  operation: Promise<T>,
  timeoutMs = cardWatchdogSettings.timeoutMs,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CardNotRespondingError()), timeoutMs);
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    clearTimeout(timer);
    // A late failure of an abandoned operation isn't anyone's to handle
    operation.catch(() => undefined);
  }
}

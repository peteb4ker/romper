/**
 * What Romper says when the card watchdog gives up on an SD card operation
 * (#653): the card's driver stopped responding. Wording approved on
 * 2026-10-08 (#724).
 */

/** A write to the card stopped (#653) */
export const CARD_NOT_RESPONDING_MESSAGE =
  "The SD card stopped responding, so the write stopped. Eject and reinsert the card, then write again.";

/** The card was taken out, or its reader unplugged, during a write */
export const CARD_REMOVED_MESSAGE =
  "The SD card was taken out before the write finished. Put it back in, then write again.";

/**
 * Setting up a local store from the card stopped (#724). Main reports it;
 * the setup wizard also recognizes it in its checks of the target folder.
 */
export const CARD_NOT_RESPONDING_SETUP_MESSAGE =
  "The SD card stopped responding, so setup stopped. Eject and reinsert the card, then try again.";

/** The card was taken out, or its reader unplugged, during setup */
export const CARD_REMOVED_SETUP_MESSAGE =
  "The SD card was taken out, so setup stopped. Put it back in, then try again.";

/** True for the messages that say what happened to the card during setup */
export function isCardSetupMessage(message: string | undefined): boolean {
  return (
    message === CARD_NOT_RESPONDING_SETUP_MESSAGE ||
    message === CARD_REMOVED_SETUP_MESSAGE
  );
}

/**
 * A write requested while another is still running (#886). Main refuses
 * it and the running write carries on. The write dialog is modal, so this
 * normally can't be seen. Wording approved on #886 (2026-11-22).
 */
export const WRITE_IN_PROGRESS_MESSAGE =
  "A write to the card is already in progress.";

/**
 * The card has things to remove that the write summary didn't show, or
 * needs a confirmation it didn't ask for: probably another card (#884).
 * Main refuses the write; the write panel recognizes this and makes a new
 * summary.
 */
export const CARD_CHANGED_MESSAGE =
  "The card has changed since this summary was made, so nothing was written. Check the updated summary, then write again.";

/** A sample whose file is on the card being written to (#885) */
export const SAMPLE_ON_CARD_MESSAGE =
  "This file is on the SD card itself, so writing could delete or replace it. Copy it to your computer, then add that copy to the kit.";

/** A sample whose card file is another sample's own file (#885) */
export function describeReplacesCardSample(kitName: string): string {
  return `Writing this would replace a file on the SD card that a sample in kit ${kitName} uses. Copy that file to your computer, then add that copy to kit ${kitName}.`;
}

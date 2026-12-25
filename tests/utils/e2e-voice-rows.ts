import type { Page } from "playwright";

const SLOTS = 12;

/** The voices whose rows are out of line with the slot numbers */
export async function misalignedVoices(window: Page): Promise<string[]> {
  return Object.entries(await voiceRowOffsets(window))
    .filter(([, offset]) => offset > 1)
    .map(([voice, offset]) => `${voice}: ${offset}px`);
}

/**
 * How far, in pixels, each voice's sample rows sit from the slot numbers
 * beside them: the largest distance between the middle of a row and the
 * middle of its number, by voice. A stereo pair's right-hand voice shows no
 * rows, so it's left out.
 */
export async function voiceRowOffsets(
  window: Page,
): Promise<Record<string, number>> {
  return window.evaluate((slots) => {
    const middle = (el: Element) => {
      const { height, top } = el.getBoundingClientRect();
      return top + height / 2;
    };
    const numbers = Array.from({ length: slots }, (_, i) =>
      middle(
        document.querySelector(`[data-testid="global-slot-number-${i}"]`)!,
      ),
    );
    const lists = document.querySelectorAll(
      '[data-testid^="sample-list-voice-"]',
    );
    return Object.fromEntries(
      [...lists]
        .filter((list) => list.getBoundingClientRect().width > 0)
        .map((list) => [
          (list as HTMLElement).dataset.testid!.replace("sample-list-", ""),
          Math.max(
            ...[...list.children].map((row, i) =>
              Math.abs(middle(row) - numbers[i]),
            ),
          ),
        ]),
    );
  }, SLOTS);
}

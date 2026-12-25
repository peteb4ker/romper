import type { Session } from "electron";

/**
 * Keep Chromium's spellchecker from downloading anything. On Windows and
 * Linux it fetches a dictionary from Google as soon as a session starts,
 * and neither `spellcheck: false` on the window nor
 * `setSpellCheckerEnabled(false)` stops that: only having no languages does.
 * Call it before the first window opens. A no-op on macOS, whose own
 * spellchecker downloads nothing.
 */
export function preventDictionaryDownload(session: Session): void {
  session.setSpellCheckerLanguages([]);
}

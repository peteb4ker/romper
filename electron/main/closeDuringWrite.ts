import { app, type BrowserWindow, dialog, type Event } from "electron";

import { syncService } from "./services/syncService.js";

const KEEP_WRITING = 0;
const STOP_AND_QUIT = 1;

/** One question at a time, however often the window is closed */
let asking = false;

/**
 * Keep the window open while the card is being written, and ask. Closing
 * the window quits the app, which used to stop the write partway without a
 * word. Returns true when it kept the window open. "Stop and Quit" cancels
 * the write as Cancel does, so the file in progress is finished first.
 *
 * Quitting (Cmd+Q) closes the window too, so it asks as well.
 */
export function askBeforeStoppingWrite(
  win: BrowserWindow,
  event: Event,
): boolean {
  if (!syncService.isWriting()) return false;
  event.preventDefault();
  if (asking) return true;
  asking = true;
  void ask(win).finally(() => {
    asking = false;
  });
  return true;
}

async function ask(win: BrowserWindow): Promise<void> {
  const { response } = await dialog.showMessageBox(win, {
    buttons: ["Keep Writing", "Stop and Quit"],
    cancelId: KEEP_WRITING,
    defaultId: KEEP_WRITING,
    detail:
      "If you stop now, the card will have some of your kits but not all of them. The next write finishes the job.",
    message: "Romper is still writing to the SD card",
    noLink: true,
    type: "warning",
  });
  if (response !== STOP_AND_QUIT) return;
  syncService.cancelSync();
  await syncService.whenIdle();
  app.quit();
}

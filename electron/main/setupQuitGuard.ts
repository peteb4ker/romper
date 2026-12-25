import { app, type BrowserWindow, dialog } from "electron";

import { localStoreSetupService } from "./services/localStoreSetupService.js";

/**
 * Ask before the window closes while setup is building a library. Quitting
 * closes the window first, so this covers Cmd+Q too. Stopping waits for the
 * copy in progress to end, so the cleanup on quit removes all of it.
 */
export function guardSetupOnClose(win: BrowserWindow): void {
  let isAsking = false;
  let mayClose = false;

  win.on("close", (event) => {
    if (mayClose || !localStoreSetupService.isSetupRunning()) return;
    event.preventDefault();
    if (isAsking) return;
    isAsking = true;
    void askToStop(win)
      .then(async (stop) => {
        if (!stop) return;
        await localStoreSetupService.stopForQuit();
        mayClose = true;
        app.quit();
      })
      .finally(() => {
        isAsking = false;
      });
  });
}

async function askToStop(win: BrowserWindow): Promise<boolean> {
  const { response } = await dialog.showMessageBox(win, {
    buttons: ["Keep Setting Up", "Stop and Quit"],
    cancelId: 0,
    defaultId: 0,
    detail:
      "If you quit now, Romper removes what it has copied so far. You can set up again next time.",
    message: "Romper is still setting up your library",
    noLink: true,
    type: "question",
  });
  return response === 1;
}

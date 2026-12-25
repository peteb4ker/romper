import { type BrowserWindow, Menu } from "electron";

/**
 * Right-clicking a text field opens Cut, Copy, Paste and Select All; Electron
 * shows no menu of its own. Anywhere else nothing opens, and what the page
 * handles itself (samples, sequencer steps) never gets here.
 */
export function addTextFieldMenu(win: BrowserWindow): void {
  win.webContents.on("context-menu", (_event, params) => {
    if (!params.isEditable) return;
    const { canCopy, canCut, canPaste, canSelectAll } = params.editFlags;
    const menu = Menu.buildFromTemplate([
      { enabled: canCut, role: "cut" },
      { enabled: canCopy, role: "copy" },
      { enabled: canPaste, role: "paste" },
      { type: "separator" },
      { enabled: canSelectAll, role: "selectAll" },
    ]);
    // From the keyboard (Shift+F10), the mouse may be anywhere
    const at =
      params.menuSourceType === "keyboard" ? { x: params.x, y: params.y } : {};
    menu.popup({ window: win, ...at });
  });
}

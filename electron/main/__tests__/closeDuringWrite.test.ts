import { app, type BrowserWindow, dialog, type Event } from "electron";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askBeforeStoppingWrite } from "../closeDuringWrite";
import { syncService } from "../services/syncService";

vi.mock("electron", () => ({
  app: { quit: vi.fn() },
  dialog: { showMessageBox: vi.fn() },
}));

vi.mock("../services/syncService", () => ({
  syncService: { cancelSync: vi.fn(), isWriting: vi.fn(), whenIdle: vi.fn() },
}));

const win = {} as BrowserWindow;
const closeEvent = () => ({ preventDefault: vi.fn() }) as unknown as Event;
/** Answer the question with the button at `response` */
const answer = (response: number) =>
  vi
    .mocked(dialog.showMessageBox)
    .mockResolvedValue({ checkboxChecked: false, response });
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("[UC-34] Closing the window during a card write", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(syncService.isWriting).mockReturnValue(true);
    vi.mocked(syncService.whenIdle).mockResolvedValue();
  });

  it("lets the window close when nothing is being written", () => {
    vi.mocked(syncService.isWriting).mockReturnValue(false);
    const event = closeEvent();

    expect(askBeforeStoppingWrite(win, event)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
  });

  it("keeps the window open and the write going on Keep Writing", async () => {
    answer(0);
    const event = closeEvent();

    expect(askBeforeStoppingWrite(win, event)).toBe(true);
    await settled();

    expect(event.preventDefault).toHaveBeenCalled();
    expect(syncService.cancelSync).not.toHaveBeenCalled();
    expect(app.quit).not.toHaveBeenCalled();
  });

  it("quits only once the write has stopped on Stop and Quit", async () => {
    answer(1);
    let stopped = () => {};
    vi.mocked(syncService.whenIdle).mockReturnValue(
      new Promise((resolve) => {
        stopped = resolve;
      }),
    );

    askBeforeStoppingWrite(win, closeEvent());
    await settled();
    expect(syncService.cancelSync).toHaveBeenCalledOnce();
    expect(app.quit).not.toHaveBeenCalled();

    stopped();
    await settled();
    expect(app.quit).toHaveBeenCalledOnce();
  });

  it("asks once however often the window is closed", async () => {
    answer(0);
    const second = closeEvent();

    askBeforeStoppingWrite(win, closeEvent());
    expect(askBeforeStoppingWrite(win, second)).toBe(true);
    await settled();

    expect(second.preventDefault).toHaveBeenCalled();
    expect(dialog.showMessageBox).toHaveBeenCalledOnce();
  });
});

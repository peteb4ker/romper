import type { BrowserWindow } from "electron";

import { app, dialog } from "electron";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { localStoreSetupService } from "../services/localStoreSetupService.js";
import { guardSetupOnClose } from "../setupQuitGuard.js";

vi.mock("electron", () => ({
  app: { quit: vi.fn() },
  dialog: { showMessageBox: vi.fn() },
}));
vi.mock("../services/localStoreSetupService.js", () => ({
  localStoreSetupService: {
    isSetupRunning: vi.fn(() => true),
    stopForQuit: vi.fn(() => Promise.resolve()),
  },
}));

describe("[UC-01] [UC-02] closing the window during setup", () => {
  let close: () => boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    const listeners: ((event: { preventDefault: () => void }) => void)[] = [];
    guardSetupOnClose({
      on: (_name: string, listener: (typeof listeners)[0]) =>
        listeners.push(listener),
    } as unknown as BrowserWindow);
    /** Whether the window would close */
    close = () => {
      const preventDefault = vi.fn();
      listeners[0]({ preventDefault });
      return preventDefault.mock.calls.length === 0;
    };
  });

  const answer = (response: number) =>
    vi
      .mocked(dialog.showMessageBox)
      .mockResolvedValueOnce({ checkboxChecked: false, response });

  it("closes without asking when setup isn't running", () => {
    vi.mocked(localStoreSetupService.isSetupRunning).mockReturnValueOnce(false);
    expect(close()).toBe(true);
    expect(dialog.showMessageBox).not.toHaveBeenCalled();
  });

  it("stops setup, then quits, on Stop and Quit", async () => {
    answer(1);
    expect(close()).toBe(false);
    await vi.waitFor(() => expect(app.quit).toHaveBeenCalledTimes(1));
    expect(localStoreSetupService.stopForQuit).toHaveBeenCalledTimes(1);
    // The quit closes the window again, without another question
    expect(close()).toBe(true);
  });

  it("carries on otherwise, and asks again next time", async () => {
    answer(0);
    expect(close()).toBe(false);
    // One question at a time
    expect(close()).toBe(false);
    expect(dialog.showMessageBox).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(localStoreSetupService.stopForQuit).not.toHaveBeenCalled();
    expect(app.quit).not.toHaveBeenCalled();

    answer(0);
    expect(close()).toBe(false);
    expect(dialog.showMessageBox).toHaveBeenCalledTimes(2);
  });
});

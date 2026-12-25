import type { BrowserWindow } from "electron";

import { beforeEach, describe, expect, it, vi } from "vitest";

const popup = vi.hoisted(() => vi.fn());
vi.mock("electron", () => ({
  Menu: { buildFromTemplate: vi.fn(() => ({ popup })) },
}));

import { Menu } from "electron";

import { addTextFieldMenu } from "../textFieldMenu";

const editFlags = {
  canCopy: true,
  canCut: true,
  canPaste: false,
  canSelectAll: true,
};

/** Right-click in a window, as Chromium reports it */
function rightClick(params: object) {
  const on = vi.fn();
  const win = { webContents: { on } } as unknown as BrowserWindow;
  addTextFieldMenu(win);
  const [event, listener] = on.mock.calls[0];
  expect(event).toBe("context-menu");
  listener({}, { editFlags, menuSourceType: "mouse", x: 5, y: 9, ...params });
  return win;
}

describe("[Q-06] text field menu", () => {
  beforeEach(() => vi.clearAllMocks());

  it("offers what the field can do", () => {
    const window = rightClick({ isEditable: true });

    expect(vi.mocked(Menu.buildFromTemplate).mock.calls[0][0]).toEqual([
      { enabled: true, role: "cut" },
      { enabled: true, role: "copy" },
      { enabled: false, role: "paste" },
      { type: "separator" },
      { enabled: true, role: "selectAll" },
    ]);
    expect(popup).toHaveBeenCalledWith({ window });
  });

  it("opens at the field when the keyboard asked for it", () => {
    const window = rightClick({ isEditable: true, menuSourceType: "keyboard" });
    expect(popup).toHaveBeenCalledWith({ window, x: 5, y: 9 });
  });

  it("stays away outside text fields", () => {
    rightClick({ isEditable: false });
    expect(popup).not.toHaveBeenCalled();
  });
});

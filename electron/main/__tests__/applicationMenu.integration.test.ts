import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Integration Tests for Menu IPC System
 *
 * These tests verify the complete menu IPC integration flow:
 * 1. Menu actions in main process trigger IPC events
 * 2. Menu handlers are properly registered and callable
 * 3. Menu system integrates correctly with electron APIs
 */

/** What the tests read of a menu template */
interface MenuItem {
  accelerator?: string;
  click: (item?: MenuItem, window?: unknown) => void;
  id?: string;
  label?: string;
  role?: string;
  submenu: MenuItem[];
}

// Mock electron APIs
const mockApp = {
  getName: vi.fn(() => "Romper"),
  getVersion: vi.fn(() => "1.1.0"),
  isPackaged: false,
  quit: vi.fn(),
  setAboutPanelOptions: vi.fn(),
};

const mockIpcMain = {
  emit: vi.fn(),
  handle: vi.fn(),
  on: vi.fn(),
};

const mockMenu = {
  buildFromTemplate: vi.fn((_template: MenuItem[]) => ({})),
  setApplicationMenu: vi.fn(),
};

// A class, so the menu's `instanceof BrowserWindow` check works
class mockBrowserWindow {
  static getAllWindows = vi.fn((): unknown[] => []);
  static getFocusedWindow = vi.fn();
  webContents = { send: vi.fn() };
}

const mockShell = {
  openExternal: vi.fn(),
};

const mockNativeImage = {
  createFromPath: vi.fn(() => ({
    setTemplateImage: vi.fn(),
  })),
};

// Mock electron modules
vi.mock("electron", () => ({
  app: mockApp,
  BrowserWindow: mockBrowserWindow,
  ipcMain: mockIpcMain,
  Menu: mockMenu,
  nativeImage: mockNativeImage,
  shell: mockShell,
}));

/** Builds the menu afresh and returns the template Electron was given */
async function buildMenu(): Promise<MenuItem[]> {
  vi.resetModules();
  const { createApplicationMenu } = await import("../applicationMenu");
  createApplicationMenu();
  return mockMenu.buildFromTemplate.mock.calls[0][0];
}

function focusWindow() {
  const window = new mockBrowserWindow();
  mockBrowserWindow.getAllWindows.mockReturnValue([window]);
  mockBrowserWindow.getFocusedWindow.mockReturnValue(window);
  return window;
}

/** The item with this label, or a failure that lists the labels there are */
function item(items: MenuItem[], label: string): MenuItem {
  const found = items.find((entry) => entry.label === label);
  if (!found) {
    const labels = items.map((entry) => entry.label ?? entry.role).join(", ");
    throw new Error(`No "${label}" menu item in: ${labels}`);
  }
  return found;
}

describe("Menu IPC Integration Tests", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    mockApp.isPackaged = false;
  });

  it("installs a menu with no Tools menu", async () => {
    const menu = await buildMenu();

    expect(menu.map(({ label }) => label)).not.toContain("Tools");
    expect(mockMenu.setApplicationMenu).toHaveBeenCalledTimes(1);
  });

  it("should register menu IPC handlers", async () => {
    const consoleSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { registerMenuIpcHandlers } = await import("../applicationMenu");

    registerMenuIpcHandlers();

    expect(consoleSpy).toHaveBeenCalledWith(
      "[Menu] Menu IPC handlers registered",
    );
  });

  it.each([
    ["Scan All", "menu-scan-all-kits"],
    ["Change Local Store...", "menu-change-local-store-directory"],
  ])("File > %s sends %s to the window", async (label, channel) => {
    const window = focusWindow();

    item(item(await buildMenu(), "File").submenu, label).click();

    expect(window.webContents.send).toHaveBeenCalledWith(channel);
  });

  it("does nothing on File > Scan All without a window", async () => {
    const scanAll = item(item(await buildMenu(), "File").submenu, "Scan All");

    expect(() => scanAll.click()).not.toThrow();
  });

  describe("[UC-26] Edit > Undo and Redo", () => {
    const editItem = async (label: string) =>
      item(item(await buildMenu(), "Edit").submenu, label);

    it.each([
      ["Undo", "undo", "CmdOrCtrl+Z", "menu-undo"],
      ["Redo", "redo", "Shift+CmdOrCtrl+Z", "menu-redo"],
    ])(
      "%s sends %s's channel to the window it acted on, not the native role",
      async (label, id, accelerator, channel) => {
        const entry = await editItem(label);

        // The native role would only reach text fields, never Romper's undo
        expect(entry.role).toBeUndefined();
        expect(entry.id).toBe(id);
        expect(entry.accelerator).toBe(accelerator);

        const window = new mockBrowserWindow();
        entry.click(entry, window);
        expect(window.webContents.send).toHaveBeenCalledWith(channel);
        expect(mockBrowserWindow.getFocusedWindow).not.toHaveBeenCalled();
      },
    );

    it("falls back to the focused window when the click has none", async () => {
      const focused = focusWindow();
      const undo = await editItem("Undo");

      undo.click(undo, undefined);

      expect(focused.webContents.send).toHaveBeenCalledWith("menu-undo");
    });

    it("does nothing without a window", async () => {
      mockBrowserWindow.getFocusedWindow.mockReturnValue(null);
      const redo = await editItem("Redo");

      expect(() => redo.click(redo, undefined)).not.toThrow();
    });
  });

  it.each([
    ["Romper Manual", "https://peteb4ker.github.io/romper/manual/"],
    ["Rample Manual", "https://squarp.net/rample/manual/"],
  ])("[UC-37] Help > %s opens %s", async (label, url) => {
    item(item(await buildMenu(), "Help").submenu, label).click();

    expect(mockShell.openExternal).toHaveBeenCalledWith(url);
  });

  it("[UC-37] should route the macOS app-menu About entry to the custom AboutDialog IPC", async () => {
    const platform = vi.spyOn(process, "platform", "get");
    platform.mockReturnValue("darwin");
    const window = focusWindow();

    try {
      const menu = await buildMenu();
      const about = item(item(menu, "Romper").submenu, "About Romper");

      // It must be a click handler, not the generic native { role: "about" }
      expect(about.role).toBeUndefined();
      about.click();
      expect(window.webContents.send).toHaveBeenCalledWith("menu-about");

      // No duplicate About entry should leak into the Help menu on macOS
      expect(
        item(menu, "Help").submenu.map(({ label }) => label),
      ).not.toContain("About Romper");
    } finally {
      platform.mockRestore();
    }
  });

  describe("[UC-37] dev tools in the View menu", () => {
    it.each([
      { packaged: false, setting: "", shown: true },
      { packaged: true, setting: "", shown: false },
      { packaged: true, setting: "1", shown: true },
    ])(
      "shown: $shown when packaged is $packaged and ROMPER_ENABLE_DEVTOOLS is '$setting'",
      async ({ packaged, setting, shown }) => {
        mockApp.isPackaged = packaged;
        vi.stubEnv("ROMPER_ENABLE_DEVTOOLS", setting);

        const roles = item(await buildMenu(), "View").submenu.map(
          ({ role }) => role,
        );

        for (const role of ["reload", "forceReload", "toggleDevTools"]) {
          expect(roles.includes(role), role).toBe(shown);
        }
      },
    );
  });
});

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock electron app - vi.mock is hoisted, so we cannot reference variables here.
// The actual return value is set in beforeEach via mockReturnValue.
vi.mock("electron", () => ({
  app: {
    getPath: vi.fn(),
  },
}));

// Each test gets its own directory under the OS temp dir (see beforeEach),
// so nothing is written into the source tree.
let TEST_DATA_DIR: string;

import { app } from "electron";

import { loadSettings } from "../../mainProcessSetup.js";
import { SettingsService } from "../settingsService.js";

const mockApp = vi.mocked(app);

describe("[UC-35] SettingsService Integration Tests", () => {
  let settingsService: SettingsService;

  beforeEach(() => {
    TEST_DATA_DIR = fs.mkdtempSync(
      path.join(os.tmpdir(), "romper-settings-service-"),
    );

    // Set the mock return value for app.getPath
    mockApp.getPath.mockReturnValue(TEST_DATA_DIR);

    settingsService = new SettingsService();

    // Silence console.log for tests
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    fs.rmSync(TEST_DATA_DIR, { force: true, recursive: true });
    vi.restoreAllMocks();
  });

  // What a relaunch does. Load the file, change one setting, load
  // again: every other setting survives.
  describe("[UC-04] [UC-06] Load, write, load again", () => {
    it("keeps the theme and destructive-action preference across a relaunch", () => {
      const settingsPath = path.join(TEST_DATA_DIR, "romper-settings.json");
      fs.writeFileSync(
        settingsPath,
        JSON.stringify({
          confirmDestructiveActions: false,
          fromANewerVersion: { kept: true },
          localStorePath: "/store",
          themeMode: "dark",
        }),
      );

      // Launch: load, then the user picks a card folder
      const firstLaunch = loadSettings(settingsPath);
      settingsService.writeSetting(
        firstLaunch,
        "sdCardPath",
        "/Volumes/RAMPLE",
      );

      // Next launch
      const secondLaunch = loadSettings(settingsPath);
      expect(secondLaunch).toEqual({
        confirmDestructiveActions: false,
        fromANewerVersion: { kept: true },
        localStorePath: "/store",
        sdCardPath: "/Volumes/RAMPLE",
        themeMode: "dark",
      });
      expect(settingsService.readSettings(secondLaunch).themeMode).toBe("dark");
    });

    it("saves a preference changed in Preferences for the next launch", () => {
      const settingsPath = path.join(TEST_DATA_DIR, "romper-settings.json");
      const settings = loadSettings(settingsPath);

      settingsService.writeSetting(settings, "localStorePath", "/store");
      settingsService.writeSetting(settings, "themeMode", "light");
      settingsService.writeSetting(
        settings,
        "confirmDestructiveActions",
        false,
      );
      settingsService.writeSetting(settings, "localStorePath", "/other-store");

      expect(loadSettings(settingsPath)).toEqual({
        confirmDestructiveActions: false,
        localStorePath: "/other-store",
        themeMode: "light",
      });
      expect(fs.readdirSync(TEST_DATA_DIR)).toEqual(["romper-settings.json"]);
    });
  });
});

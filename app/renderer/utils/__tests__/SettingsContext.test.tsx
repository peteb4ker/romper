import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsProvider, useKeepBeat, useSettings } from "../SettingsContext";

/** The hook inside the provider, once the settings have loaded */
async function load<T>(hook: () => T) {
  const { result } = renderHook(() => ({ hook: hook(), ...useSettings() }), {
    wrapper: SettingsProvider,
  });
  await waitFor(() => expect(result.current.isInitialized).toBe(true));
  return result;
}
const loadSettings = () => load(() => null);

/** The system's own appearance */
function systemPrefersDark(dark: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((media: string) => ({
      addEventListener: vi.fn(),
      matches: dark,
      media,
      removeEventListener: vi.fn(),
    })),
  );
}

describe("[UC-35] SettingsContext", () => {
  const api = () => vi.mocked(globalThis.electronAPI);

  beforeEach(() => {
    systemPrefersDark(false);
    vi.spyOn(console, "error").mockImplementation(() => {});
    api().readSettings.mockResolvedValue({
      confirmDestructiveActions: true,
      localStorePath: "/test/path",
      themeMode: "light",
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.documentElement.classList.remove("dark");
  });

  it("loads the saved settings", async () => {
    const result = await loadSettings();

    expect(result.current).toMatchObject({
      confirmDestructiveActions: true,
      error: null,
      isDarkMode: false,
      localStorePath: "/test/path",
      themeMode: "light",
    });
  });

  it("uses the defaults for settings that aren't saved", async () => {
    api().readSettings.mockResolvedValue({});
    const result = await loadSettings();

    expect(result.current).toMatchObject({
      confirmDestructiveActions: true,
      localStorePath: null,
      themeMode: "system",
    });
  });

  it("says why the settings couldn't be read, until the error is cleared", async () => {
    api().readSettings.mockRejectedValue(new Error("Read failed"));
    const result = await loadSettings();
    expect(result.current.error).toBe("Read failed");

    act(() => result.current.clearError());
    expect(result.current.error).toBeNull();
  });

  it("saves a new local store path", async () => {
    const result = await loadSettings();

    await act(() => result.current.setLocalStorePath("/new/path"));

    expect(api().setSetting).toHaveBeenCalledWith(
      "localStorePath",
      "/new/path",
    );
    expect(result.current.localStorePath).toBe("/new/path");
  });

  it("applies a new theme to the page", async () => {
    const result = await loadSettings();
    expect(document.documentElement).not.toHaveClass("dark");

    await act(() => result.current.setThemeMode("dark"));

    expect(result.current).toMatchObject({
      isDarkMode: true,
      themeMode: "dark",
    });
    expect(document.documentElement).toHaveClass("dark");
  });

  it.each([true, false])(
    "follows the system when the theme is System (dark: %s)",
    async (dark) => {
      systemPrefersDark(dark);
      api().readSettings.mockResolvedValue({ themeMode: "system" });

      const result = await loadSettings();

      expect(result.current.isDarkMode).toBe(dark);
    },
  );

  it.each([
    [
      "setConfirmDestructiveActions",
      false,
      "Failed to save destructive-action confirmation setting: Disk full",
    ],
    ["setThemeMode", "dark", "Failed to save theme mode: Disk full"],
    [
      "setLocalStorePath",
      "/new/path",
      "Failed to save local store path: Disk full",
    ],
  ] as const)(
    "%s keeps the old value and says why when the save fails",
    async (setter, value, error) => {
      api().setSetting.mockRejectedValue(new Error("Disk full"));
      const result = await loadSettings();

      await act(() =>
        (result.current[setter] as (value: unknown) => Promise<boolean>)(value),
      );

      expect(result.current).toMatchObject({
        confirmDestructiveActions: true,
        error,
        localStorePath: "/test/path",
        themeMode: "light",
      });
      expect(console.error).toHaveBeenCalled();
    },
  );

  it("useSettings needs a provider", () => {
    expect(() => renderHook(() => useSettings())).toThrow(
      "useSettings must be used within a SettingsProvider",
    );
  });

  describe("[UC-30] keeping the beat between kits", () => {
    it("is off until it's turned on, and saves the choice", async () => {
      const result = await load(useKeepBeat);
      expect(result.current.hook.keepBeat).toBe(false);

      await act(async () => {
        expect(await result.current.hook.setKeepBeat!(true)).toBe(true);
      });

      expect(api().setSetting).toHaveBeenCalledWith("keepBeat", true);
      expect(result.current.hook.keepBeat).toBe(true);
    });

    it("stays as it was when the save fails", async () => {
      api().setSetting.mockRejectedValue(new Error("Disk full"));
      const result = await load(useKeepBeat);

      await act(async () => {
        expect(await result.current.hook.setKeepBeat!(true)).toBe(false);
      });

      expect(result.current.hook.keepBeat).toBe(false);
    });

    it("is off without a provider", () => {
      const { result } = renderHook(() => useKeepBeat());
      expect(result.current).toEqual({
        keepBeat: false,
        setKeepBeat: undefined,
      });
    });
  });
});

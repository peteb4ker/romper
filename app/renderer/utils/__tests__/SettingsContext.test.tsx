import { act, renderHook } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { setupElectronAPIMock } from "../../../../tests/mocks/electron/electronAPI";
import { SettingsProvider, useKeepBeat, useSettings } from "../SettingsContext";

// Mock electronAPI
const mockElectronAPI = {
  getLocalStoreStatus: vi.fn(),
  readSettings: vi.fn(),
  setSetting: vi.fn(),
};

// Mock matchMedia
const mediaQueryList = (query: string, matches: boolean): MediaQueryList => ({
  addEventListener: vi.fn(),
  addListener: vi.fn(),
  dispatchEvent: vi.fn(),
  matches,
  media: query,
  onchange: null,
  removeEventListener: vi.fn(),
  removeListener: vi.fn(),
});
const mockMatchMedia = vi.fn((query: string) =>
  mediaQueryList(query, query === "(prefers-color-scheme: dark)"),
);

describe("[UC-35] SettingsContext", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Re-setup electronAPI mock after clearAllMocks
    setupElectronAPIMock();

    // Setup window mocks using centralized mocks
    Object.assign(window.electronAPI, mockElectronAPI);
    window.matchMedia = mockMatchMedia;

    // Mock document.documentElement.classList
    document.documentElement.classList.toggle = vi.fn();

    // Mock console methods
    vi.spyOn(console, "error").mockImplementation(() => {});

    // Default mock implementations
    mockElectronAPI.readSettings.mockResolvedValue({
      confirmDestructiveActions: true,
      darkMode: false,
      localStorePath: "/test/path",
      sdCardPath: "/test/sd/card",
      themeMode: "light",
    });

    mockElectronAPI.setSetting.mockResolvedValue(undefined);

    mockElectronAPI.getLocalStoreStatus.mockResolvedValue({
      hasLocalStore: true,
      isValid: true,
      localStorePath: "/test/path",
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("SettingsProvider initialization", () => {
    it("initializes with settings from electronAPI", async () => {
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      // Wait for the full initialization cycle to complete
      await act(async () => {
        // Wait for multiple frames to ensure all async operations complete
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      expect(result.current).not.toBe(null);
      expect(result.current.isInitialized).toBe(true);
      expect(result.current.localStorePath).toBe("/test/path");
      expect(result.current.themeMode).toBe("light");
      expect(result.current.isDarkMode).toBe(false);
      expect(result.current.confirmDestructiveActions).toBe(true);
    });

    it("handles initialization errors gracefully", async () => {
      mockElectronAPI.readSettings.mockRejectedValue(new Error("Read failed"));

      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      expect(result.current).not.toBe(null);
      expect(result.current.isInitialized).toBe(true);
      expect(result.current.error).toBe("Read failed");
    });

    it("applies default values when settings are missing", async () => {
      mockElectronAPI.readSettings.mockResolvedValue({});

      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      expect(result.current).not.toBe(null);
      expect(result.current.localStorePath).toBe(null);
      expect(result.current.themeMode).toBe("system");
      expect(result.current.confirmDestructiveActions).toBe(true);
    });
  });

  describe("Settings updates", () => {
    it("updates local store path", async () => {
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      await act(async () => {
        await result.current.setLocalStorePath("/new/path");
      });

      expect(mockElectronAPI.setSetting).toHaveBeenCalledWith(
        "localStorePath",
        "/new/path",
      );
      expect(result.current.localStorePath).toBe("/new/path");
    });

    it("updates theme mode and applies dark class", async () => {
      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      await act(async () => {
        await result.current.setThemeMode("dark");
      });

      expect(result.current.themeMode).toBe("dark");
      expect(result.current.isDarkMode).toBe(true);
      expect(document.documentElement.classList.toggle).toHaveBeenCalledWith(
        "dark",
        true,
      );
    });

    it("handles system theme preference", async () => {
      // System prefers dark
      mockMatchMedia.mockReturnValue(
        mediaQueryList("(prefers-color-scheme: dark)", true),
      );

      mockElectronAPI.readSettings.mockResolvedValue({
        themeMode: "system",
      });

      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      expect(result.current).not.toBe(null);
      expect(result.current.themeMode).toBe("system");
      expect(result.current.isDarkMode).toBe(true);
    });
  });

  describe("[UC-30] keeping the beat between kits", () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <SettingsProvider>{children}</SettingsProvider>
    );
    const load = async () => {
      const view = renderHook(() => useKeepBeat(), { wrapper });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      return view.result;
    };

    it("is off until it's turned on, and saves the choice", async () => {
      const result = await load();
      expect(result.current.keepBeat).toBe(false);
      await act(async () => {
        expect(await result.current.setKeepBeat!(true)).toBe(true);
      });
      expect(mockElectronAPI.setSetting).toHaveBeenCalledWith("keepBeat", true);
      expect(result.current.keepBeat).toBe(true);
    });

    it("stays as it was when the save fails", async () => {
      mockElectronAPI.setSetting.mockRejectedValue(new Error("Disk full"));
      const result = await load();
      await act(async () => {
        expect(await result.current.setKeepBeat!(true)).toBe(false);
      });
      expect(result.current.keepBeat).toBe(false);
    });

    it("is off without a provider", () => {
      const { result } = renderHook(() => useKeepBeat());
      expect(result.current).toEqual({
        keepBeat: false,
        setKeepBeat: undefined,
      });
    });
  });

  describe("Error handling", () => {
    it("surfaces setConfirmDestructiveActions failures in error state", async () => {
      mockElectronAPI.setSetting.mockRejectedValue(new Error("Save failed"));

      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      await act(async () => {
        await result.current.setConfirmDestructiveActions(false);
      });

      expect(result.current).not.toBe(null);
      expect(console.error).toHaveBeenCalledWith(
        "Failed to update confirmDestructiveActions setting:",
        expect.any(Error),
      );
      expect(result.current.error).toBe(
        "Failed to save destructive-action confirmation setting: Save failed",
      );
      // The failed value must not be reflected in state
      expect(result.current.confirmDestructiveActions).toBe(true);
    });

    it("surfaces setThemeMode failures in error state without changing the theme", async () => {
      mockElectronAPI.setSetting.mockRejectedValue(new Error("Disk full"));

      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      await act(async () => {
        await result.current.setThemeMode("dark");
      });

      expect(result.current.error).toBe("Failed to save theme mode: Disk full");
      expect(result.current.themeMode).toBe("light");
    });

    it("surfaces setLocalStorePath failures in error state without changing the path", async () => {
      mockElectronAPI.setSetting.mockRejectedValue(new Error("EACCES"));

      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      await act(async () => {
        await result.current.setLocalStorePath("/new/path");
      });

      expect(result.current.error).toBe(
        "Failed to save local store path: EACCES",
      );
      expect(result.current.localStorePath).toBe("/test/path");
    });

    it("clears error state", async () => {
      mockElectronAPI.readSettings.mockRejectedValue(new Error("Init failed"));

      const wrapper = ({ children }: { children: React.ReactNode }) => (
        <SettingsProvider>{children}</SettingsProvider>
      );

      const { result } = renderHook(() => useSettings(), { wrapper });

      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });

      expect(result.current).not.toBe(null);
      expect(result.current.error).toBe("Init failed");

      act(() => {
        result.current.clearError();
      });

      expect(result.current).not.toBe(null);
      expect(result.current.error).toBe(null);
    });
  });

  describe("useSettings hook", () => {
    it("throws error when used outside SettingsProvider", () => {
      expect(() => {
        renderHook(() => useSettings());
      }).toThrow("useSettings must be used within a SettingsProvider");
    });
  });
});

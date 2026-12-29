import { vi } from "vitest";

import type { SettingsContextProps } from "../../app/renderer/utils/SettingsContext";

/**
 * A complete `useSettings()` value for tests that mock the hook. Pass the
 * fields a test cares about as overrides.
 */
export const createMockSettings = (
  overrides: Partial<SettingsContextProps> = {},
): SettingsContextProps => ({
  clearError: vi.fn(),
  confirmDestructiveActions: true,
  error: null,
  isDarkMode: false,
  isInitialized: true,
  isLoading: false,
  keepBeat: false,
  localStorePath: "/mock/local/store",
  localStoreStatus: null,
  refreshLocalStoreStatus: vi.fn(() => Promise.resolve(undefined)),
  setConfirmDestructiveActions: vi.fn(() => Promise.resolve(true)),
  setKeepBeat: vi.fn(() => Promise.resolve(true)),
  setLocalStorePath: vi.fn(() => Promise.resolve(true)),
  setThemeMode: vi.fn(() => Promise.resolve(true)),
  setTuningKey: vi.fn(() => Promise.resolve(true)),
  themeMode: "light",
  tuningKey: "C",
  ...overrides,
});

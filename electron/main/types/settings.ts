import type { NoteName } from "@romper/shared/sampleEdit.js";

/**
 * Type definitions for in-memory settings management
 */

/**
 * The settings held in main. Keys Romper doesn't know (from a newer version,
 * say) are kept as loaded, so writing a setting never drops them.
 */
export interface InMemorySettings
  extends KnownSettings, Record<string, unknown> {}

/** The settings Romper knows about, as saved in `romper-settings.json`. */
export interface KnownSettings {
  /** Ask before deleting a sample. The renderer defaults it to on. */
  confirmDestructiveActions?: boolean;

  /** Carry the sequencer's beat to the next kit. Off by default. */
  keepBeat?: boolean;

  /** Path to the local store directory. Can be null if not configured. */
  localStorePath: null | string;

  /** The SD card folder chosen in the sync dialog. */
  sdCardPath?: null | string;

  /** Light, dark or follow the system. The renderer defaults it to system. */
  themeMode?: ThemeMode;

  /** The key samples are tuned to by default. The renderer defaults it to C. */
  tuningKey?: NoteName;
}

export type ThemeMode = "dark" | "light" | "system";

import { isNoteName } from "@romper/shared/sampleEdit.js";
import fs from "node:fs";

import type { InMemorySettings, KnownSettings } from "./types/settings.js";

type KnownSettingKey = keyof KnownSettings;

const isOptionalPath = (value: unknown): boolean =>
  value === null || value === undefined || typeof value === "string";

/** What each known setting may hold. Anything else is refused. */
const KNOWN_SETTING_CHECKS: Record<KnownSettingKey, (v: unknown) => boolean> = {
  confirmDestructiveActions: (v) => typeof v === "boolean",
  keepBeat: (v) => typeof v === "boolean",
  localStorePath: isOptionalPath,
  sdCardPath: isOptionalPath,
  themeMode: (v) => v === "dark" || v === "light" || v === "system",
  tuningKey: isNoteName,
};

/**
 * Keys that reach an object's prototype. Never a setting: an inherited
 * `sdCardPath` or `localStorePath` would make any folder an allowed root.
 */
const PROTOTYPE_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/**
 * Empty in-memory settings. The object has no prototype, so a setting that
 * isn't saved reads as undefined, never as something inherited.
 */
export function createSettings(): InMemorySettings {
  const settings = Object.create(null) as InMemorySettings;
  settings.localStorePath = null;
  return settings;
}

export function isKnownSettingKey(key: string): key is KnownSettingKey {
  return Object.hasOwn(KNOWN_SETTING_CHECKS, key);
}

/**
 * Whether `value` may be saved under `key`. Known settings must have the
 * right type; a key that reaches an object's prototype is refused; other
 * keys are kept as they are.
 */
export function isValidSettingValue(key: string, value: unknown): boolean {
  if (PROTOTYPE_KEYS.has(key)) return false;
  return isKnownSettingKey(key) ? KNOWN_SETTING_CHECKS[key](value) : true;
}

/**
 * Turn the parsed settings file into in-memory settings. Every key is kept,
 * known or not, except a known setting whose value has the wrong type,
 * which is dropped so its default applies, and a key that reaches an
 * object's prototype.
 */
export function normalizeSettings(
  parsed: Record<string, unknown>,
): InMemorySettings {
  const settings = createSettings();
  for (const [key, value] of Object.entries(parsed)) {
    if (isValidSettingValue(key, value)) {
      settings[key] = value;
    } else {
      console.warn(
        `[Settings] Ignoring saved ${key}: ${JSON.stringify(value)} isn't a valid value`,
      );
    }
  }
  // An empty path means no store
  settings.localStorePath = settings.localStorePath || null;
  return settings;
}

/**
 * Write the settings file through a temporary file and a rename, so a crash
 * or a full disk mid-write leaves the old file whole instead of a truncated
 * one.
 */
export function writeSettingsFile(
  settingsPath: string,
  settings: InMemorySettings,
): void {
  const tempPath = `${settingsPath}.${process.pid}.tmp`;
  try {
    const fd = fs.openSync(tempPath, "w");
    try {
      fs.writeFileSync(fd, JSON.stringify(settings, null, 2), "utf-8");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tempPath, settingsPath);
  } catch (error) {
    fs.rmSync(tempPath, { force: true });
    throw error;
  }
}

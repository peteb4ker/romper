import type { NoteName } from "@romper/shared/sampleEdit";

import { useCallback } from "react";

import { type ThemeMode, useSettings } from "../../../utils/SettingsContext";
import { useMessageApi } from "./useMessageApi";

export const THEME_NOT_SAVED = "Couldn't save the theme setting. Try again.";

export const CONFIRM_DESTRUCTIVE_NOT_SAVED =
  'Couldn\'t save the "Confirm destructive actions" setting. Try again.';

export const TUNING_KEY_NOT_SAVED = "Couldn't save the default key. Try again.";

/**
 * The theme, "Confirm destructive actions" and default key setters, saying so when a
 * save fails. The setting only changes once it's saved, so the control
 * keeps showing the saved value (#570).
 */
export function usePreferenceSaves() {
  const { setConfirmDestructiveActions, setThemeMode, setTuningKey } =
    useSettings();
  const { showMessage } = useMessageApi();

  const saveThemeMode = useCallback(
    async (mode: ThemeMode) => {
      if (!(await setThemeMode(mode))) showMessage(THEME_NOT_SAVED, "error");
    },
    [setThemeMode, showMessage],
  );

  const saveConfirmDestructiveActions = useCallback(
    async (enabled: boolean) => {
      if (!(await setConfirmDestructiveActions(enabled))) {
        showMessage(CONFIRM_DESTRUCTIVE_NOT_SAVED, "error");
      }
    },
    [setConfirmDestructiveActions, showMessage],
  );

  const saveTuningKey = useCallback(
    async (key: NoteName) => {
      if (!(await setTuningKey(key))) {
        showMessage(TUNING_KEY_NOT_SAVED, "error");
      }
    },
    [setTuningKey, showMessage],
  );

  return { saveConfirmDestructiveActions, saveThemeMode, saveTuningKey };
}

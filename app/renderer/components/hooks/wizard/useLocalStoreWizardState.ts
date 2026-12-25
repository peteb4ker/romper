import { useCallback, useEffect, useMemo, useState } from "react";

import type { ElectronAPI } from "../../../electron.d";

import { defaultLibraryFolder } from "./wizardInitUtils";

export type LocalStoreSource = "blank" | "sdcard" | "squarp";

export interface LocalStoreWizardState {
  /** Kit folders on the chosen card, once it has been read */
  cardKitCount?: number;
  error: null | string;
  /** Reading the chosen card, which can take a while if it's slow */
  isCheckingCard?: boolean;
  isInitializing: boolean;
  /** Why the chosen card can't be used */
  kitFolderValidationError?: null | string;
  sdCardSourcePath?: string; // Renamed from localStorePath for clarity
  source: LocalStoreSource | null;
  targetPath: string;
}

export interface ProgressEvent {
  currentKit?: number;
  file?: string;
  kitName?: string;
  percent?: number;
  phase: string;
  totalKits?: number;
}

/**
 * A setup summary line for a pair setup linked automatically (#537 rule 2).
 * `message` names the kit.
 */
export interface StereoImportNotice {
  kitName: string;
  message: string;
  voiceNumber: number;
}

export interface TruncationWarning {
  kept: number;
  kitName: string;
  skipped: number;
  /** The files left out, in the order the scan met them (#518) */
  skippedFiles: string[];
  total: number;
  voiceNumber: number;
}

export interface UseLocalStoreWizardStateOptions {
  api: ElectronAPI;
}

/**
 * Hook for managing Local Store Wizard state
 * Extracted from useLocalStoreWizard to reduce complexity
 */
export function useLocalStoreWizardState({
  api,
}: UseLocalStoreWizardStateOptions) {
  // Each mount starts with no source chosen; the default target loads below
  const [state, setState] = useState<LocalStoreWizardState>({
    error: null,
    isInitializing: false,
    source: null,
    targetPath: "",
  });
  const [defaultPath, setDefaultPath] = useState("");
  const [progress, setProgress] = useState<null | ProgressEvent>(null);

  // --- State setters ---
  // An error is about the folder it was tried with, so a new one clears it
  const setTargetPath = useCallback(
    (targetPath: string) =>
      setState((s) => ({ ...s, error: null, targetPath })),
    [],
  );
  const setSource = useCallback(
    (source: LocalStoreSource) => setState((s) => ({ ...s, source })),
    [],
  );
  const setError = useCallback(
    (error: null | string) => setState((s) => ({ ...s, error })),
    [],
  );
  const setIsInitializing = useCallback(
    (isInitializing: boolean) => setState((s) => ({ ...s, isInitializing })),
    [],
  );
  const setSdCardPath = useCallback(
    (sdCardSourcePath: string) =>
      setState((s) => ({
        ...s,
        kitFolderValidationError: undefined,
        sdCardSourcePath,
      })),
    [],
  );

  // --- State update helper ---
  const setWizardState = useCallback(
    (patch: Partial<LocalStoreWizardState>) => {
      setState((s) => ({ ...s, ...patch }));
    },
    [],
  );

  // Progress management
  const setProgressState = useCallback((newProgress: null | ProgressEvent) => {
    setProgress(newProgress);
  }, []);

  // --- Load default path on mount ---
  useEffect(() => {
    const loadDefaultPath = async () => {
      try {
        // Safely call getUserHomeDir without passing the whole API object
        if (api?.getUserHomeDir) {
          const homeDir = await api.getUserHomeDir();
          if (typeof homeDir === "string" && homeDir.length > 0) {
            const path = defaultLibraryFolder(homeDir);
            setDefaultPath(path);
            // Unless something was typed or picked while it loaded
            setState((s) => (s.targetPath ? s : { ...s, targetPath: path }));
            return;
          }
        }
      } catch (error) {
        console.error("Failed to get home directory:", error);
      }

      // Fallback to empty string if API call fails
      setDefaultPath("");
    };

    void loadDefaultPath();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Derived UI helpers ---
  const isSdCardSource = state.source === "sdcard";
  const errorMessage = state.error || state.kitFolderValidationError || null;
  const canInitialize = Boolean(
    state.targetPath &&
    state.source &&
    (!isSdCardSource ||
      (state.sdCardSourcePath &&
        !state.isCheckingCard &&
        !state.kitFolderValidationError)) &&
    !state.isInitializing,
  );

  return useMemo(
    () => ({
      canInitialize,
      defaultPath,
      errorMessage,

      progress,
      setError,

      setIsInitializing,
      setProgress: setProgressState,
      setSdCardPath,
      setSource,
      // Setters
      setTargetPath,
      setWizardState,
      // State
      state,
    }),
    [
      canInitialize,
      defaultPath,
      errorMessage,
      progress,
      setError,
      setIsInitializing,
      setProgressState,
      setSdCardPath,
      setSource,
      setTargetPath,
      setWizardState,
      state,
    ],
  );
}

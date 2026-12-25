import { useCallback, useMemo, useRef } from "react";

import type { ElectronAPI } from "../../../electron.d";

import { config } from "../../../config";
import { createLogger } from "../../../utils/logger";
import { LOCAL_STORE_SETTING_NOT_SAVED } from "../shared/useChooseExistingLocalStore";
import { SetupCancelledError } from "./setupCancelled";
import {
  bankNamesSourcePath,
  useLocalStoreWizardFileOps,
} from "./useLocalStoreWizardFileOps";
import {
  type LocalStoreSource,
  type ProgressEvent,
  type StereoImportNotice,
  type TruncationWarning,
  useLocalStoreWizardState,
} from "./useLocalStoreWizardState";
import {
  type StepProgressParams,
  useWizardProgress,
} from "./useWizardProgress";
import {
  getElectronAPI,
  normalizeErrorMessage,
  runPreChecks,
} from "./wizardInitUtils";

// Re-export types for convenience
export type { LocalStoreSource, ProgressEvent };
export type { LocalStoreWizardState } from "./useLocalStoreWizardState";

declare global {
  interface Window {
    electronAPI: ElectronAPI;
  }
}

const log = createLogger("LocalStoreWizard");

/** What a finished setup tells the user about the store it built */
export interface SetupSummary {
  /** The copy of the card's _save folder failed; setup went ahead (#802) */
  rampleSaveNotice?: string;
  stereoNotices: StereoImportNotice[];
  truncationWarnings: TruncationWarning[];
}

// --- Main Hook ---
export function useLocalStoreWizard(
  onProgress?: (p: ProgressEvent) => void,
  setLocalStorePath?: (path: string) => Promise<boolean>,
) {
  const api = useElectronAPI();

  // State management hook
  const stateHook = useLocalStoreWizardState({ api });
  const { defaultPath, progress, state } = stateHook;

  // Progress reporting (wizard state + optional external callback)
  const { reportProgress, reportStepProgress } = useWizardProgress(
    stateHook.setProgress,
    onProgress,
  );

  // Cancel: main aborts its download or extraction, and the wizard
  // stops before its next step or kit
  const cancelRequested = useRef(false);
  const throwIfCancelled = useCallback(() => {
    if (cancelRequested.current) throw new SetupCancelledError();
  }, []);
  const cancellableStepProgress = useCallback(
    (params: StepProgressParams) =>
      reportStepProgress({
        ...params,
        onStep: async (item, idx) => {
          throwIfCancelled();
          await params.onStep(item, idx);
        },
      }),
    [reportStepProgress, throwIfCancelled],
  );
  const cancelSetup = useCallback(async () => {
    cancelRequested.current = true;
    await api.cancelSetup?.();
  }, [api]);

  // File operations hook
  const fileOpsHook = useLocalStoreWizardFileOps({
    api,
    reportProgress,
    reportStepProgress: cancellableStepProgress,
    setError: stateHook.setError,
    setWizardState: stateHook.setWizardState,
    throwIfCancelled,
  });

  // Save the new store as the local store setting; resolves false if the
  // setting couldn't be saved (#528)
  const setLocalStorePathHelper = useCallback(async (): Promise<boolean> => {
    log.debug(
      `setLocalStorePath callback available: ${!!setLocalStorePath}, targetPath: ${state.targetPath}`,
    );

    try {
      if (setLocalStorePath) {
        return await setLocalStorePath(state.targetPath);
      }
      if (api.setSetting) {
        log.debug("Falling back to api.setSetting");
        await api.setSetting("localStorePath", state.targetPath);
        return true;
      }
      log.debug("No method available to set local store path!");
      return false;
    } catch (error) {
      log.error("Couldn't save the local store setting:", error);
      return false;
    }
  }, [state.targetPath, setLocalStorePath, api]);

  // A store setup built but couldn't save as the setting (#528). It's kept,
  // and the next Initialize only tries the save again.
  const unsavedStore = useRef<{
    summary: SetupSummary;
    targetPath: string;
  } | null>(null);

  // The last step of setup: save the finished store as the setting. If
  // that fails the store is kept, not cleaned up, and the wizard says so.
  const saveFinishedStore = useCallback(
    async (summary: SetupSummary) => {
      if (await setLocalStorePathHelper()) {
        unsavedStore.current = null;
        log.debug("initialize completed successfully");
        // Returned, not stored: the caller decides what to show from this
        // run's result, never from state captured before it ran
        return { ...summary, success: true as const };
      }
      unsavedStore.current = { summary, targetPath: state.targetPath };
      stateHook.setError(LOCAL_STORE_SETTING_NOT_SAVED);
      return { error: LOCAL_STORE_SETTING_NOT_SAVED, success: false as const };
    },
    [setLocalStorePathHelper, state.targetPath, stateHook],
  );

  // Try again after the setting wasn't saved: the store is already built
  const retrySavingStore = useCallback(
    async (summary: SetupSummary) => {
      stateHook.setIsInitializing(true);
      stateHook.setError(null);
      try {
        return await saveFinishedStore(summary);
      } finally {
        stateHook.setIsInitializing(false);
      }
    },
    [saveFinishedStore, stateHook],
  );

  // Helper function to handle source-specific operations
  const processSource = useCallback(async () => {
    if (state.source === "sdcard") {
      if (!state.sdCardSourcePath) throw new Error("No SD card path selected");
      log.debug("initialize - copying SD card kits");
      await fileOpsHook.validateAndCopySdCardKits(
        state.sdCardSourcePath,
        state.targetPath,
      );
    } else if (state.source === "squarp") {
      log.debug("initialize - extracting Squarp archive");
      await fileOpsHook.extractSquarpArchive(state.targetPath);
      log.debug("initialize - Squarp archive extraction completed");
      // Add a small delay to ensure filesystem sync
      await new Promise((resolve) => setTimeout(resolve, 100));
      log.debug("initialize - filesystem sync delay completed");
    }
  }, [state.source, state.sdCardSourcePath, state.targetPath, fileOpsHook]);

  // Setup failed or was cancelled: say why (unless cancelled) and remove
  // what this run wrote (kit folders it extracted or copied), moving its
  // database aside, so a retry starts fresh. Main only acts on what this
  // setup created.
  const handleSetupFailure = useCallback(
    async (e: unknown, writingStarted: boolean) => {
      const cancelled =
        e instanceof SetupCancelledError || cancelRequested.current;
      const errorMessage = e instanceof Error ? e.message : "Unknown error";
      if (cancelled) {
        log.debug("initialize cancelled");
      } else {
        log.error("initialize error:", e);
        stateHook.setError(normalizeErrorMessage(errorMessage));
      }
      if (writingStarted && state.targetPath) {
        await cleanUpPartialStore(api, state.targetPath);
      }
      return cancelled
        ? { cancelled: true, success: false as const }
        : { error: errorMessage, success: false as const };
    },
    [api, state.targetPath, stateHook],
  );

  const runSetup = useCallback(async () => {
    log.debug("initialize starting");
    stateHook.setIsInitializing(true);
    stateHook.setError(null);
    stateHook.setProgress(null);
    cancelRequested.current = false;
    // Only a run that got as far as writing into the target has anything to
    // clean up; main removes only what this setup created
    let writingStarted = false;

    try {
      if (!state.targetPath) throw new Error("No target path specified");
      if (!state.source) throw new Error("No source selected");

      await runPreChecks(
        api,
        state.targetPath,
        state.source,
        state.source === "sdcard" ? state.sdCardSourcePath : undefined,
      );
      throwIfCancelled();

      if (api.ensureDir) await api.ensureDir(state.targetPath);

      // Process source-specific operations
      writingStarted = true;
      await processSource();
      throwIfCancelled();

      // Create the database and import the kits (main names the voices),
      // and the card's or the factory archive's bank names
      log.debug("initialize - creating and populating database");
      const { rampleSaveNotice, stereoNotices, truncationWarnings } =
        await fileOpsHook.createAndPopulateDb(
          state.targetPath,
          bankNamesSourcePath(state),
          // A copy of the card's _save folder goes into the store (#786)
          state.source === "sdcard" ? state.sdCardSourcePath : undefined,
        );
      log.debug("initialize - database creation completed");
      throwIfCancelled();

      // The store is fully built: mark it finished before saving the
      // setting, so a quit after a failed save keeps it (#616)
      await markStoreFinished(api, state.targetPath);

      // Set the local store path only after everything is ready
      return await saveFinishedStore({
        rampleSaveNotice,
        stereoNotices: stereoNotices ?? [],
        truncationWarnings: truncationWarnings ?? [],
      });
    } catch (e: unknown) {
      return await handleSetupFailure(e, writingStarted);
    } finally {
      stateHook.setIsInitializing(false);
      stateHook.setProgress(null);
    }
  }, [
    state,
    api,
    fileOpsHook,
    stateHook,
    saveFinishedStore,
    handleSetupFailure,
    processSource,
    throwIfCancelled,
  ]);

  // Set up the store, or, when the last run built it but couldn't save the
  // setting, only try the save again (#528)
  const initialize = useCallback(async () => {
    const unsaved = unsavedStore.current;
    if (unsaved?.targetPath === state.targetPath) {
      log.debug("initialize - saving the finished store's setting again");
      return retrySavingStore(unsaved.summary);
    }
    return runSetup();
  }, [state.targetPath, retrySavingStore, runSetup]);

  // --- Source selection handler ---
  // The latest choice wins: a slow card's answer must not land on another
  const latestChoice = useRef(0);
  const { setWizardState } = stateHook;
  const { readCard } = fileOpsHook;
  const handleSourceSelect = useCallback(
    async (source: LocalStoreSource) => {
      const choice = ++latestChoice.current;
      if (source !== "sdcard") {
        setWizardState({
          cardKitCount: undefined,
          error: null,
          isCheckingCard: false,
          kitFolderValidationError: undefined,
          sdCardSourcePath: undefined,
          source,
        });
        return;
      }
      // ROMPER_SDCARD_PATH stands in for the picker, if it's set
      const card = config.sdCardPath ?? (await api.selectSdCard());
      // Cancelled: whatever was chosen before stays chosen
      if (!card || choice !== latestChoice.current) return;
      setWizardState({
        cardKitCount: undefined,
        error: null,
        isCheckingCard: true,
        kitFolderValidationError: undefined,
        sdCardSourcePath: card,
        source,
      });
      // Read now, so a wrong folder shows before anything else is asked
      const { kitCount, problem } = await readCard(card).catch(
        (error: unknown) => ({
          kitCount: 0,
          problem: error instanceof Error ? error.message : String(error),
        }),
      );
      if (choice !== latestChoice.current) return;
      setWizardState({
        cardKitCount: kitCount,
        isCheckingCard: false,
        kitFolderValidationError: problem ?? undefined,
      });
    },
    [api, readCard, setWizardState],
  );

  return useMemo(
    () => ({
      cancelSetup,
      canInitialize: stateHook.canInitialize,
      defaultPath,
      errorMessage: stateHook.errorMessage,
      handleSourceSelect,
      initialize,
      progress,
      setError: stateHook.setError,
      setIsInitializing: stateHook.setIsInitializing,
      setSdCardPath: stateHook.setSdCardPath,
      setSource: stateHook.setSource,
      setTargetPath: stateHook.setTargetPath,
      state,
    }),
    [
      cancelSetup,
      stateHook.canInitialize,
      defaultPath,
      stateHook.errorMessage,
      handleSourceSelect,
      initialize,
      progress,
      stateHook.setError,
      stateHook.setIsInitializing,
      stateHook.setSdCardPath,
      stateHook.setSource,
      stateHook.setTargetPath,
      state,
    ],
  );
}

/** Best-effort: a cleanup failure never masks the setup's own error */
async function cleanUpPartialStore(api: ElectronAPI, targetPath: string) {
  if (!api.cleanupPartialInit) return;
  try {
    const cleanup = await api.cleanupPartialInit(targetPath);
    if (cleanup.removed) {
      log.debug("Cleaned up the partial local store");
    } else {
      log.debug("Partial local store not cleaned up:", cleanup.error);
    }
  } catch {
    // Cleanup is best-effort; don't mask the original error
  }
}

/**
 * Best-effort: if main isn't told, the store is still marked finished once
 * the setting saves, so a failure here never fails a built store's setup
 */
async function markStoreFinished(api: ElectronAPI, targetPath: string) {
  try {
    const result = await api.finishSetup?.(targetPath);
    if (result && !result.success) {
      log.error("Couldn't mark the new local store finished:", result.error);
    }
  } catch (error) {
    log.error("Couldn't mark the new local store finished:", error);
  }
}

function useElectronAPI(): ElectronAPI {
  return getElectronAPI();
}

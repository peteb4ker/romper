import type { KitEdit, KitWithRelations } from "@romper/shared/db/schema";
import type { AnyUndoAction } from "@romper/shared/undoTypes";

import React, { useCallback, useEffect, useMemo, useRef } from "react";

import CriticalErrorDialog from "../components/dialogs/CriticalErrorDialog";
import InvalidLocalStoreDialog from "../components/dialogs/InvalidLocalStoreDialog";
import { EnvironmentBanner } from "../components/EnvironmentBanner";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ADD_UNDO_ACTION_EVENT } from "../components/hooks/kit-management/removeMissingSamples";
import { useHmrSelectedKit } from "../components/hooks/kit-management/useHmrSelectedKit";
import { useKitDataManager } from "../components/hooks/kit-management/useKitDataManager";
import { useKitFilters } from "../components/hooks/kit-management/useKitFilters";
import { useKitNavigation } from "../components/hooks/kit-management/useKitNavigation";
import {
  type BulkScanProgress,
  useKitScan,
} from "../components/hooks/kit-management/useKitScan";
import { useKitSearch } from "../components/hooks/kit-management/useKitSearch";
import { useKitViewMenuHandlers } from "../components/hooks/kit-management/useKitViewMenuHandlers";
import { useLocalStoreSetupFlow } from "../components/hooks/kit-management/useLocalStoreSetupFlow";
import { useSampleRefreshListener } from "../components/hooks/kit-management/useSampleRefreshListener";
import { useStoreCheck } from "../components/hooks/kit-management/useStoreCheck";
import { useDialogState } from "../components/hooks/shared/useDialogState";
import { useGlobalKeyboardShortcuts } from "../components/hooks/shared/useGlobalKeyboardShortcuts";
import { useMessageApi } from "../components/hooks/shared/useMessageApi";
import KitBrowserContainer from "../components/KitBrowserContainer";
import KitEditorContainer from "../components/KitEditorContainer";
import KitViewDialogs from "../components/KitViewDialogs";
import LocalStoreWizardModal from "../components/LocalStoreWizardModal";
import { useSettings } from "../utils/SettingsContext";

// Opens the About dialog (main.tsx listens). One function, not an inline
// one, so the memoized kit browser isn't redrawn on every message (#462)
const openAbout = () => {
  globalThis.dispatchEvent(new CustomEvent("menu-about"));
};

/**
 * Main view component for kit management
 * Orchestrates kit browsing, selection, and editing functionality
 */
const KitsView: React.FC = () => {
  const {
    isInitialized,
    localStorePath,
    localStoreStatus,
    refreshLocalStoreStatus,
    setLocalStorePath,
  } = useSettings();

  // The app-wide toast stack (main.tsx). Calling useMessageDisplay here
  // made a second, unrendered stack, so no message from this view showed
  // (RE-11).
  const { showMessage } = useMessageApi();

  // Dialog state management
  const dialogState = useDialogState();

  // Local store configuration gate (setup wizard / invalid store / critical
  // environment error scenarios) and the wizard lifecycle around it
  const setupFlow = useLocalStoreSetupFlow({
    closeWizard: dialogState.closeWizard,
    isInitialized,
    localStoreStatus,
    refreshLocalStoreStatus,
    setShowWizard: dialogState.setShowWizard,
  });

  // Kit data management
  const {
    addKit,
    allKitSamples,
    applyKitEdit,
    applyQuarantine,
    applyReadKit,
    getKitByName,
    kits,
    loadKitSamplesOnOpen,
    markGainSaved,
    refreshAllKitsAndSamples,
    refreshKit,
    removeKit,
    sampleCounts,
    toggleKitEditable,
    toggleKitFavorite,
    updateKit,
    updateKitAlias,
  } = useKitDataManager({
    isInitialized,
    isLocalStoreReady: setupFlow.isLocalStoreReady,
    localStorePath,
    onMessage: showMessage,
  });

  // Main checks the store's sample files in the background once the grid
  // has loaded; a kit with a file it can't read shows its quarantine icon
  // without being opened (#812), and a kit with missing files or files its
  // folder holds that it doesn't, a badge (#824)
  useStoreCheck({
    isGridLoaded: setupFlow.isLocalStoreReady && kits.length > 0,
    localStorePath,
    onMessage: showMessage,
    onQuarantineFound: applyQuarantine,
  });

  // Kit navigation
  const navigation = useKitNavigation({
    allKitSamples,
    kits,
    localStorePath,
    refreshAllKitsAndSamples,
  });

  // Kit search functionality
  const search = useKitSearch({
    allKitSamples,
    kits,
  });

  // Favourites and Modified filters (applied after search). Favourites
  // toggle through the data manager, the same path as the editor (RE-37)
  const kitFilters = useKitFilters({
    allKits: kits,
    kits: search.filteredKits,
    onMessage: showMessage,
    onToggleFavorite: toggleKitFavorite,
  });

  // Get current kit from shared data for keyboard shortcuts
  const currentKit = navigation.selectedKit
    ? getKitByName(navigation.selectedKit)
    : undefined;

  // Global keyboard shortcuts
  const keyboardShortcuts = useGlobalKeyboardShortcuts({
    currentKitName: navigation.selectedKit ?? undefined,
    isEditMode: currentKit?.editable ?? false,
    localStorePath,
    onBackNavigation: navigation.selectedKit
      ? () => {
          void navigation.handleBack();
        }
      : undefined,
    onMessage: showMessage,
  });

  // Scan All covers every kit in the store, not the kits the current search
  // or filters show, and runs from the kit editor too (RE-43). The browser
  // header shows its progress; with the editor open, the result is a toast.
  const selectedKitRef = useRef(navigation.selectedKit);
  useEffect(() => {
    selectedKitRef.current = navigation.selectedKit;
  }, [navigation.selectedKit]);
  const handleScanAllFinished = useCallback(
    (progress: BulkScanProgress) => {
      if (!selectedKitRef.current || !("message" in progress)) return;
      let type: "error" | "success" | "warning" = "error";
      if (progress.status === "complete") {
        type = progress.failedCount > 0 ? "warning" : "success";
      }
      showMessage(progress.message, type);
    },
    [showMessage],
  );
  const { bulkScanProgress, dismissBulkScanResult, handleScanAllKits } =
    useKitScan({
      kits,
      onFinished: handleScanAllFinished,
      onRefreshKits: refreshAllKitsAndSamples,
    });

  // Menu handlers
  useKitViewMenuHandlers({
    onRedo: keyboardShortcuts.redoIfAllowed,
    onScanAllKits: handleScanAllKits,
    onUndo: keyboardShortcuts.undoIfAllowed,
    openChangeDirectory: dialogState.openChangeDirectory,
    openPreferences: dialogState.openPreferences,
  });

  // During development, reopen the open kit after a live reload (#770)
  useHmrSelectedKit({
    kits,
    selectedKit: navigation.selectedKit,
    setSelectedKit: navigation.setSelectedKit,
  });

  // Reload the selected kit, its samples and data (its sequence), when undo
  // operations request it
  useSampleRefreshListener({
    refreshKit,
    selectedKit: navigation.selectedKit,
  });

  // Opening a kit loads its samples if they aren't loaded, or if the last
  // load failed, so reopening it tries again (#605)
  useEffect(() => {
    if (navigation.selectedKit) {
      void loadKitSamplesOnOpen(navigation.selectedKit);
    }
  }, [navigation.selectedKit, loadKitSamplesOnOpen]);

  // "Remove missing samples" from the Library check, which is mounted
  // beside this view, puts its undo entry on this view's stack (#822)
  const { addUndoAction } = keyboardShortcuts;
  useEffect(() => {
    const onAddUndoAction = (event: Event) => {
      addUndoAction((event as CustomEvent<AnyUndoAction>).detail);
    };
    document.addEventListener(ADD_UNDO_ACTION_EVENT, onAddUndoAction);
    return () =>
      document.removeEventListener(ADD_UNDO_ACTION_EVENT, onAddUndoAction);
  }, [addUndoAction]);

  // Lets the sequencer's Undo button undo its own edits
  const { nextUndo, undo } = keyboardShortcuts;
  const sequenceUndo = useMemo(
    () => ({
      canUndo: nextUndo?.type === "SEQUENCE_EDIT",
      undo: () => void undo(),
    }),
    [nextUndo, undo],
  );

  // Show a kit after its samples changed (the kit the edit was made in, or
  // else the open one): as the edit returned it, or else read again (#452)
  const handleRequestSamplesReload = useCallback(
    async (kitName?: string, edited?: KitWithRelations) => {
      const name = kitName ?? navigation.selectedKit;
      if (!name) return;
      if (edited) applyReadKit(name, edited);
      else await refreshKit(name);
    },
    [applyReadKit, navigation.selectedKit, refreshKit],
  );

  // An edit in the kit editor shows the kit it returned, or else reads the
  // kit again; either way only that kit (#452)
  const handleKitUpdated = useCallback(
    async (kitName: string, edited?: KitEdit) => {
      if (edited) applyKitEdit(kitName, edited);
      else await refreshKit(kitName);
    },
    [applyKitEdit, refreshKit],
  );

  // A BPM save doesn't reload the kit, so patch the loaded copy; otherwise
  // stepping back to the kit shows its old BPM (#565)
  const handleBpmSaved = useCallback(
    (kitName: string, bpm: number) => updateKit(kitName, { bpm }),
    [updateKit],
  );

  const handleSwingSaved = useCallback(
    (kitName: string, swing: number) => updateKit(kitName, { swing }),
    [updateKit],
  );

  // Reload the open kit after its voice names change
  const handleRefreshKitMetadata = useCallback(async () => {
    if (navigation.selectedKit) {
      await refreshKit(navigation.selectedKit);
    }
  }, [navigation.selectedKit, refreshKit]);

  return (
    <div className="flex flex-col h-full min-h-0" data-testid="kits-view">
      {/* Environment Variable Test Mode Banner */}
      {setupFlow.showEnvironmentBanner &&
        setupFlow.isEnvironmentOverride &&
        !setupFlow.hasCriticalEnvironmentError && (
          <EnvironmentBanner
            localStorePath={localStoreStatus?.localStorePath}
            onDismiss={setupFlow.dismissEnvironmentBanner}
          />
        )}

      {navigation.selectedKit && navigation.selectedKitSamples && currentKit ? (
        <ErrorBoundary
          area="Kit editor"
          backLabel="Back to kits"
          onBack={() => {
            void navigation.handleBack();
          }}
          resetKey={navigation.selectedKit}
        >
          <KitEditorContainer
            kit={currentKit}
            kitIndex={navigation.currentKitIndex}
            kitName={navigation.selectedKit}
            kits={navigation.sortedKits}
            onAddUndoAction={keyboardShortcuts.addUndoAction}
            onBack={navigation.handleBack}
            onBpmSaved={handleBpmSaved}
            onGainSaved={markGainSaved}
            onKitUpdated={handleKitUpdated}
            onMessage={showMessage}
            onNextKit={navigation.handleNextKit}
            onPrevKit={navigation.handlePrevKit}
            onRefreshKitMetadata={handleRefreshKitMetadata}
            onRequestSamplesReload={handleRequestSamplesReload}
            onSwingSaved={handleSwingSaved}
            onToggleEditableMode={toggleKitEditable}
            onToggleFavorite={toggleKitFavorite}
            onUpdateKitAlias={updateKitAlias}
            samples={navigation.selectedKitSamples}
            sequenceUndo={sequenceUndo}
          />
        </ErrorBoundary>
      ) : (
        <ErrorBoundary area="Kit list">
          <KitBrowserContainer
            bulkScanProgress={bulkScanProgress}
            // Favorites filter props
            favoritesCount={kitFilters.favoritesCount}
            handleToggleFavorite={kitFilters.handleToggleFavorite}
            handleToggleFavoritesFilter={kitFilters.handleToggleFavoritesFilter}
            handleToggleModifiedFilter={kitFilters.handleToggleModifiedFilter}
            isSearching={search.isSearching}
            // Other props
            kits={kitFilters.filteredKits}
            // The browser reads the store's banks; give it the store only
            // once it's valid, so a missing store isn't read and its bank
            // names load when it comes back (#553)
            localStorePath={setupFlow.isLocalStoreReady ? localStorePath : null}
            modifiedCount={kitFilters.modifiedCount}
            onAboutClick={openAbout}
            onDismissBulkScan={dismissBulkScanResult}
            onKitAdded={addKit}
            onKitDeleted={removeKit}
            onMessage={showMessage}
            onRefreshKits={refreshAllKitsAndSamples}
            onSearchChange={search.searchChange}
            onSearchClear={search.clearSearch}
            onSelectKit={navigation.handleSelectKit}
            onShowSettings={dialogState.openPreferences}
            sampleCounts={sampleCounts}
            // Search props
            searchQuery={search.searchQuery}
            showFavoritesOnly={kitFilters.showFavoritesOnly}
            showModifiedOnly={kitFilters.showModifiedOnly}
          />
        </ErrorBoundary>
      )}

      {/* Local Store Wizard Modal */}
      <LocalStoreWizardModal
        isOpen={dialogState.showWizard}
        onClose={dialogState.closeWizard}
        onCloseApp={
          setupFlow.needsLocalStoreSetup
            ? () => globalThis.electronAPI?.closeApp?.()
            : undefined
        }
        onInitializationChange={setupFlow.setIsWizardInitializing}
        onSuccess={setupFlow.handleWizardSuccess}
        setLocalStorePath={setLocalStorePath}
      />

      {/* Invalid Local Store Modal - Blocking Dialog for C1-C6 scenarios */}
      <InvalidLocalStoreDialog
        errorMessage={
          localStoreStatus?.error || "Invalid local store configuration"
        }
        isOpen={
          setupFlow.hasInvalidLocalStore &&
          !setupFlow.hasCriticalEnvironmentError &&
          !setupFlow.isWizardInitializing
        }
        localStorePath={localStoreStatus?.localStorePath || null}
        onMessage={showMessage}
        // Forgetting the saved store opens the setup wizard (RE-80); the
        // dialog says so if the setting can't be saved (#528)
        onRerunWizard={() => setLocalStorePath(null)}
      />

      {/* Critical Environment Error Dialog */}
      <CriticalErrorDialog
        isOpen={Boolean(setupFlow.hasCriticalEnvironmentError)}
        message={`The environment variable ROMPER_LOCAL_PATH is set to "${localStoreStatus?.localStorePath}" but this path is invalid: ${localStoreStatus?.error}. The application cannot continue with an invalid environment override.`}
        onConfirm={setupFlow.handleCriticalError}
        title="Critical Configuration Error"
      />

      {/* Other Dialogs */}
      <KitViewDialogs
        onCloseChangeDirectory={dialogState.closeChangeDirectory}
        onClosePreferences={dialogState.closePreferences}
        onMessage={showMessage}
        showChangeDirectoryDialog={dialogState.showChangeDirectoryDialog}
        showPreferencesDialog={dialogState.showPreferencesDialog}
      />
    </div>
  );
};

export default KitsView;

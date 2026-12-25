import {
  ArchiveIcon,
  FolderOpenIcon,
  HardDriveIcon,
} from "@phosphor-icons/react";
import React, { useCallback, useEffect, useState } from "react";

import type { SetupSummary } from "./hooks/wizard/useLocalStoreWizard";
import type { LocalStoreSource } from "./hooks/wizard/useLocalStoreWizardState";

import { useChooseExistingLocalStore } from "./hooks/shared/useChooseExistingLocalStore";
import { useLocalStoreWizard } from "./hooks/wizard/useLocalStoreWizard";
import { folderName } from "./hooks/wizard/wizardInitUtils";
import FilePickerButton from "./utils/FilePickerButton";
import Spinner from "./utils/Spinner";
import WizardErrorMessage from "./wizard/WizardErrorMessage";
import WizardPostInitGuidance from "./wizard/WizardPostInitGuidance";
import WizardProgressBar from "./wizard/WizardProgressBar";
import WizardSourceStep, { type SourceOption } from "./wizard/WizardSourceStep";
import WizardTargetStep from "./wizard/WizardTargetStep";

interface LocalStoreWizardUIProps {
  onClose: () => void;
  onInitializationChange?: (isInitializing: boolean) => void;
  onSuccess?: () => void;
  /** Saves the store path; resolves false if it couldn't */
  setLocalStorePath: (path: string) => Promise<boolean>;
  /** The heading's id, for the dialog it names */
  titleId: string;
}

/**
 * First-run setup, on one screen: what the library starts with and where it
 * goes, both open to change until Set Up is clicked and again if it fails.
 */
const LocalStoreWizardUI: React.FC<LocalStoreWizardUIProps> = React.memo(
  ({
    onClose,
    onInitializationChange,
    onSuccess,
    setLocalStorePath,
    titleId,
  }) => {
    // Shared with Preferences: a folder that isn't a library, or a save that
    // fails, keeps setup open and says why
    const {
      chooseExistingStore,
      clearError: clearExistingStoreError,
      error: existingStoreError,
      isChoosing: isChoosingExisting,
    } = useChooseExistingLocalStore(setLocalStorePath);
    const [summary, setSummary] = useState<null | SetupSummary>(null);
    const [isStopping, setIsStopping] = useState(false);
    const {
      cancelSetup,
      canInitialize,
      errorMessage,
      handleSourceSelect,
      initialize,
      progress,
      setTargetPath,
      state,
    } = useLocalStoreWizard(undefined, setLocalStorePath);
    const { isInitializing } = state;

    // Notify parent when initialization state changes
    useEffect(() => {
      onInitializationChange?.(isInitializing);
    }, [isInitializing, onInitializationChange]);

    const selectFolder = useCallback(
      async () => globalThis.electronAPI.selectLocalStorePath(),
      [],
    );

    const handleSelect = (source: LocalStoreSource) => {
      clearExistingStoreError();
      void handleSourceSelect(source);
    };

    const handleTargetChange = (path: string) => {
      clearExistingStoreError();
      setTargetPath(path);
    };

    const handleSetUp = async () => {
      clearExistingStoreError();
      const result = await initialize();
      setIsStopping(false);
      if (!result.success) return;
      // From this run's result: `state` here is the render before it ran
      const hasNotices =
        result.truncationWarnings.length > 0 ||
        result.stereoNotices.length > 0 ||
        Boolean(result.rampleSaveNotice);
      if (hasNotices) setSummary(result);
      else onSuccess?.();
    };

    // Stop goes back to the screen as it was, once the work has stopped and
    // been cleaned up
    const handleStop = () => {
      const confirmed = globalThis.confirm(
        "Stop setting up? Romper will remove what it has copied so far.",
      );
      if (!confirmed) return;
      setIsStopping(true);
      void cancelSetup();
    };

    const handleOpenExisting = async () => {
      if (await chooseExistingStore()) onSuccess?.();
    };

    if (summary) {
      return (
        <div data-testid="local-store-wizard">
          <h2
            className="text-[15px] font-semibold text-text-primary mb-4"
            id={titleId}
          >
            Your library is ready
          </h2>
          <WizardPostInitGuidance
            onDismiss={() => onSuccess?.()}
            rampleSaveNotice={summary.rampleSaveNotice}
            stereoNotices={summary.stereoNotices}
            truncationWarnings={summary.truncationWarnings}
          />
        </div>
      );
    }

    const options: SourceOption[] = [
      {
        detail: describeCard(state),
        icon: <HardDriveIcon size={22} />,
        label: "My Rample's card",
        value: "sdcard",
      },
      {
        detail: "313 MB from Squarp",
        icon: <ArchiveIcon size={22} />,
        label: "Factory kits",
        value: "squarp",
      },
      {
        detail: "Start empty and add your own",
        icon: <FolderOpenIcon size={22} />,
        label: "No kits yet",
        value: "blank",
      },
    ];

    return (
      <div data-testid="local-store-wizard">
        <h2
          className="text-[15px] font-semibold text-text-primary"
          id={titleId}
        >
          Set up your library
        </h2>
        <p className="text-[13px] leading-5 text-text-secondary mt-1.5 mb-4">
          Romper works on a copy of your kits in a folder on this computer. Your
          card only changes when you click Write.
        </p>

        <WizardSourceStep
          disabled={isInitializing}
          onSelect={handleSelect}
          options={options}
          selected={state.source}
        />
        <WizardTargetStep
          disabled={isInitializing}
          selectFolder={selectFolder}
          setTargetPath={handleTargetChange}
          targetPath={state.targetPath}
        />

        <WizardErrorMessage errorMessage={existingStoreError ?? errorMessage} />
        <WizardProgressBar progress={progress} />

        <div className="flex items-center gap-2 mt-5">
          <FilePickerButton
            className="btn-quiet h-8 px-3 -ml-3 mr-auto text-[13px]"
            data-testid="choose-existing-store-btn"
            disabled={isInitializing}
            isSelecting={isChoosingExisting}
            onClick={handleOpenExisting}
          >
            Open an Existing Library…
          </FilePickerButton>
          {isInitializing ? (
            <button
              className="btn-secondary h-8 px-3 text-[13px]"
              data-testid="wizard-cancel-btn"
              disabled={isStopping}
              onClick={handleStop}
              type="button"
            >
              {isStopping ? "Stopping…" : "Stop"}
            </button>
          ) : (
            <button
              className="btn-secondary h-8 px-3 text-[13px]"
              data-testid="wizard-quit-btn"
              onClick={onClose}
              type="button"
            >
              Quit Romper
            </button>
          )}
          <button
            className="btn-primary h-8 px-3 text-[13px]"
            data-testid="wizard-initialize-btn"
            disabled={!canInitialize || isInitializing}
            onClick={handleSetUp}
            type="button"
          >
            {isInitializing ? (
              <>
                <Spinner size={14} /> Setting Up…
              </>
            ) : (
              "Set Up"
            )}
          </button>
        </div>
      </div>
    );
  },
);

/** The card option's line: what to do, or what the chosen card holds */
function describeCard({
  cardKitCount,
  isCheckingCard,
  sdCardSourcePath,
  source,
}: ReturnType<typeof useLocalStoreWizard>["state"]): string {
  if (source !== "sdcard" || !sdCardSourcePath) {
    return "Copy the kits on your SD card";
  }
  if (isCheckingCard) return "Checking the card…";
  const name = folderName(sdCardSourcePath);
  if (!cardKitCount) return `No kits on ${name}`;
  const kits = cardKitCount === 1 ? "1 kit" : `${cardKitCount} kits`;
  return `${kits} on ${name}`;
}

export default LocalStoreWizardUI;

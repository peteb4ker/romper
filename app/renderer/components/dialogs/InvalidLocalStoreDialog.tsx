import { ArrowsClockwiseIcon, WarningIcon } from "@phosphor-icons/react";
import React, { useEffect, useRef, useState } from "react";

import { useSettings } from "../../utils/SettingsContext";
import { useChooseExistingLocalStore } from "../hooks/shared/useChooseExistingLocalStore";
import ModalDialog from "../shared/ModalDialog";
import FilePickerButton from "../utils/FilePickerButton";

interface InvalidLocalStoreDialogProps {
  errorMessage: string;
  isOpen: boolean;
  localStorePath: null | string;
  /** Opens setup. The library's saved place is kept until setup finishes. */
  onSetUpNew: () => void;
}

/**
 * Blocks the app when the saved library can't be opened, including one on a
 * drive that isn't connected or in a folder that was moved. The user can try
 * again, show Romper where the library is, set up a new one, or quit.
 */
const InvalidLocalStoreDialog: React.FC<InvalidLocalStoreDialogProps> = ({
  errorMessage,
  isOpen,
  localStorePath,
  onSetUpNew,
}) => {
  const { refreshLocalStoreStatus, setLocalStorePath } = useSettings();
  // Saving the library that was found refreshes the status, which closes
  // this dialog
  const {
    chooseExistingStore,
    clearError,
    error: locateError,
    isChoosing,
  } = useChooseExistingLocalStore(setLocalStorePath);
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState<null | string>(null);
  const isBusy = isRetrying || isChoosing;
  const problem = locateError ?? retryError;

  // Track component mount status to prevent state updates after unmount
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // The library may be on a drive that wasn't connected: check it
  // again, and reopen the app on it if it's there now
  const handleTryAgain = async () => {
    if (!localStorePath) return;
    clearError();
    setRetryError(null);
    setIsRetrying(true);
    try {
      const result =
        await globalThis.electronAPI.validateLocalStoreOpens(localStorePath);
      // Even when it still won't open: the reason may have changed
      await refreshLocalStoreStatus();
      if (!result?.isValid && isMountedRef.current) {
        setRetryError("Romper still can't open it.");
      }
    } catch (error) {
      console.error("Failed to check the library again:", error);
      if (isMountedRef.current) setRetryError("Romper still can't open it.");
    } finally {
      if (isMountedRef.current) {
        setIsRetrying(false);
      }
    }
  };

  const handleLocate = () => {
    setRetryError(null);
    void chooseExistingStore();
  };

  if (!isOpen) return null;

  return (
    // Blocks the app until a library opens: Escape doesn't dismiss it
    <ModalDialog
      aria-labelledby="invalid-local-store-title"
      className="mx-4 w-full max-w-xl dialog-frame p-5"
      data-testid="invalid-local-store-dialog"
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/75"
    >
      <div className="mb-3 flex items-center gap-2">
        <WarningIcon className="text-accent-warning" size={18} />
        <h2
          className="text-[15px] font-semibold text-text-primary"
          id="invalid-local-store-title"
        >
          Can't open your library
        </h2>
      </div>

      <p className="text-[13px] leading-5 text-text-secondary">
        {errorMessage}
      </p>
      {localStorePath && (
        <p className="my-3 rounded-md bg-surface-3 px-2.5 py-2 text-xs font-mono text-text-primary break-all">
          {localStorePath}
        </p>
      )}
      <p className="text-[13px] leading-5 text-text-secondary">
        If it's on a drive that isn't connected, connect it and try again. If
        you moved or renamed the folder, find it in its new place.
      </p>

      {problem && (
        <p
          className="mt-3 text-[13px] leading-5 text-accent-danger"
          data-testid="invalid-local-store-problem"
          role="alert"
        >
          {problem}
        </p>
      )}

      <div className="mt-5 flex items-center gap-2 whitespace-nowrap">
        <button
          className="btn-quiet h-8 px-3 -ml-3 text-[13px]"
          data-testid="set-up-new-library-btn"
          disabled={isBusy}
          onClick={onSetUpNew}
          type="button"
        >
          Set Up a New Library…
        </button>
        <button
          className="btn-quiet h-8 px-3 mr-auto text-[13px]"
          disabled={isBusy}
          onClick={() => void globalThis.electronAPI.closeApp()}
          type="button"
        >
          Quit Romper
        </button>
        <FilePickerButton
          className="btn-secondary h-8 px-3 text-[13px]"
          data-testid="find-library-btn"
          disabled={isBusy}
          isSelecting={isChoosing}
          onClick={handleLocate}
        >
          Find Library…
        </FilePickerButton>
        {localStorePath && (
          <button
            className="btn-primary h-8 px-3 text-[13px]"
            data-testid="retry-local-store-btn"
            disabled={isBusy}
            onClick={() => void handleTryAgain()}
            type="button"
          >
            <ArrowsClockwiseIcon
              className={isRetrying ? "animate-spin" : undefined}
              size={16}
            />
            {isRetrying ? "Checking…" : "Try Again"}
          </button>
        )}
      </div>
    </ModalDialog>
  );
};

export default InvalidLocalStoreDialog;

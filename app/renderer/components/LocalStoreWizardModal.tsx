import React from "react";

import LocalStoreWizardUI from "./LocalStoreWizardUI";
import ModalDialog from "./shared/ModalDialog";

/** The setup screen's heading, which names the dialog */
const TITLE_ID = "local-store-setup-title";

interface LocalStoreWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCloseApp?: () => void;
  onInitializationChange?: (isInitializing: boolean) => void;
  onSuccess: () => void;
  /** Saves the store path; resolves false if it couldn't */
  setLocalStorePath: (path: string) => Promise<boolean>;
}

/**
 * Modal wrapper for LocalStoreWizardUI
 * Handles the modal presentation logic separately from the wizard content
 */
const LocalStoreWizardModal: React.FC<LocalStoreWizardModalProps> = ({
  isOpen,
  onClose,
  onCloseApp,
  onInitializationChange,
  onSuccess,
  setLocalStorePath,
}) => {
  if (!isOpen) return null;

  // Use onCloseApp if provided, otherwise use onClose
  const handleClose = onCloseApp || onClose;

  return (
    // Setup must finish (or the app close) first: Escape doesn't dismiss it
    <ModalDialog
      aria-labelledby={TITLE_ID}
      className="dialog-frame p-6 max-w-2xl w-full mx-4"
      data-testid="local-store-wizard-modal"
    >
      <LocalStoreWizardUI
        onClose={handleClose}
        onInitializationChange={onInitializationChange}
        onSuccess={onSuccess}
        setLocalStorePath={setLocalStorePath}
        titleId={TITLE_ID}
      />
    </ModalDialog>
  );
};

export default React.memo(LocalStoreWizardModal);

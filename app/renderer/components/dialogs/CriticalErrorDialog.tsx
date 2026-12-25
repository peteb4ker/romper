import { WarningIcon } from "@phosphor-icons/react";
import React from "react";

import ModalDialog from "../shared/ModalDialog";

interface CriticalErrorDialogProps {
  isOpen: boolean;
  message: string;
  onConfirm: () => void;
  title: string;
}

/**
 * The dialog's only button. It takes focus as it mounts, from inside the
 * dialog: a child's effect runs before ModalDialog's, so ModalDialog finds
 * focus already inside and leaves it there.
 */
const ExitButton: React.FC<Readonly<{ onConfirm: () => void }>> = ({
  onConfirm,
}) => {
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    buttonRef.current?.focus();
  }, []);

  return (
    <button
      className="btn-danger h-8 px-3 text-[13px] focus:outline-none focus:ring-2 focus:ring-accent-danger focus:ring-offset-2"
      onClick={onConfirm}
      ref={buttonRef}
    >
      OK - Exit Application
    </button>
  );
};

/**
 * Critical error dialog for non-recoverable errors
 * User must acknowledge and then app will close
 */
const CriticalErrorDialog: React.FC<CriticalErrorDialogProps> = ({
  isOpen,
  message,
  onConfirm,
  title,
}) => {
  if (!isOpen) return null;

  return (
    // Must be answered: Escape doesn't dismiss it
    <ModalDialog
      aria-describedby="critical-error-message"
      aria-labelledby="critical-error-title"
      className="mx-4 w-full max-w-md dialog-frame p-5"
      data-testid="critical-error-dialog"
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center bg-black/90"
    >
      <div className="mb-4 flex items-center gap-2">
        <WarningIcon className="text-accent-danger" size={18} />
        <h2
          className="text-[15px] font-semibold text-text-primary"
          id="critical-error-title"
        >
          {title}
        </h2>
      </div>

      <div className="mb-6">
        <p
          className="text-[13px] text-text-secondary leading-relaxed"
          id="critical-error-message"
        >
          {message}
        </p>
      </div>

      <div className="flex justify-end">
        <ExitButton onConfirm={onConfirm} />
      </div>
    </ModalDialog>
  );
};

export default CriticalErrorDialog;

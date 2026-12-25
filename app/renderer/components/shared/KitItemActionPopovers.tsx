import { TrashIcon, WarningIcon } from "@phosphor-icons/react";
import React from "react";

/**
 * Confirmation popover bodies for the kit item delete and duplicate actions.
 * Rendered inside an ActionPopover anchored to the triggering button.
 */

export interface DeletePopoverContentProps {
  isDeleting: boolean;
  kitName: string;
  onCancel: () => void;
  onConfirm: () => void;
  sampleCount: number;
}

export interface DuplicatePopoverContentProps {
  duplicateDest: string;
  duplicateError: null | string;
  kitName: string;
  onCancel: () => void;
  onConfirm: () => void;
  onDestChange: (value: string) => void;
}

export const DeletePopoverContent: React.FC<DeletePopoverContentProps> = ({
  isDeleting,
  kitName,
  onCancel,
  onConfirm,
  sampleCount,
}) => (
  <div className="flex flex-col gap-2">
    <div className="flex items-center gap-1.5">
      {sampleCount > 0 ? (
        <WarningIcon
          className="text-accent-warning flex-shrink-0"
          size={14}
          weight="bold"
        />
      ) : null}
      <span className="text-sm font-semibold text-text-primary">
        Delete kit {kitName}?
      </span>
    </div>
    {sampleCount > 0 && (
      <p className="text-xs text-text-secondary">
        {sampleCount} sample {sampleCount === 1 ? "reference" : "references"}{" "}
        will be removed. Files on disk are not affected.
      </p>
    )}
    {sampleCount === 0 && (
      <p className="text-xs text-text-tertiary">No samples. Safe to remove.</p>
    )}
    <div className="flex gap-2">
      <button
        className={`h-7 px-2.5 text-xs ${sampleCount > 0 ? "btn-danger" : "btn-primary"}`}
        data-testid="confirm-delete-button"
        disabled={isDeleting}
        onClick={(e) => {
          e.stopPropagation();
          onConfirm();
        }}
      >
        <TrashIcon size={13} />
        {isDeleting ? "Deleting..." : "Delete"}
      </button>
      <button
        className="btn-quiet h-7 px-2.5 text-xs"
        disabled={isDeleting}
        onClick={(e) => {
          e.stopPropagation();
          onCancel();
        }}
      >
        Cancel
      </button>
    </div>
  </div>
);

export const DuplicatePopoverContent: React.FC<
  DuplicatePopoverContentProps
> = ({
  duplicateDest,
  duplicateError,
  kitName,
  onCancel,
  onConfirm,
  onDestChange,
}) => {
  // The destination field takes focus as the popover opens
  const destInputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    destInputRef.current?.focus();
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <label className="text-xs font-semibold text-text-primary">
        Duplicate {kitName} to:
        <input
          className="ml-2 h-7 px-2 rounded-md border border-border-default text-[13px] bg-surface-2 text-text-primary w-16"
          data-testid="duplicate-dest-input"
          maxLength={3}
          onChange={(e) => onDestChange(e.target.value.toUpperCase())}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onConfirm();
            }
          }}
          ref={destInputRef}
          value={duplicateDest}
        />
      </label>
      {duplicateError && (
        <div className="text-xs text-accent-danger">{duplicateError}</div>
      )}
      <div className="flex gap-2">
        <button
          className="btn-primary h-7 px-2.5 text-xs"
          data-testid="confirm-duplicate-button"
          onClick={(e) => {
            e.stopPropagation();
            onConfirm();
          }}
        >
          Duplicate
        </button>
        <button
          className="btn-quiet h-7 px-2.5 text-xs"
          onClick={(e) => {
            e.stopPropagation();
            onCancel();
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  );
};

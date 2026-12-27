import {
  ArrowsClockwiseIcon,
  CheckCircleIcon,
  CheckIcon,
  DownloadSimpleIcon,
  FolderIcon,
  HardDriveIcon,
  SpinnerIcon,
  TrashIcon,
  WarningIcon,
  XIcon,
} from "@phosphor-icons/react";
import { CARD_CHANGED_MESSAGE } from "@romper/shared/cardMessages";
import { describeConversionCount } from "@romper/shared/rampleFormat";
import {
  describeQuarantinedKit,
  describeQuarantineProblem,
  describeWriteAutoLink,
  describeWriteMixdown,
  STEREO_LABELS,
} from "@romper/shared/stereoLinkRules";
import React, { useCallback, useEffect, useRef, useState } from "react";

import type {
  SyncChangeSummary,
  SyncProgressState,
  SyncUpdateDialogProps,
} from "./SyncUpdateDialog.types.js";

import { useTimeouts } from "../hooks/shared/useTimeouts";
import ModalDialog from "../shared/ModalDialog";

export type { SyncChangeSummary };

interface DismissButtonProps {
  canCancelWrite: boolean;
  isCancelling: boolean;
  isWriting: boolean;
  onCancelWrite: () => void;
  onClose: () => void;
  status?: SyncProgressState["status"];
}

const DISMISS_BUTTON_CLASS = "btn-secondary h-8 px-3 text-[13px]";

/**
 * While a write runs, Cancel stops it after the file in progress.
 * Otherwise the button closes the panel.
 */
const DismissButton: React.FC<DismissButtonProps> = ({
  canCancelWrite,
  isCancelling,
  isWriting,
  onCancelWrite,
  onClose,
  status,
}) => {
  if (isWriting) {
    return (
      <button
        className={DISMISS_BUTTON_CLASS}
        data-testid="cancel-write"
        disabled={isCancelling || !canCancelWrite}
        onClick={onCancelWrite}
      >
        {isCancelling ? "Cancelling..." : "Cancel"}
      </button>
    );
  }
  const finished =
    status === "error" || status === "completed" || status === "cancelled";
  return (
    <button
      className={DISMISS_BUTTON_CLASS}
      data-testid="cancel-sync"
      onClick={onClose}
    >
      {finished ? "Close" : "Cancel"}
    </button>
  );
};

interface ConfirmCheckboxProps {
  checked: boolean;
  children: React.ReactNode;
  disabled: boolean;
  id: string;
  onChange: (checked: boolean) => void;
  testId: string;
}

/** Something the user ticks before a write, mostly to agree to a problem */
const ConfirmCheckbox: React.FC<ConfirmCheckboxProps> = ({
  checked,
  children,
  disabled,
  id,
  onChange,
  testId,
}) => (
  <label className="flex items-center gap-2 pt-1" htmlFor={id}>
    <input
      checked={checked}
      className="sr-only peer"
      data-testid={testId}
      disabled={disabled}
      id={id}
      onChange={(e) => onChange(e.target.checked)}
      type="checkbox"
    />
    <div className="w-3.5 h-3.5 rounded-sm border border-border-strong bg-surface-2 shrink-0 flex items-center justify-center peer-checked:bg-accent-primary peer-checked:border-accent-primary transition-colors">
      {checked && (
        <CheckIcon className="text-text-inverse" size={10} weight="bold" />
      )}
    </div>
    <span className="text-text-secondary">{children}</span>
  </label>
);

interface TargetCheckProps {
  /** A new summary is being made, so the last one's answer is out of date */
  checking: boolean;
  confirmed: boolean;
  disabled: boolean;
  needsConfirmation: boolean;
  onConfirm: (confirmed: boolean) => void;
  problem?: string;
}

/** Says why the folder can't be the card, or asks before using it (#897) */
const TargetCheck: React.FC<TargetCheckProps> = ({
  checking,
  confirmed,
  disabled,
  needsConfirmation,
  onConfirm,
  problem,
}) => {
  if (checking) return null;
  if (problem) {
    return (
      <p
        className="p-3 rounded-md border border-accent-danger/30 bg-accent-danger/10 text-xs text-accent-danger break-words"
        data-testid="target-problem"
        role="alert"
      >
        {problem}
      </p>
    );
  }
  if (!needsConfirmation) return null;
  return (
    <div
      className="p-3 rounded-md border border-accent-warning/30 bg-accent-warning/10 text-xs text-text-secondary space-y-1"
      data-testid="target-confirmation"
    >
      <p>
        This folder doesn&apos;t look like a Rample card: it has other things in
        it, and no Rample kits. Writing adds a folder for each of your kits, and
        removes anything listed above.
      </p>
      <ConfirmCheckbox
        checked={confirmed}
        disabled={disabled}
        id="confirmTarget"
        onChange={onConfirm}
        testId="confirm-target-checkbox"
      >
        Write to this folder anyway
      </ConfirmCheckbox>
    </div>
  );
};

/** True when the write would refuse the folder, or nobody confirmed it (#897) */
function targetBlocksWrite(
  summary: null | SyncChangeSummary,
  confirmed: boolean,
): boolean {
  return (
    Boolean(summary?.targetProblem) ||
    (summary?.targetNeedsConfirmation === true && !confirmed)
  );
}

/**
 * True when main found another card than the one in the summary (#884), so
 * nothing was written. Makes a new summary, so the user sees what's on this
 * card before writing again.
 */
function useCardChanged(
  syncProgress: null | SyncProgressState | undefined,
  cardPath: null | string,
  showGenerating: () => void,
  requestSummary: (cardPath: string) => void,
): boolean {
  const cardChanged =
    syncProgress?.status === "error" &&
    syncProgress.error === CARD_CHANGED_MESSAGE;
  useOnChange(cardChanged, (changed) => {
    if (changed) showGenerating();
  });
  const changedCardPath = cardChanged ? cardPath : null;
  useEffect(() => {
    if (changedCardPath) requestSummary(changedCardPath);
  }, [changedCardPath, requestSummary]);
  return cardChanged;
}

/**
 * Calls `onChange` while rendering, in the render where `value` changes, so
 * state that follows it is updated before anything shows.
 */
function useOnChange<T>(value: T, onChange: (value: T) => void) {
  const [previous, setPrevious] = useState(value);
  if (previous !== value) {
    setPrevious(value);
    onChange(value);
  }
}

/**
 * Calls `onOpen` while rendering, in the render where the dialog opens or
 * where any of `inputs` changes while it's open.
 */
function useOnOpen(
  isOpen: boolean,
  inputs: Record<string, unknown>,
  onOpen: () => void,
) {
  const [openedFor, setOpenedFor] = useState<null | Record<string, unknown>>(
    null,
  );
  if (!isOpen) {
    if (openedFor !== null) setOpenedFor(null);
    return;
  }
  const changed =
    openedFor === null ||
    Object.keys(inputs).some((key) => openedFor[key] !== inputs[key]);
  if (changed) {
    setOpenedFor(inputs);
    onOpen();
  }
}

const SyncUpdateDialog: React.FC<SyncUpdateDialogProps> = ({
  isLoading = false,
  isOpen,
  kitName: _kitName,
  localChangeSummary,
  onCancelSync,
  onClose,
  onConfirm,
  onGenerateChangeSummary,
  onSdCardPathChange,
  sdCardPath,
  syncProgress,
}) => /* NOSONAR - S3776 accepted: the dialog renders a branch for each sync state */ {
  const [skipInvalidFiles, setSkipInvalidFiles] = useState(false);
  const [confirmedTarget, setConfirmedTarget] = useState(false);
  const [checkEveryFile, setCheckEveryFile] = useState(false);
  const [localSdCardPath, setLocalSdCardPath] = useState<null | string>(
    sdCardPath || null,
  );
  const [changeSummary, setChangeSummary] = useState<null | SyncChangeSummary>(
    localChangeSummary,
  );
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<null | string>(null);
  const [isClosing, setIsClosing] = useState(false);
  const timeouts = useTimeouts();
  // Cancel was pressed during a write; main stops after the current file
  const [isCancelling, setIsCancelling] = useState(false);

  // A write that stops is no longer being cancelled
  useOnChange(isLoading, (loading) => {
    if (!loading) setIsCancelling(false);
  });

  // The summary reads the card (to list what sync will remove), so it is
  // regenerated whenever the card changes. Only the latest request counts:
  // an earlier one (say, before the saved card path loaded) can finish last.
  // requestSummary sends the request; whoever calls it shows the summary as
  // generating first (showGenerating, or the dialog opening).
  const latestSummaryRequest = useRef(0);
  const requestSummary = useCallback(
    (cardPath: string) => {
      if (!onGenerateChangeSummary) return;

      const request = ++latestSummaryRequest.current;
      const isCurrent = () => request === latestSummaryRequest.current;
      onGenerateChangeSummary(cardPath)
        .then((summary) => {
          if (!isCurrent()) return;
          if (summary) {
            setChangeSummary(summary);
          } else {
            // A null summary means generation failed — distinguish it from a
            // genuine "nothing to sync" so the user doesn't confirm a write
            // against a summary that never loaded.
            setSummaryError(
              "Could not scan kits for changes. Please check the SD card and try again.",
            );
          }
        })
        .catch((error) => {
          if (!isCurrent()) return;
          console.error("Failed to generate change summary:", error);
          setSummaryError(
            error instanceof Error
              ? `Could not scan kits for changes: ${error.message}`
              : "Could not scan kits for changes.",
          );
        })
        .finally(() => {
          if (isCurrent()) setIsGeneratingSummary(false);
        });
    },
    [onGenerateChangeSummary],
  );
  // A new summary is agreed to afresh: it can list other things
  const showGenerating = () => {
    setIsGeneratingSummary(Boolean(onGenerateChangeSummary));
    setSummaryError(null);
    setSkipInvalidFiles(false);
    setConfirmedTarget(false);
  };

  const cardChanged = useCardChanged(
    syncProgress,
    localSdCardPath,
    showGenerating,
    requestSummary,
  );

  // Opening the dialog, or a new card or summary while it's open, starts it
  // afresh: the given summary, or a new one generated for the card
  useOnOpen(
    isOpen,
    { localChangeSummary, onGenerateChangeSummary, sdCardPath },
    () => {
      setIsClosing(false);
      setSummaryError(null);
      setSkipInvalidFiles(false);
      setConfirmedTarget(false);
      setCheckEveryFile(false);
      setLocalSdCardPath(sdCardPath || null);
      if (localChangeSummary) {
        setChangeSummary(localChangeSummary);
      } else if (onGenerateChangeSummary) {
        setIsGeneratingSummary(true);
      }
    },
  );

  useEffect(() => {
    if (!isOpen || localChangeSummary) return;
    requestSummary(sdCardPath || "");
  }, [isOpen, sdCardPath, localChangeSummary, requestSummary]);

  const handleSdCardSelect = async () => {
    if (!globalThis.electronAPI?.selectSdCard) return;

    const selectedPath = await globalThis.electronAPI.selectSdCard();
    if (!selectedPath) return;

    setLocalSdCardPath(selectedPath);
    onSdCardPathChange?.(selectedPath);
    showGenerating();
    requestSummary(selectedPath);
  };

  const removals = changeSummary?.removals || [];
  const handleConfirm = () => {
    onConfirm({
      checkEveryFile,
      confirmedTarget,
      reviewedRemovals: removals,
      sdCardPath: localSdCardPath,
      skipInvalidFiles,
    });
  };

  const handleCancelWrite = () => {
    setIsCancelling(true);
    onCancelSync?.();
  };

  const handleClose = () => {
    setIsClosing(true);
    timeouts.set(() => {
      onClose();
      setIsClosing(false);
    }, 200);
  };

  if (!isOpen) return null;

  const kitCount = changeSummary?.kitCount || 0;
  const fileCount = changeSummary?.fileCount || 0;
  const banks = changeSummary?.banks || [];
  const conversionsNeeded = banks.some((b) => b.hasConversions);
  // How many files are re-encoded, and why: format or gain (#576)
  const conversionLine = describeConversionCount(
    changeSummary?.conversions?.format ?? 0,
    changeSummary?.conversions?.gain ?? 0,
    changeSummary?.conversions?.edit ?? 0,
  );
  const invalidFiles = changeSummary?.validationErrors || [];
  const warnings = changeSummary?.warnings || [];
  // What the write does about stereo (#537)
  const quarantined = changeSummary?.stereo?.quarantined ?? [];
  const stereoLines = [
    ...(changeSummary?.stereo?.autoLinks ?? []).map((link) =>
      describeWriteAutoLink(link.kitName, link.voiceNumber),
    ),
    ...(changeSummary?.stereo?.mixdowns ?? []).map((mixdown) =>
      describeWriteMixdown(mixdown.kitName, mixdown.voiceNumber),
    ),
  ];
  // Samples that can't be written are skipped only once the user says so.
  const needsSkipConfirmation = invalidFiles.length > 0 && !skipInvalidFiles;
  // The folder itself: one the write refuses, or one to ask about (#897)
  const targetProblem = changeSummary?.targetProblem;
  const needsTargetConfirmation =
    changeSummary?.targetNeedsConfirmation === true;
  // A write with nothing to copy still removes what the library no longer
  // has, such as every kit after they've all been deleted
  const nothingToDo = fileCount === 0 && removals.length === 0;
  const startBlocked = [
    isLoading,
    isGeneratingSummary,
    !changeSummary,
    nothingToDo,
    needsSkipConfirmation,
    targetBlocksWrite(changeSummary, confirmedTarget),
    !localSdCardPath,
    syncProgress?.status === "error" && !cardChanged,
  ].some(Boolean);

  return (
    // A side panel without a backdrop, but modal all the same: the write
    // works from the library as it was when it opened
    <ModalDialog
      aria-labelledby="sync-dialog-title"
      className={`fixed right-0 top-0 h-full w-[380px] z-50 flex flex-col bg-surface-2 border-l border-border-subtle shadow-[-16px_0_48px_rgba(0,0,0,0.18)] ${
        isClosing ? "animate-sync-panel-exit" : "animate-sync-panel-enter"
      }`}
      data-testid="sync-dialog"
      onClose={isLoading ? undefined : handleClose}
      overlayClassName={null}
    >
      {/* Header */}
      <div className="flex items-center justify-between pl-4 pr-2.5 h-12 border-b border-border-subtle relative z-10">
        <h2
          className="text-[15px] font-semibold text-text-primary"
          id="sync-dialog-title"
        >
          Write to SD Card
        </h2>
        <button
          aria-label="Close write dialog"
          className="btn-quiet w-7 h-7"
          disabled={isLoading}
          onClick={handleClose}
        >
          <XIcon size={16} />
        </button>
      </div>

      {/* Write Progress — pinned at top */}
      {syncProgress && syncProgress.status !== "error" && (
        <div className="px-4 py-2 border-b border-border-subtle">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-text-secondary font-medium">
                {syncProgress.status === "preparing" && (
                  <span className="flex items-center gap-1">
                    <SpinnerIcon className="animate-spin" size={12} />
                    Preparing...
                  </span>
                )}
                {(syncProgress.status === "copying" ||
                  syncProgress.status === "converting") && (
                  <span className="flex items-center gap-1">
                    <SpinnerIcon className="animate-spin" size={12} />
                    Writing{" "}
                    {syncProgress.currentKitName && (
                      <span
                        className="font-mono"
                        data-testid="current-kit-name"
                      >
                        {syncProgress.currentKitName}
                      </span>
                    )}
                  </span>
                )}
                {syncProgress.status === "removing" && (
                  <span
                    className="flex items-center gap-1"
                    data-testid="write-removing"
                  >
                    <SpinnerIcon className="animate-spin" size={12} />
                    Removing old kits… {syncProgress.removal?.completed ?? 0}/
                    {syncProgress.removal?.total ?? 0}
                  </span>
                )}
                {syncProgress.status === "finalizing" && "Finalizing..."}
                {syncProgress.status === "cancelled" && (
                  <span
                    className="text-text-secondary"
                    data-testid="write-cancelled"
                  >
                    Write cancelled
                  </span>
                )}
                {syncProgress.status === "completed" && (
                  <span className="text-accent-success flex items-center gap-1">
                    <CheckCircleIcon size={12} weight="fill" />
                    Write Complete
                    {invalidFiles.length > 0 && (
                      <span
                        className="text-accent-warning font-normal"
                        data-testid="skipped-count"
                      >
                        &middot; {invalidFiles.length} skipped
                      </span>
                    )}
                  </span>
                )}
              </span>
              <span className="text-text-tertiary tabular-nums">
                {syncProgress.filesCompleted}/{syncProgress.totalFiles}
              </span>
            </div>
            <div className="w-full bg-surface-3 rounded-full h-1">
              <div
                className={`h-1 rounded-full ${
                  syncProgress.status === "completed"
                    ? "bg-accent-success"
                    : "bg-accent-primary"
                }`}
                style={{
                  width: `${syncProgress.totalFiles > 0 ? (syncProgress.filesCompleted / syncProgress.totalFiles) * 100 : 0}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {syncProgress?.status === "completed" && (
        <p
          className="px-4 py-2 border-b border-border-subtle text-xs text-text-secondary"
          data-testid="eject-reminder"
        >
          Eject the card before you take it out.
        </p>
      )}

      {/* The copy of the card's _save folder failed; the write went ahead (#802) */}
      {syncProgress?.notice &&
        (syncProgress.status === "completed" ||
          syncProgress.status === "cancelled") && (
          <div
            className="px-4 py-2 border-b border-border-subtle"
            data-testid="rample-save-notice"
          >
            <p className="p-3 rounded-md border border-accent-warning/30 bg-accent-warning/10 text-xs leading-5 text-text-secondary">
              {syncProgress.notice}
            </p>
          </div>
        )}

      {/* Inline Error — pinned at top */}
      {syncProgress?.status === "error" && (
        <div className="px-4 py-2 border-b border-border-subtle">
          <div className="p-2.5 bg-accent-danger/10 border border-accent-danger/20 rounded text-xs">
            <div className="font-medium text-accent-danger mb-1">
              Write Failed
              {syncProgress.errorDetails?.kitName && (
                <span className="font-normal text-accent-danger/70">
                  {" "}
                  &middot; {syncProgress.errorDetails.kitName}
                </span>
              )}
            </div>
            {syncProgress.errorDetails ? (
              <>
                <div className="text-accent-danger/80 mb-1">
                  {syncProgress.errorDetails.operation === "copy"
                    ? "Copying"
                    : "Converting"}{" "}
                  <code className="bg-accent-danger/15 px-1 rounded">
                    {syncProgress.errorDetails.fileName}
                  </code>
                </div>
                <div className="text-accent-danger/70">
                  {syncProgress.errorDetails.error}
                </div>
                {syncProgress.errorDetails.canRetry && (
                  <div className="mt-1.5 text-text-tertiary">
                    This might be temporary. Try writing again.
                  </div>
                )}
              </>
            ) : (
              <div className="text-accent-danger/80">
                {syncProgress.error || "An unexpected error occurred."}
                {syncProgress.currentFile && (
                  <span>
                    {" "}
                    Failed on:{" "}
                    <code className="bg-accent-danger/15 px-1 rounded">
                      {syncProgress.currentFile}
                    </code>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto">
        {/* Loading State */}
        {isGeneratingSummary && (
          <div className="px-4 py-6 flex items-center justify-center gap-2 text-text-tertiary text-sm">
            <SpinnerIcon className="animate-spin" size={16} />
            <span>Scanning kits...</span>
          </div>
        )}

        {/* Summary generation failure */}
        {!isGeneratingSummary && summaryError && (
          <div
            className="px-4 py-3 m-3 rounded-md border border-accent-danger/30 bg-accent-danger/10 text-accent-danger text-[13px]"
            data-testid="summary-error"
            role="alert"
          >
            {summaryError}
          </div>
        )}

        {/* Bank Summary — table with totals */}
        {banks.length > 0 && (
          <div className="px-4 py-2" data-testid="bank-summary">
            <div>
              <div className="flex items-center py-1.5 text-[11px] text-text-tertiary border-b border-border-subtle">
                <span className="w-10 shrink-0">Bank</span>
                <span className="flex-1 text-right">Kits</span>
                <span className="flex-1 text-right">Samples</span>
                {conversionsNeeded && <span className="w-14 text-right" />}
              </div>
              <div className="divide-y divide-border-subtle">
                {banks.map((bank) => (
                  <div
                    className="flex items-center py-1.5 text-[13px]"
                    data-testid={`bank-${bank.bank}`}
                    key={bank.bank}
                  >
                    <span className="font-medium text-text-primary w-10 shrink-0">
                      {bank.bank}
                    </span>
                    <span className="text-text-secondary tabular-nums flex-1 text-right">
                      {bank.kitCount}
                    </span>
                    <span className="text-text-tertiary tabular-nums flex-1 text-right">
                      {bank.fileCount}
                    </span>
                    {conversionsNeeded && (
                      <span className="w-14 text-right">
                        {bank.hasConversions && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-text-tertiary">
                            <span className="w-1 h-1 rounded-full bg-accent-warning" />{" "}
                            convert
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              {/* Totals */}
              <div className="flex items-center py-1.5 text-[13px] border-t border-border-default">
                <span className="w-10 shrink-0" />
                <span
                  className="font-semibold text-text-primary tabular-nums flex-1 text-right"
                  data-testid="total-kits"
                >
                  {kitCount}
                </span>
                <span
                  className="font-semibold text-text-primary tabular-nums flex-1 text-right"
                  data-testid="total-samples"
                >
                  {fileCount}
                </span>
                {conversionsNeeded && <span className="w-14" />}
              </div>
            </div>
            {conversionLine && (
              <p
                className="mt-1.5 text-xs leading-5 text-text-secondary"
                data-testid="conversion-count"
              >
                {conversionLine}
              </p>
            )}
          </div>
        )}

        {/* Quarantined kits: not written, their card copy kept (#537) */}
        {quarantined.length > 0 && (
          <div className="px-4 py-2" data-testid="quarantined-kits">
            <div className="p-3 rounded-md border border-accent-danger/30 bg-accent-danger/10 text-xs space-y-2">
              {quarantined.map(({ kitName, problems }) => (
                <div key={kitName}>
                  <div className="flex items-center gap-1.5 font-medium text-accent-danger">
                    <WarningIcon size={12} weight="bold" />
                    <span className="px-1 rounded bg-accent-danger text-text-inverse">
                      {STEREO_LABELS.quarantined}
                    </span>
                    {describeQuarantinedKit(kitName)}
                  </div>
                  <ul className="mt-1 pl-4 list-disc text-text-secondary space-y-0.5">
                    {problems.map((problem) => (
                      <li key={describeQuarantineProblem(problem)}>
                        {describeQuarantineProblem(problem)}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pairs linked automatically, and mixdowns (#537) */}
        {stereoLines.length > 0 && (
          <div className="px-4 py-2" data-testid="stereo-changes">
            <ul className="p-3 rounded-md bg-surface-3/60 text-xs leading-5 text-text-secondary space-y-1 max-h-24 overflow-y-auto">
              {stereoLines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Samples that can't be written */}
        {invalidFiles.length > 0 && (
          <div className="px-4 py-2" data-testid="invalid-files">
            <div className="p-3 rounded-md border border-accent-danger/30 bg-accent-danger/10 text-xs space-y-2">
              <div className="flex items-center gap-1.5 font-medium text-accent-danger">
                <WarningIcon size={12} weight="bold" />
                {invalidFiles.length === 1
                  ? "1 sample can't be written"
                  : `${invalidFiles.length} samples can't be written`}
              </div>
              <ul className="max-h-32 overflow-y-auto space-y-1">
                {invalidFiles.map((file) => (
                  <li
                    className="text-accent-danger/80"
                    key={`${file.kitName}/${file.filename}/${file.sourcePath}`}
                  >
                    {file.kitName && (
                      <span className="font-mono">
                        {file.kitName} &middot;{" "}
                      </span>
                    )}
                    <code className="bg-accent-danger/15 px-1 rounded">
                      {file.filename}
                    </code>
                    <div className="text-accent-danger/60 break-all">
                      {file.error}
                    </div>
                  </li>
                ))}
              </ul>
              <ConfirmCheckbox
                checked={skipInvalidFiles}
                disabled={isLoading}
                id="skipInvalidFiles"
                onChange={setSkipInvalidFiles}
                testId="skip-invalid-files-checkbox"
              >
                Write the other samples and skip{" "}
                {invalidFiles.length === 1 ? "this one" : "these"}
              </ConfirmCheckbox>
            </div>
          </div>
        )}

        {/* Informational warnings */}
        {warnings.length > 0 && (
          <div className="px-4 py-2" data-testid="sync-warnings">
            <ul className="p-3 rounded-md border border-accent-warning/30 bg-accent-warning/10 text-xs leading-5 text-text-secondary space-y-1 max-h-24 overflow-y-auto">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {/* What the card no longer needs */}
        {removals.length > 0 && (
          <div className="px-4 py-2" data-testid="card-removals">
            <div className="p-3 rounded-md bg-surface-3/60 text-[11px] space-y-1.5">
              <div className="flex items-center gap-1.5 text-text-secondary">
                <TrashIcon size={11} />
                {removals.length === 1
                  ? "1 item no longer in your library will be removed from the card"
                  : `${removals.length} items no longer in your library will be removed from the card`}
              </div>
              <ul className="max-h-24 overflow-y-auto space-y-0.5 font-mono text-text-tertiary">
                {removals.map((entry) => (
                  <li className="break-all" key={entry}>
                    {entry}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* SD Card Selection */}
        <div className="px-4 py-2 space-y-2">
          <div
            className={`flex items-center gap-2 py-1.5 pl-2.5 pr-1.5 rounded-md border transition-colors ${
              localSdCardPath
                ? "border-border-subtle"
                : "border-border-default border-dashed"
            }`}
          >
            <HardDriveIcon
              className={
                localSdCardPath ? "text-text-tertiary" : "text-accent-primary"
              }
              size={14}
            />
            <div className="flex-1 min-w-0">
              {localSdCardPath ? (
                <div
                  className="text-xs text-text-secondary font-mono truncate"
                  data-testid="sd-card-path"
                >
                  {localSdCardPath}
                </div>
              ) : (
                <div className="text-xs text-text-tertiary">
                  No SD card selected
                </div>
              )}
            </div>
            <button
              className="btn-quiet h-7 px-2 text-xs shrink-0"
              data-testid="select-sd-card"
              disabled={isLoading}
              onClick={handleSdCardSelect}
            >
              <FolderIcon size={11} />
              {localSdCardPath ? "Change" : "Select"}
            </button>
          </div>
          <TargetCheck
            checking={isGeneratingSummary}
            confirmed={confirmedTarget}
            disabled={isLoading}
            needsConfirmation={needsTargetConfirmation}
            onConfirm={setConfirmedTarget}
            problem={targetProblem}
          />
          {fileCount > 0 && (
            <div className="text-xs" data-testid="check-every-file">
              <ConfirmCheckbox
                checked={checkEveryFile}
                disabled={isLoading}
                id="checkEveryFile"
                onChange={setCheckEveryFile}
                testId="check-every-file-checkbox"
              >
                Check every file on the card
              </ConfirmCheckbox>
              <p className="mt-1 pl-[22px] text-text-tertiary">
                Slower. Finds and replaces damaged files. Otherwise, files that
                haven&apos;t changed since the last write are left alone.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between px-4 py-3 border-t border-border-subtle relative z-10">
        <DismissButton
          canCancelWrite={Boolean(onCancelSync)}
          isCancelling={isCancelling}
          isWriting={isLoading}
          onCancelWrite={handleCancelWrite}
          onClose={handleClose}
          status={syncProgress?.status}
        />

        <div className="flex gap-2">
          {syncProgress?.status === "error" &&
            syncProgress?.errorDetails?.canRetry && (
              <button
                className="btn-primary h-8 px-3 text-[13px]"
                data-testid="retry-sync"
                disabled={isLoading}
                onClick={handleConfirm}
              >
                <ArrowsClockwiseIcon size={12} weight="bold" />
                Retry
              </button>
            )}

          {(syncProgress?.status !== "error" ||
            !syncProgress?.errorDetails?.canRetry) && (
            <button
              className="btn-primary h-8 px-3 text-[13px]"
              data-testid="confirm-sync"
              disabled={startBlocked}
              onClick={handleConfirm}
            >
              {isLoading ? (
                <>
                  <SpinnerIcon className="animate-spin" size={12} />
                  Writing...
                </>
              ) : (
                <>
                  <DownloadSimpleIcon size={12} weight="bold" />
                  {syncProgress?.status === "error"
                    ? "Start New Write"
                    : "Start Write"}
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </ModalDialog>
  );
};

export default SyncUpdateDialog;

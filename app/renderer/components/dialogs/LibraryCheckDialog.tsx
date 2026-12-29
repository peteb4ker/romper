import type { StoreCheckKitFinding } from "@romper/shared/electronApi";

import {
  ArrowsClockwiseIcon,
  FileXIcon,
  MagnifyingGlassIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  describeDriveNotConnected,
  describeDriveNotResponding,
  describeFolderMissing,
  describeMissingFiles,
  describeScanKit,
  describeUntrackedFiles,
  FIND_ALL_MISSING_FILES_LABEL,
  LIBRARY_CHECK_EMPTY,
  LIBRARY_CHECK_HEADINGS,
  LIBRARY_CHECK_TITLE,
  SCAN_KIT_LABEL,
} from "@romper/shared/storeCheckWording";
import React, { useContext, useLayoutEffect, useRef, useState } from "react";

import FindMissingFiles from "../FindMissingFiles";
import { removeMissingSamplesFromKit } from "../hooks/kit-management/removeMissingSamples";
import {
  storeCheckStore,
  useLibraryCheckDialogOpen,
  useStoreCheckSummary,
} from "../hooks/kit-management/storeCheckStore";
import { useFindAllMissingFiles } from "../hooks/kit-management/useFindAllMissingFiles";
import { MessageDisplayContext } from "../MessageDisplayContext";
import RemoveMissingSamplesButton from "../RemoveMissingSamplesButton";
import ModalDialog from "../shared/ModalDialog";

/** The fix running now, and its kit: one at a time */
interface RunningFix {
  fix: "find" | "findAll" | "remove" | "scan";
  /** Empty for a search across kits */
  kitName: string;
}

/**
 * The "Library check" dialog (#824, stage 3 of docs/developer/store-check.md):
 * the kits the background check found files missing from, or in their
 * folder and not in the kit, and a line for each drive that wasn't
 * connected or didn't respond. It opens from the status bar item and shows
 * the check as it stands, so a kit drops off the list when its problem is
 * gone. It replaces the dialog that ran the whole-store validator.
 *
 * Each kit has a "Scan kit" button (#821, stage 4): it rescans the kit, and
 * main checks the kit again once the scan is over, so the kit's entry, its
 * badge and the status bar count follow at once. A kit with missing
 * samples also has "Remove missing samples" (#822, stage 5): main checks
 * the files again, removes the rows still missing (never one on a drive
 * that isn't connected, D6), and checks the kit again. Undo (Edit > Undo)
 * puts them back. "Find missing files…" (#823, stage 6) searches the
 * store's kit folders and a folder the user picks for those files, and
 * puts back the one the user chooses (`FindMissingFiles`). When more than
 * one kit has missing samples, "Find all missing files…" above them
 * searches for all of them at once (`useFindAllMissingFiles`).
 */
const LibraryCheckDialog: React.FC = () => {
  const isOpen = useLibraryCheckDialogOpen();
  const { attention, notConnected, notResponding } = useStoreCheckSummary();
  const messages = useContext(MessageDisplayContext);
  // The fix running now: one at a time
  const [runningKit, setRunningKit] = useState<null | RunningFix>(null);
  const showError = (error: string) => messages?.showMessage(error, "error");
  const all = useFindAllMissingFiles({ isOpen, onError: showError });
  const running: null | RunningFix =
    all.phase === "idle" ? runningKit : { fix: "findAll", kitName: "" };
  const scanning = running?.fix === "scan" ? running.kitName : null;
  const titleRef = useRef<HTMLHeadingElement>(null);

  // A scan that fixes a kit removes its entry, and the button that had
  // focus with it: focus goes to the dialog's title, not to the page behind
  useLayoutEffect(() => {
    const title = titleRef.current;
    if (title && document.activeElement === document.body) {
      title.focus({ preventScroll: true });
    }
  });

  // Main's own words for why a fix failed, as the kit editor shows them
  const runFix = async (fix: RunningFix, run: () => Promise<null | string>) => {
    if (running !== null) return;
    setRunningKit(fix);
    try {
      const error = await run();
      if (error) messages?.showMessage(error, "error");
    } catch (error) {
      messages?.showMessage(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    } finally {
      setRunningKit(null);
    }
  };

  const scanKit = (kitName: string) =>
    runFix({ fix: "scan", kitName }, async () => {
      const result = await globalThis.electronAPI?.rescanKit?.(kitName);
      return result && !result.success ? (result.error ?? null) : null;
    });

  const removeMissing = (kitName: string) =>
    runFix({ fix: "remove", kitName }, () =>
      removeMissingSamplesFromKit(kitName),
    );

  // A search, or putting a file back, runs in FindMissingFiles; it says
  // when, so the other fixes wait
  const findBusy = (kitName: string, busy: boolean) =>
    setRunningKit((current) => {
      if (busy) return current ?? { fix: "find", kitName };
      return current?.fix === "find" && current.kitName === kitName
        ? null
        : current;
    });

  if (!isOpen) return null;

  const groups = [
    {
      heading: LIBRARY_CHECK_HEADINGS.missing,
      id: "missing",
      kits: attention.filter((kit) => kit.missing > 0 || kit.folderMissing),
      lines: (kit: StoreCheckKitFinding) => [
        ...(kit.missing > 0 ? [describeMissingFiles(kit.missing)] : []),
        ...(kit.folderMissing ? [describeFolderMissing(kit.kitName)] : []),
      ],
    },
    {
      heading: LIBRARY_CHECK_HEADINGS.untracked,
      id: "untracked",
      kits: attention.filter((kit) => kit.untracked.length > 0),
      lines: (kit: StoreCheckKitFinding) => [
        describeUntrackedFiles(kit.untracked.length),
      ],
    },
  ].filter((group) => group.kits.length > 0);
  const canFindAll =
    attention.filter((kit) => kit.missing > 0).length > 1 ||
    all.phase !== "idle";
  const hasDrives = notConnected.length > 0 || notResponding.length > 0;

  return (
    <ModalDialog
      aria-labelledby="library-check-title"
      className="dialog-frame w-full max-w-2xl max-h-[80vh] overflow-y-auto p-5"
      data-testid="library-check-dialog"
      onClose={storeCheckStore.closeDialog}
    >
      <div className="flex justify-between items-center mb-4">
        <h2
          className="text-[15px] font-semibold flex items-center gap-2 focus:outline-none"
          id="library-check-title"
          ref={titleRef}
          tabIndex={-1}
        >
          <FileXIcon
            aria-hidden="true"
            className="text-accent-warning"
            size={18}
            weight="fill"
          />
          {LIBRARY_CHECK_TITLE}
        </h2>
        <button
          aria-label="Close"
          className="btn-quiet w-7 h-7 -mr-1.5"
          onClick={storeCheckStore.closeDialog}
        >
          <XIcon size={16} />
        </button>
      </div>

      <div
        aria-live="polite"
        className={`text-[13px] ${all.status.length > 0 ? "mb-3" : ""}`}
        data-testid="library-check-find-all-status"
      >
        {all.status.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>

      {groups.map((group) => (
        <section
          aria-labelledby={`library-check-${group.id}`}
          className="mb-4"
          data-testid={`library-check-group-${group.id}`}
          key={group.id}
        >
          <div className="flex items-center justify-between gap-3 mb-2">
            <h3
              className="text-[13px] font-medium text-text-secondary"
              id={`library-check-${group.id}`}
            >
              {group.heading}
            </h3>
            {group.id === "missing" && canFindAll && (
              <div className="flex shrink-0 items-center gap-2">
                {all.phase === "searching" && (
                  <button
                    className="shrink-0 btn-quiet h-7 px-2 text-xs"
                    data-testid="library-check-find-all-cancel"
                    onClick={all.cancel}
                    type="button"
                  >
                    Cancel
                  </button>
                )}
                <button
                  aria-busy={all.phase !== "idle"}
                  aria-disabled={running !== null}
                  className={`shrink-0 btn-secondary h-7 px-2.5 text-xs ${
                    running === null ? "" : "opacity-60"
                  }`}
                  data-testid="library-check-find-all"
                  onClick={() => {
                    if (running === null) void all.findAll();
                  }}
                  type="button"
                >
                  <MagnifyingGlassIcon aria-hidden="true" size={14} />
                  {FIND_ALL_MISSING_FILES_LABEL}
                </button>
              </div>
            )}
          </div>
          <ul className="border border-border-subtle rounded-lg">
            {group.kits.map((finding) => {
              const canFind = group.id === "missing" && finding.missing > 0;
              const entry = (
                find: React.ReactNode = null,
                results: React.ReactNode = null,
              ) => (
                <li
                  className="px-3 py-2.5 border-b border-border-subtle last:border-b-0"
                  data-testid={`library-check-${group.id}-${finding.kitName}`}
                  key={finding.kitName}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-[13px] font-medium">
                        {finding.kitName}
                      </div>
                      <ul className="text-[13px] text-accent-warning">
                        {group.lines(finding).map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end items-start gap-2">
                      <button
                        aria-busy={scanning === finding.kitName}
                        aria-disabled={running !== null}
                        aria-label={describeScanKit(finding.kitName)}
                        className={`shrink-0 btn-secondary h-7 px-2.5 text-xs ${
                          running === null ? "" : "opacity-60"
                        }`}
                        data-testid={`library-check-scan-${group.id}-${finding.kitName}`}
                        onClick={() => void scanKit(finding.kitName)}
                        type="button"
                      >
                        <ArrowsClockwiseIcon aria-hidden="true" size={14} />
                        {SCAN_KIT_LABEL}
                      </button>
                      {canFind && (
                        <RemoveMissingSamplesButton
                          busy={
                            running?.fix === "remove" &&
                            running.kitName === finding.kitName
                          }
                          count={finding.missing}
                          data-testid={`library-check-remove-${finding.kitName}`}
                          disabled={running !== null}
                          kitName={finding.kitName}
                          onRemove={() => void removeMissing(finding.kitName)}
                        />
                      )}
                      {find}
                    </div>
                  </div>
                  {results}
                </li>
              );
              if (!canFind) return entry();
              return (
                <FindMissingFiles
                  data-testid={`library-check-find-${finding.kitName}`}
                  disabled={
                    running !== null &&
                    !(
                      running.fix === "find" &&
                      running.kitName === finding.kitName
                    )
                  }
                  initialResults={all.left.byKit.get(finding.kitName)}
                  key={`${finding.kitName}-${all.left.search}`}
                  kitName={finding.kitName}
                  onBusyChange={(busy) => findBusy(finding.kitName, busy)}
                  onError={showError}
                >
                  {({ button, results }) => entry(button, results)}
                </FindMissingFiles>
              );
            })}
          </ul>
        </section>
      ))}

      {groups.length === 0 && !hasDrives && (
        <p data-testid="library-check-empty">{LIBRARY_CHECK_EMPTY}</p>
      )}

      {hasDrives && (
        <ul
          className="mt-4 text-sm text-text-secondary space-y-1"
          data-testid="library-check-drives"
        >
          {notConnected.map((drive) => (
            <li key={`connected-${drive.volume}`}>
              {describeDriveNotConnected(drive)}
            </li>
          ))}
          {notResponding.map((volume) => (
            <li key={`responding-${volume}`}>
              {describeDriveNotResponding(volume)}
            </li>
          ))}
        </ul>
      )}
    </ModalDialog>
  );
};

export default LibraryCheckDialog;

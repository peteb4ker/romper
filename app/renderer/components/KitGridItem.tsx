import {
  BookmarkSimpleIcon,
  CopyIcon,
  FileXIcon,
  LockSimpleIcon,
  MusicNoteIcon,
  PlayIcon,
  StopIcon,
  TrashIcon,
  WarningOctagonIcon,
} from "@phosphor-icons/react";
import { toCapitalCase } from "@romper/shared/kitUtilsShared";
import { QUARANTINE_ICON_LABEL } from "@romper/shared/stereoLinkRules";
import { describeKitBadge } from "@romper/shared/storeCheckWording";
import React, { useId, useMemo, useState } from "react";

import type {
  DuplicateKitFn,
  RequestDeleteSummaryFn,
} from "./hooks/kit-management/useKitItemActions";

import { useKitStoreFinding } from "./hooks/kit-management/storeCheckStore";
import { useKitItem } from "./hooks/kit-management/useKitItem";
import { useKitItemActions } from "./hooks/kit-management/useKitItemActions";
import { useTimeouts } from "./hooks/shared/useTimeouts";
import StereoIcon from "./icons/StereoIcon";
import { canPreviewKit } from "./kitPreview";
import { KitVoiceStrip } from "./KitVoiceStrip";
import ActionPopover from "./shared/ActionPopover";
import {
  DeletePopoverContent,
  DuplicatePopoverContent,
} from "./shared/KitItemActionPopovers";
import {
  BaseKitItemProps,
  extractVoiceNames,
  KitItemRenderProps,
} from "./shared/kitItemUtils";
import { highlightMatch } from "./shared/searchHighlight";

interface KitGridItemProps extends BaseKitItemProps {
  // The NOSONAR markers below suppress S6767 false positives: every
  // one of these props is destructured and referenced multiple times
  // in the body. SonarTS's TS analyser misses the usage.
  isNew?: boolean; // NOSONAR
  /** Its beat is playing */
  isPreviewing?: boolean; // NOSONAR
  onDeleteKit?: (kitName: string) => Promise<void>; // NOSONAR
  onDuplicateKit?: DuplicateKitFn; // NOSONAR
  /** Plays the kit's beat, or stops it */
  onPreview?: (kitName: string) => void; // NOSONAR
  onRequestDeleteSummary?: RequestDeleteSummaryFn; // NOSONAR
}

const KitGridItem = React.memo(
  React.forwardRef<HTMLDivElement, KitGridItemProps & KitItemRenderProps>(
    (
      {
        isFavorite: isFavoriteProp,
        isNew,
        isPreviewing,
        isSelected,
        isValid,
        kit,
        kitData,
        onDelete,
        onDeleteKit,
        onDuplicate,
        onDuplicateKit,
        onPreview,
        onRequestDeleteSummary,
        onSelect,
        onToggleFavorite,
        sampleCounts,
        ...rest
      },
      ref,
    ) => /* NOSONAR - S3776 accepted: the item renders a branch for each kit state */ {
      const voiceNames = extractVoiceNames(kitData);
      const { iconLabel } = useKitItem(voiceNames);
      const isFavorite = isFavoriteProp ?? kitData?.is_favorite ?? false;

      // Favorite pulse animation state
      const [isPulsing, setIsPulsing] = useState(false);
      const timeouts = useTimeouts();

      // Delete/duplicate popover state machines and exit animation
      const actions = useKitItemActions({
        kitName: kit,
        onDelete,
        onDeleteKit,
        onDuplicate,
        onDuplicateKit,
        onRequestDeleteSummary,
      });

      const totalSamples =
        (sampleCounts?.[0] || 0) +
        (sampleCounts?.[1] || 0) +
        (sampleCounts?.[2] || 0) +
        (sampleCounts?.[3] || 0);
      const statusText = isValid ? `${totalSamples} samples` : "Invalid kit";
      // What the store check found: files missing, or in the kit's folder
      // and not in the kit (#824). One icon, whatever the mix.
      const finding = useKitStoreFinding(kit);
      const badge = finding ? describeKitBadge(finding) : null;
      // The badge is part of the card's name: the cell's aria-label
      // replaces its children's names
      const ariaLabel = badge
        ? `Kit ${kit} - ${statusText} - ${badge}`
        : `Kit ${kit} - ${statusText}`;
      // The cell's aria-label replaces its children's names, so the
      // quarantine icon's own label is described to a screen reader (#814)
      const quarantineId = useId();

      const canDelete =
        isValid && onDeleteKit && kitData?.editable && !kitData?.locked;

      const canPreview = useMemo(
        () => isValid && !!kitData && canPreviewKit(kitData),
        [isValid, kitData],
      );

      // Build animation classes
      let animationClasses = "";
      if (actions.isExiting) animationClasses = "animate-kit-exit";
      else if (isNew)
        animationClasses = "animate-kit-enter animate-border-flash";

      return (
        <div
          aria-describedby={kitData?.quarantined ? quarantineId : undefined}
          aria-label={ariaLabel}
          aria-selected={isSelected ? "true" : "false"}
          className={`group/card relative flex flex-col justify-between px-3 pt-2 pb-2.5 rounded-lg border bg-surface-2 text-sm h-full w-full ${isValid ? "border-border-subtle hover:border-border-strong" : "border-accent-danger"} cursor-pointer transition-colors duration-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${animationClasses}`}
          data-kit={kit}
          data-testid={`kit-item-${kit}`}
          onClick={(e) => {
            // A click in a popover reaches the card through the React tree
            // although the popover is outside it in the page (#889)
            if (e.currentTarget.contains(e.target as Node)) onSelect();
          }}
          onKeyDown={(e) => {
            // Enter and Space in a button or field inside the card are
            // theirs: they activate the button or type into the field (#889)
            if (e.target !== e.currentTarget) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              // The grid's own Enter handler would open the kit again
              e.stopPropagation();
              onSelect();
            }
          }}
          ref={ref}
          role="gridcell"
          tabIndex={isSelected ? 0 : -1}
          {...rest}
        >
          {/* Top row: icon, kit name, status icons, actions */}
          <div className="flex items-center justify-between w-full h-6">
            <div
              className="flex items-center gap-2 flex-1 min-w-0"
              title={iconLabel}
            >
              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                <span
                  className={`text-[15px] font-semibold tabular-nums flex-shrink-0 ${
                    isValid ? "text-text-primary" : "text-accent-danger"
                  }`}
                >
                  {kit}
                </span>
                {kitData?.alias && (
                  <span
                    className="text-[15px] text-text-secondary truncate"
                    title={`Kit alias: ${kitData.alias}`}
                  >
                    {kitData.searchMatch?.matchedAlias &&
                    kitData.searchMatch.searchTerm
                      ? highlightMatch(
                          kitData.alias,
                          kitData.searchMatch.searchTerm,
                        )
                      : kitData.alias}
                  </span>
                )}
                {kitData?.modified_since_sync && (
                  <span
                    className="flex-shrink-0 w-1.5 h-1.5 mx-0.5 rounded-full bg-transport-play"
                    title="Changed since it was last written to the card"
                  />
                )}
                {isValid && !kitData?.editable && (
                  <span
                    className="flex-shrink-0"
                    data-testid="lock-icon"
                    title="Factory kit (read-only)"
                  >
                    <LockSimpleIcon className="text-text-tertiary" size={13} />
                  </span>
                )}
                {kitData?.quarantined && (
                  <span
                    aria-label={QUARANTINE_ICON_LABEL}
                    className="flex-shrink-0 text-accent-danger"
                    data-testid="quarantine-indicator"
                    id={quarantineId}
                    role="img"
                    title={QUARANTINE_ICON_LABEL}
                  >
                    <WarningOctagonIcon size={15} weight="fill" />
                  </span>
                )}
                {badge && (
                  <span
                    aria-label={badge}
                    className="flex-shrink-0 text-accent-warning"
                    data-testid="store-check-badge"
                    role="img"
                    title={badge}
                  >
                    <FileXIcon size={15} weight="fill" />
                  </span>
                )}
                {kitData?.voices?.some((v) => v.stereo_mode) && (
                  <span
                    className={`flex-shrink-0 ${kitData?.searchMatch?.matchedOn?.includes("stereo") ? "text-accent-primary" : "text-text-tertiary"}`}
                    data-testid="stereo-indicator"
                    title="Has stereo-linked voices"
                  >
                    <StereoIcon size={15} />
                  </span>
                )}
              </div>
            </div>

            {/* Search match indicators (artist only — alias highlighted inline, samples shown in voice strip) */}
            {isValid && kitData?.searchMatch?.matchedArtist && (
              <div className="flex flex-wrap gap-1 ml-1">
                <span
                  className="px-1 py-0.5 text-xs bg-voice-3-muted text-voice-3 rounded border border-voice-3/30 font-mono truncate inline-flex items-center gap-0.5"
                  title={`Artist: ${kitData.searchMatch.matchedArtist}`}
                >
                  <MusicNoteIcon data-testid="icon-music-note" size={13} />{" "}
                  {kitData.searchMatch.matchedArtist}
                </span>
              </div>
            )}

            {/* Actions */}
            <div className="flex flex-row-reverse items-center -mr-1.5">
              {onToggleFavorite && (
                <button
                  className={`btn-quiet w-6 h-6 ${
                    isFavorite
                      ? "!text-accent-favorite"
                      : "!text-text-tertiary hover:!text-accent-favorite opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100"
                  }`}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    // Pulse on favorite add (not remove)
                    if (!isFavorite) {
                      setIsPulsing(true);
                      timeouts.set(() => setIsPulsing(false), 200);
                    }
                    onToggleFavorite(kit);
                  }}
                  title={
                    isFavorite ? "Remove from favorites" : "Add to favorites"
                  }
                >
                  <BookmarkSimpleIcon
                    className={`${isPulsing ? "animate-favorite-pulse" : ""}`}
                    size={15}
                    weight={isFavorite ? "fill" : "regular"}
                  />
                </button>
              )}
              {onPreview && (canPreview || isPreviewing) && (
                <button
                  className={`btn-quiet w-6 h-6 ${
                    isPreviewing
                      ? "!text-text-primary"
                      : "!text-text-tertiary hover:!text-text-primary opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100"
                  }`}
                  data-testid="preview-kit-button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPreview(kit);
                  }}
                  title={isPreviewing ? "Stop preview" : "Preview kit"}
                  type="button"
                >
                  {isPreviewing ? (
                    <StopIcon size={14} weight="fill" />
                  ) : (
                    <PlayIcon size={14} weight="fill" />
                  )}
                </button>
              )}
              {isValid && (
                <button
                  className="btn-quiet w-6 h-6 !text-text-tertiary hover:!text-text-primary opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100"
                  onClick={actions.handleDuplicateClick}
                  ref={actions.duplicateButtonRef}
                  title="Duplicate kit"
                >
                  <CopyIcon size={15} />
                </button>
              )}
              {canDelete && (
                <button
                  className="btn-quiet w-6 h-6 !text-text-tertiary hover:!text-accent-danger opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100"
                  data-testid="delete-kit-button"
                  onClick={actions.handleDeleteClick}
                  ref={actions.deleteButtonRef}
                  title="Delete kit"
                >
                  <TrashIcon size={15} />
                </button>
              )}
              {/* Legacy: support old onDelete without popover */}
              {isValid &&
                !onDeleteKit &&
                onDelete &&
                kitData?.editable &&
                !kitData?.locked && (
                  <button
                    className="btn-quiet w-6 h-6 !text-text-tertiary hover:!text-accent-danger opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100"
                    data-testid="delete-kit-button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete();
                    }}
                    title="Delete kit"
                  >
                    <TrashIcon size={15} />
                  </button>
                )}
            </div>
          </div>

          {/* Delete confirmation popover */}
          <ActionPopover
            anchorRef={actions.deleteButtonRef}
            isOpen={actions.showDeletePopover}
            onClose={actions.closeDeletePopover}
          >
            <DeletePopoverContent
              isDeleting={actions.isDeleting}
              kitName={kit}
              onCancel={actions.closeDeletePopover}
              onConfirm={actions.handleConfirmDelete}
              sampleCount={actions.deleteSampleCount}
            />
          </ActionPopover>

          {/* Duplicate popover */}
          <ActionPopover
            anchorRef={actions.duplicateButtonRef}
            isOpen={actions.showDuplicatePopover}
            onClose={actions.closeDuplicatePopover}
          >
            <DuplicatePopoverContent
              duplicateDest={actions.duplicateDest}
              duplicateError={actions.duplicateError}
              kitName={kit}
              onCancel={actions.closeDuplicatePopover}
              onConfirm={actions.handleConfirmDuplicate}
              onDestChange={actions.setDuplicateDest}
            />
          </ActionPopover>

          {/* Voice channel strip */}
          {isValid && sampleCounts && totalSamples > 0 && (
            <KitVoiceStrip
              kitData={kitData}
              sampleCounts={sampleCounts}
              voiceNames={voiceNames}
            />
          )}

          {/* Voice names row — shown when voices have names but no samples to display them in */}
          {isValid &&
            (!sampleCounts || totalSamples === 0) &&
            voiceNames &&
            Object.keys(voiceNames).length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                {Object.entries(voiceNames).map(([voiceNum, name]) => (
                  <span
                    className="text-xs text-text-secondary truncate"
                    key={`voice-name-${voiceNum}`}
                  >
                    {typeof name === "string" ? toCapitalCase(name) : name}
                  </span>
                ))}
              </div>
            )}
        </div>
      );
    },
  ),
);

KitGridItem.displayName = "KitGridItem";
export default KitGridItem;

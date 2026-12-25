import type { Kit, KitWithRelations } from "@romper/shared/db/schema";

import {
  ArrowLeftIcon,
  ArrowsClockwiseIcon,
  BookmarkSimpleIcon,
  CaretLeftIcon,
  CaretRightIcon,
  CircleIcon,
  WarningOctagonIcon,
} from "@phosphor-icons/react";
import {
  QUARANTINE_ICON_LABEL,
  STEREO_LABELS,
} from "@romper/shared/stereoLinkRules";
import React, { useCallback, useEffect } from "react";

import { useLatestRef } from "./hooks/shared/useLatestRef";
import { showKit } from "./led-matrix/ledDisplay";
import LedMatrix from "./led-matrix/LedMatrix";

interface KitHeaderProps {
  editingKitAlias: boolean;
  handleSaveKitAlias: (alias: string) => void;
  isEditable?: boolean;
  kit: KitWithRelations | null;
  kitAliasInput: string;
  kitAliasInputRef: React.RefObject<HTMLInputElement>;
  kitIndex?: number;
  kitName: string;
  kits?: KitWithRelations[];
  onBack?: (scrollToKit?: string) => void;
  onNextKit?: () => void;
  onPrevKit?: () => void;
  onScanKit?: () => void;
  onToggleEditableMode?: () => void;
  onToggleFavorite?: () => Promise<void> | void;
  setEditingKitAlias: (v: boolean) => void;
  setKitAliasInput: (v: string) => void;
}

// Helper function to render navigation button content
const renderNavigationButtonContent = (
  isNext: boolean,
  kitIndex: number,
  kits: KitWithRelations[],
  Icon: React.ComponentType<{ className?: string; size?: number }>,
) => {
  const targetIndex = isNext ? kitIndex + 1 : kitIndex - 1;
  const hasTargetKit = isNext ? kitIndex < kits.length - 1 : kitIndex > 0;
  const kitName = hasTargetKit ? kits[targetIndex]?.name || "" : "";

  return (
    <>
      {!isNext && <Icon size={12} />}
      {kitName}
      {isNext && <Icon size={12} />}
    </>
  );
};

// Helper function to get button navigation state
const getNavigationButtonState = (
  isNext: boolean,
  kitIndex: number,
  kits: KitWithRelations[],
) => {
  const isDisabled = isNext ? kitIndex === kits.length - 1 : kitIndex === 0;
  const targetIndex = isNext ? kitIndex + 1 : kitIndex - 1;
  const hasTargetKit = isNext ? kitIndex < kits.length - 1 : kitIndex > 0;
  const kitName = hasTargetKit ? kits[targetIndex]?.name || "" : "";

  return {
    isDisabled,
    style: isDisabled ? { cursor: "not-allowed", opacity: 0.35 } : {},
    title: (() => {
      const direction = isNext ? "Next" : "Previous";
      const directionLower = isNext ? "next" : "previous";
      if (hasTargetKit) return `${direction} Kit: ${kitName}`;
      return `No ${directionLower} kit`;
    })(),
  };
};

interface KitAliasInputProps {
  handleSaveKitAlias: (alias: string) => void;
  inputRef: React.RefObject<HTMLInputElement>;
  kit: Kit | null;
  kitAliasInput: string;
  setEditingKitAlias: (v: boolean) => void;
  setKitAliasInput: (v: string) => void;
}

// The kit alias field while it's being edited
const KitAliasInput: React.FC<KitAliasInputProps> = ({
  handleSaveKitAlias,
  inputRef,
  kit,
  kitAliasInput,
  setEditingKitAlias,
  setKitAliasInput,
}) => (
  <input
    aria-label="Kit name"
    className="h-7 rounded bg-surface-3 text-[15px] text-text-primary focus:outline-none px-1.5 -mx-0.5 w-56"
    onBlur={() => {
      setEditingKitAlias(false);
      handleSaveKitAlias(kitAliasInput.trim());
    }}
    onChange={(e) => setKitAliasInput(e.target.value)}
    onKeyDown={(e) => {
      if (e.key === "Enter") {
        setEditingKitAlias(false);
        handleSaveKitAlias(kitAliasInput.trim());
      } else if (e.key === "Escape") {
        setEditingKitAlias(false);
        setKitAliasInput(kit?.alias || "");
      }
    }}
    ref={inputRef}
    value={kitAliasInput}
  />
);

// Helper function to render kit alias button
const renderKitAliasButton = (
  setEditingKitAlias: (v: boolean) => void,
  kit: Kit | null,
) => (
  <button
    className="text-[15px] text-text-secondary cursor-text rounded px-1.5 -mx-0.5 h-7 truncate hover:bg-surface-3 hover:text-text-primary transition-colors"
    onClick={() => setEditingKitAlias(true)}
    onKeyDown={(e) => {
      if (e.key === "Enter") {
        setEditingKitAlias(true);
      } else if (e.key === " ") {
        // Space only renames: marking it handled stops the editor's Space
        // shortcut from also playing the selected sample (#587)
        e.preventDefault();
        setEditingKitAlias(true);
      }
    }}
    title="Edit kit name"
  >
    {kit?.alias || <span className="text-text-tertiary">(no name)</span>}
  </button>
);

const KitHeader: React.FC<KitHeaderProps> = ({
  editingKitAlias,
  handleSaveKitAlias,
  isEditable,
  kit,
  kitAliasInput,
  kitAliasInputRef,
  kitIndex,
  kitName,
  kits,
  onBack,
  onNextKit,
  onPrevKit,
  onScanKit,
  onToggleEditableMode,
  onToggleFavorite,
  setEditingKitAlias,
  setKitAliasInput,
}) => {
  // The name field takes focus as it opens
  useEffect(() => {
    if (editingKitAlias) kitAliasInputRef.current?.focus();
  }, [editingKitAlias, kitAliasInputRef]);

  // The matrix shows the kit's name as it opens
  const titleRef = useLatestRef(kit?.alias ?? "");
  useEffect(() => showKit(kitName, titleRef.current), [kitName, titleRef]);

  // Simple back handler without artificial guards
  const handleBack = useCallback(() => {
    if (!onBack) return;
    onBack();
  }, [onBack]);

  // Get navigation button states
  const prevButtonState =
    kits && kitIndex !== undefined
      ? getNavigationButtonState(false, kitIndex, kits)
      : null;
  const nextButtonState =
    kits && kitIndex !== undefined
      ? getNavigationButtonState(true, kitIndex, kits)
      : null;

  return (
    <div
      className="sticky top-0 z-10 bg-surface-1 px-3 h-12 flex-shrink-0 flex items-center gap-2 border-b border-border-subtle"
      data-testid="kit-header"
    >
      {/* App Icon */}
      <LedMatrix />

      {/* Left side: Navigation buttons */}
      <div className="flex items-center gap-2">
        {onBack && (
          <button
            className="btn-quiet h-8 pl-1.5 pr-2.5 ml-1 text-[13px]"
            onClick={handleBack}
            title="Back"
          >
            <ArrowLeftIcon size={15} /> Back
          </button>
        )}
      </div>

      <div className="h-4 border-l border-border-default mr-1.5" />

      {/* Center: Kit name */}
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="text-[15px] font-semibold tabular-nums text-text-primary"
          data-testid="kit-header-name"
        >
          {kitName}
        </span>
        <div className="flex min-w-0">
          {editingKitAlias ? (
            <KitAliasInput
              handleSaveKitAlias={handleSaveKitAlias}
              inputRef={kitAliasInputRef}
              kit={kit}
              kitAliasInput={kitAliasInput}
              setEditingKitAlias={setEditingKitAlias}
              setKitAliasInput={setKitAliasInput}
            />
          ) : (
            renderKitAliasButton(setEditingKitAlias, kit)
          )}
        </div>

        {/* Favorite bookmark button */}
        {onToggleFavorite && (
          <button
            className={`btn-quiet w-7 h-7 ${
              kit?.is_favorite
                ? "!text-accent-favorite"
                : "!text-text-tertiary hover:!text-accent-favorite"
            }`}
            onClick={() => void onToggleFavorite()}
            title={
              kit?.is_favorite ? "Remove from favorites" : "Add to favorites"
            }
          >
            <BookmarkSimpleIcon
              size={16}
              weight={kit?.is_favorite ? "fill" : "regular"}
            />
          </button>
        )}
      </div>

      {/* Right side spacer */}
      <div className="flex-1" />
      <div className="flex items-center mr-3">
        {onPrevKit && prevButtonState && (
          <button
            className="btn-quiet h-8 px-2 min-w-12 text-[13px] tabular-nums"
            disabled={prevButtonState.isDisabled}
            onClick={onPrevKit}
            style={prevButtonState.style}
            title={prevButtonState.title}
          >
            {renderNavigationButtonContent(
              false,
              kitIndex!,
              kits!,
              CaretLeftIcon,
            )}
          </button>
        )}
        {onNextKit && nextButtonState && (
          <button
            className="btn-quiet h-8 px-2 min-w-12 text-[13px] tabular-nums"
            disabled={nextButtonState.isDisabled}
            onClick={onNextKit}
            style={nextButtonState.style}
            title={nextButtonState.title}
          >
            {renderNavigationButtonContent(
              true,
              kitIndex!,
              kits!,
              CaretRightIcon,
            )}
          </button>
        )}
      </div>

      {/* Right side: Action buttons */}
      <div className="flex items-center gap-2">
        {/* A quarantined kit isn't written to the card until it's fixed
            (#537): an icon with text and a tooltip, not colour alone */}
        {kit?.quarantined && (
          <div
            className="flex items-center gap-1 mr-2"
            data-testid="kit-header-quarantined"
            title={QUARANTINE_ICON_LABEL}
          >
            <WarningOctagonIcon
              aria-hidden="true"
              className="text-accent-danger"
              size={14}
              weight="fill"
            />
            <span className="text-xs font-medium text-accent-danger">
              {STEREO_LABELS.quarantined}
            </span>
          </div>
        )}
        {onToggleEditableMode && (
          <div className="flex items-center gap-2">
            {kit?.modified_since_sync && (
              <div className="flex items-center gap-1 mr-2">
                <CircleIcon
                  className="text-transport-play"
                  size={7}
                  weight="fill"
                />
                <span className="text-[13px] text-text-secondary">
                  Modified
                </span>
              </div>
            )}
            <span className="text-[13px] text-text-secondary w-14 text-right">
              {isEditable ? "Editable" : "Locked"}
            </span>
            <button
              className={`relative inline-flex h-[18px] w-8 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${
                isEditable ? "bg-text-primary" : "bg-border-strong"
              }`}
              onClick={onToggleEditableMode}
              title={`${isEditable ? "Disable" : "Enable"} editable mode`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-surface-1 transition-transform duration-200 ${
                  isEditable ? "translate-x-4" : "translate-x-0.5"
                }`}
              />
              <span className="sr-only">
                {isEditable ? "Disable" : "Enable"} editable mode
              </span>
            </button>
          </div>
        )}

        {onScanKit && (
          <button
            className="btn-secondary ml-3 px-2.5 h-8 text-[13px] !gap-1.5"
            onClick={onScanKit}
            title="Perform comprehensive kit scan (voice names, WAV analysis, artist metadata)"
          >
            <ArrowsClockwiseIcon size={14} />
            Scan Kit
          </button>
        )}
      </div>
    </div>
  );
};

export default KitHeader;

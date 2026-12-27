import {
  CheckIcon,
  InfoIcon,
  PencilSimpleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { toCapitalCase } from "@romper/shared/kitUtilsShared";
import { STEREO_LABELS } from "@romper/shared/stereoLinkRules";
import React from "react";

import StereoIcon from "../../icons/StereoIcon";
import VoiceTuneButton from "../../sample-tools/VoiceTuneButton";

export interface UseVoicePanelUIOptions {
  isEditable: boolean;
  isLinkedPrimary?: boolean;
  /** The pair was linked by Romper, not by hand (#537): labelled */
  linkedAutomatically?: boolean;
  linkedWith?: number;
  onVoiceUnlink?: (primaryVoice: number) => void;
  /** A mono voice's note: its stereo samples are mixed down (#537) */
  stereoNote?: string;
  voice: number;
  voiceName: null | string;
  voiceNameEditorHook: {
    editing: boolean;
    editValue: string;
    handleCancel: () => void;
    handleKeyDown: (e: React.KeyboardEvent) => void;
    handleSave: () => void;
    setEditValue: (value: string) => void;
    startEditing: () => void;
  };
}

/**
 * Hook for rendering voice panel UI elements (voice name)
 * Extracted from useVoicePanelRendering to reduce complexity
 */
export function useVoicePanelUI({
  isEditable,
  isLinkedPrimary,
  linkedAutomatically,
  linkedWith,
  onVoiceUnlink,
  stereoNote,
  voice,
  voiceName,
  voiceNameEditorHook,
}: UseVoicePanelUIOptions) {
  // The voice-name field takes focus as it opens
  const voiceNameInputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    if (voiceNameEditorHook.editing) voiceNameInputRef.current?.focus();
  }, [voiceNameEditorHook.editing]);

  // Render voice name section
  const renderVoiceName = React.useCallback(
    (dataTestIdVoiceName?: string) => (
      <div
        // An editable voice's link button is on the right (KitVoicePanels):
        // leave it its place, so it never covers the rename button
        className={`h-9 flex flex-col justify-center pl-2.5 ${isEditable && !isLinkedPrimary ? "pr-9" : "pr-3"}`}
      >
        {/* One line of a fixed height in every voice, so the sample rows
            below stay level across the voices and with the slot numbers */}
        <div className="h-6 text-[13px] text-text-primary flex items-center gap-2">
          <span
            className="font-semibold tabular-nums"
            style={{
              color: `color-mix(in oklab, var(--voice-${voice}) 78%, var(--text-primary))`,
            }}
          >
            {isLinkedPrimary && linkedWith ? `${voice}+${linkedWith}` : voice}
          </span>
          {voiceNameEditorHook.editing ? (
            <>
              <input
                aria-label={`Name of voice ${voice}`}
                className="ml-1 h-6 px-2 rounded border border-accent-primary text-sm font-semibold bg-surface-2 text-text-primary w-32 min-w-0"
                onChange={(e) =>
                  voiceNameEditorHook.setEditValue(e.target.value)
                }
                onKeyDown={voiceNameEditorHook.handleKeyDown}
                ref={voiceNameInputRef}
                value={voiceNameEditorHook.editValue}
              />
              <button
                className="ml-1 shrink-0 text-accent-success"
                onClick={voiceNameEditorHook.handleSave}
                title="Save"
              >
                <CheckIcon size={16} />
              </button>
              <button
                className="ml-1 shrink-0 text-accent-danger"
                onClick={voiceNameEditorHook.handleCancel}
                title="Cancel"
              >
                <XIcon size={16} />
              </button>
            </>
          ) : (
            <>
              <span
                className={
                  voiceName
                    ? "text-[13px] text-text-primary font-medium truncate"
                    : "text-[13px] text-text-tertiary truncate"
                }
                data-testid={dataTestIdVoiceName || `voice-name-${voice}`}
              >
                {voiceName ? toCapitalCase(voiceName) : "No voice name set"}
              </span>
              {isEditable && (
                <button
                  className="btn-quiet w-6 h-6 -ml-1 shrink-0 !text-text-tertiary hover:!text-text-primary opacity-0 group-hover/panel:opacity-100 focus-visible:opacity-100"
                  onClick={voiceNameEditorHook.startEditing}
                  title="Edit voice name"
                >
                  <PencilSimpleIcon size={13} />
                </button>
              )}
            </>
          )}
          {/* While a mono voice's stereo samples are mixed down, its note says
              so (#537 rule 1), or why it can't pair (rule 3) */}
          {stereoNote && (
            <span
              className="flex-shrink-0 text-accent-warning"
              data-testid={`stereo-note-${voice}`}
              title={stereoNote}
            >
              <InfoIcon aria-hidden="true" size={14} />
              <span className="sr-only">{stereoNote}</span>
            </span>
          )}
          {isEditable && !voiceNameEditorHook.editing && (
            <VoiceTuneButton voice={voice} />
          )}
          {/* Stereo badge: always shown; it unlinks only in an editable kit,
            since linking is an edit */}
          {isLinkedPrimary && <span className="flex-1" />}
          {/* A pair Romper linked says so (#537): visible text */}
          {isLinkedPrimary && linkedAutomatically && (
            <span
              // Makes way for the tuning in a narrow window
              className={`text-xs font-normal text-text-secondary flex-shrink-0 ${isEditable ? "@max-[30rem]/voice:group-hover/panel:hidden" : ""}`}
              data-testid={`auto-linked-label-${voice}`}
            >
              {STEREO_LABELS.linkedAutomatically}
            </span>
          )}
          {isLinkedPrimary && isEditable && (
            <button
              className="flex items-center gap-1 text-xs text-text-secondary opacity-80 hover:opacity-100 transition-opacity flex-shrink-0"
              data-testid={`stereo-badge-${voice}`}
              onClick={() => onVoiceUnlink?.(voice)}
              title="Click to unlink stereo channels"
              type="button"
            >
              Stereo
              <StereoIcon size={16} />
            </button>
          )}
          {isLinkedPrimary && !isEditable && (
            <span
              className="flex items-center gap-1 text-xs text-text-secondary opacity-80 flex-shrink-0"
              data-testid={`stereo-badge-${voice}`}
              title="Stereo pair. Make the kit editable to unlink it."
            >
              Stereo
              <StereoIcon size={16} />
            </span>
          )}
        </div>
      </div>
    ),
    [
      voice,
      voiceNameEditorHook,
      voiceName,
      isEditable,
      isLinkedPrimary,
      linkedWith,
      onVoiceUnlink,
      linkedAutomatically,
      stereoNote,
    ],
  );

  return {
    renderVoiceName,
  };
}

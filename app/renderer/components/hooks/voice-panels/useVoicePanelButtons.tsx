import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import React from "react";

import SampleDeleteButton from "../../SampleDeleteButton";

export interface UseVoicePanelButtonsOptions {
  onPlay: (voice: number, slot: number) => void;
  onStop: (voice: number, slot: number) => void;
  sampleActionsHook: {
    handleDeleteSample: (slotNumber: number) => Promise<void>;
  };
  voice: number;
}

/**
 * Hook for rendering voice panel buttons (play/stop/delete)
 * Extracted from useVoicePanelRendering to reduce complexity
 */
export function useVoicePanelButtons({
  onPlay,
  onStop,
  sampleActionsHook,
  voice,
}: UseVoicePanelButtonsOptions) {
  // Helper function to render play/stop button
  const renderPlayButton = React.useCallback(
    (isPlaying: boolean, slotNumber: number) => {
      const buttonStyle = {
        alignItems: "center",
        display: "flex",
        justifyContent: "center",
        minHeight: 24,
        minWidth: 24,
      };

      if (isPlaying) {
        return (
          <button
            aria-label="Stop"
            className="rounded hover:bg-surface-4 text-transport-play"
            onClick={() => onStop(voice, slotNumber)}
            style={buttonStyle}
          >
            <StopIcon size={11} weight="fill" />
          </button>
        );
      }

      return (
        <button
          aria-label="Play"
          className="rounded text-text-tertiary group-hover/row:text-text-primary hover:bg-surface-4 transition-colors"
          onClick={() => onPlay(voice, slotNumber)}
          style={buttonStyle}
        >
          <PlayIcon size={11} weight="fill" />
        </button>
      );
    },
    [onPlay, onStop, voice],
  );

  // Helper function to render delete button. It asks first when "Confirm
  // destructive actions" is on (RE-44).
  const renderDeleteButton = React.useCallback(
    (slotNumber: number, sampleName?: string) => (
      <SampleDeleteButton
        onDelete={() => {
          void sampleActionsHook.handleDeleteSample(slotNumber);
        }}
        sampleName={sampleName}
      />
    ),
    [sampleActionsHook],
  );

  return {
    renderDeleteButton,
    renderPlayButton,
  };
}

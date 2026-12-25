import type { SampleData } from "@romper/app/renderer/components/kitTypes";

import { useCallback } from "react";

import { formatTooltip } from "../../../utils/wavMetadataFormatter";

export interface UseSlotRenderingOptions {
  dragOverSlot: null | number;
  dropZone: { mode: "append" | "blocked" | "insert"; slot: number } | null;
  isActive: boolean;
  /**
   * The voice is in a stereo pair, as the write makes it (#569); the
   * format badge reads it, since a stereo file on a mono voice is mixed
   * down (#576)
   */
  playsStereo?: boolean;
  samples: string[];
  selectedIdx: number;
  voice: number;
}

/**
 * Hook for managing slot rendering calculations and styling
 * Extracted from KitVoicePanel to reduce component complexity
 */
export function useSlotRendering({
  dragOverSlot,
  dropZone,
  isActive,
  playsStereo,
  samples,
  selectedIdx,
  voice,
}: UseSlotRenderingOptions) {
  // Helper function to calculate render slots
  const calculateRenderSlots = useCallback(() => {
    const lastSampleIndex = samples
      .map((sample, index) => (sample === "" ? -1 : index))
      .reduce((max, current) => Math.max(max, current), -1);
    const nextAvailableSlot = lastSampleIndex + 1;

    // Always render all 12 slots for consistent UI layout (PRD requirement)
    // Voice panels should have fixed height with 1-12 slots numbered always
    const slotsToRender = 12; // Fixed 12 slots always, no exceptions

    return { nextAvailableSlot, slotsToRender };
  }, [samples]);

  const calculateDragStyling = useCallback(
    (params: {
      dropMode?: string;
      isDragOver: boolean;
      isDropZone: boolean;
      sample?: string;
      voice: number;
    }) => {
      let dragOverClass = "";
      let dropHintTitle = "Drop to assign sample";

      if (!params.isDragOver && !params.isDropZone) {
        return { dragOverClass, dropHintTitle };
      }

      if (params.isDropZone) {
        if (params.dropMode === "insert") {
          dragOverClass = " shadow-[0_-2px_0_0_var(--text-primary)]";
          dropHintTitle = "Insert sample here (other samples will shift down)";
        } else if (params.dropMode === "append") {
          dragOverClass = " bg-surface-3";
          dropHintTitle = "Add sample to end of voice";
        } else if (params.dropMode === "blocked") {
          dragOverClass = " ring-1 ring-accent-danger";
          dropHintTitle = "Voice is full (12 samples maximum)";
        } else {
          // Fallback for unknown modes
          dragOverClass = " bg-surface-3";
          // dropHintTitle keeps its initial value "Drop to assign sample"
        }
      } else {
        dragOverClass = " bg-surface-3";
        // dropHintTitle keeps its initial value "Drop to assign sample"
      }

      return { dragOverClass, dropHintTitle };
    },
    [],
  );

  // Helper function to calculate slot styling and drag feedback
  const getSlotStyling = useCallback(
    (slotNumber: number, sample: string | undefined) => {
      const slotBaseClass =
        "group/row relative flex items-center gap-1.5 h-7 pl-0.5 pr-1.5 min-w-0 rounded-md focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent-primary";
      const isDragOver = dragOverSlot === slotNumber;
      const isDropZone = dropZone?.slot === slotNumber;

      const dragStyling = calculateDragStyling({
        dropMode: dropZone?.mode,
        isDragOver,
        isDropZone,
        sample,
        voice,
      });

      return {
        dragOverClass: dragStyling.dragOverClass,
        dropHintTitle: dragStyling.dropHintTitle,
        isDragOver,
        isDropZone,
        slotBaseClass,
      };
    },
    [dragOverSlot, dropZone, calculateDragStyling, voice],
  );

  // Helper function to get sample slot CSS classes
  const getSampleSlotClassName = useCallback(
    (slotNumber: number, slotBaseClass: string, dragOverClass: string) => {
      const isSelected = selectedIdx === slotNumber && isActive;
      const selectedClass = isSelected ? " is-selected bg-surface-3" : "";
      return `${slotBaseClass}${selectedClass || " hover:bg-surface-1 dark:hover:bg-surface-3/60"}${dragOverClass}`;
    },
    [selectedIdx, isActive],
  );

  // Helper function to get sample slot title
  const getSampleSlotTitle = useCallback(
    (
      slotNumber: number,
      sampleData: SampleData | undefined,
      isDragOver: boolean,
      isDropZone: boolean,
      dropHintTitle: string,
      filename?: string,
    ) => {
      if (isDragOver || isDropZone) {
        return dropHintTitle;
      }

      // Show complete tooltip with filename, path, and WAV metadata if available
      if (!sampleData?.source_path || !filename) {
        // Fallback to basic filename tooltip for backward compatibility
        return filename || `Slot ${slotNumber + 1}`;
      }

      return formatTooltip(sampleData, sampleData.source_path, filename, {
        stereoVoice: playsStereo,
      });
    },
    [playsStereo],
  );

  return {
    calculateRenderSlots,
    getSampleSlotClassName,
    getSampleSlotTitle,
    getSlotStyling,
  };
}

import type { Sample } from "@romper/shared/db/schema";

import { useCallback, useRef, useState } from "react";

import { createLogger } from "../../../utils/logger";
import {
  type DropRejection,
  type DropRejectionReason,
  formatDropRejections,
} from "../../utils/dropRejections";
import { isVoiceAtSampleLimit } from "../../utils/kitOperations";
import { type DroppedFileCheck } from "./useFileValidation";
import { useLatestRef } from "./useLatestRef";

const log = createLogger("ExternalDrag");

/** A file a drop added, with its channel count when known */
export interface AddedDropFile {
  channels?: number;
  fileName: string;
}

/**
 * What a drop asks and says about stereo (#537, #574). The kit's voice
 * panels answer: they know which voices are linked.
 */
export interface StereoDropHandlers {
  /**
   * Called once the drop's files are added: asks Link or Keep mono for a
   * stereo sample on a mono voice that would be linked automatically, or
   * warns about a mono sample on a stereo pair
   */
  report: (voice: number, added: AddedDropFile[]) => Promise<void>;
}

export interface UseExternalDragHandlersOptions {
  // Processing hooks
  fileValidation: {
    getFilePathFromDrop: (file: File) => Promise<string>;
    validateDroppedFile: (filePath: string) => Promise<DroppedFileCheck>;
  };
  isEditable: boolean;
  /** Tells the user which dropped files weren't added, and why */
  onMessage?: (text: string, type?: string, duration?: number) => void;
  sampleProcessing: {
    /** The kit's sample rows; `fresh` reads them from the store */
    getCurrentKitSamples: (fresh?: boolean) => Promise<null | unknown[]>;
    isDuplicateSample: (
      allSamples: unknown[],
      filePath: string,
    ) => Promise<boolean>;
    /** Adds a file to a slot; resolves true when it was added */
    processAssignment: (
      filePath: string,
      slotNumber: number,
    ) => Promise<boolean>;
  };
  samples: string[];
  /** Stereo questions and messages for the drop (#537) */
  stereoDrop?: StereoDropHandlers;
  /** The voice files are dropped on, for messages */
  voice: number;
}

/**
 * Hook for handling external file drag and drop operations
 * Extracted from useDragAndDrop to reduce complexity
 */
export function useExternalDragHandlers({
  fileValidation,
  isEditable,
  onMessage,
  sampleProcessing,
  samples,
  stereoDrop,
  voice,
}: UseExternalDragHandlersOptions) {
  const [dragOverSlot, setDragOverSlot] = useState<null | number>(null);
  const [dropZone, setDropZone] = useState<{
    mode: "append" | "blocked" | "insert";
    slot: number;
  } | null>(null);

  // Drops on this voice run one at a time: each needs to know which slots
  // the one before it filled. Null when none is running.
  const lastDropRef = useRef<null | Promise<void>>(null);
  // Read when a drop reports, as an earlier drop may have linked the voice
  const stereoDropRef = useLatestRef(stereoDrop);

  // External file drag handlers
  const handleDragOver = useCallback(
    (e: React.DragEvent, slotNumber: number) => {
      if (!isEditable) return;

      const items = Array.from(e.dataTransfer.items);
      const fileItems = items.filter((item) => item.kind === "file");
      const hasFiles = fileItems.length > 0;

      if (hasFiles) {
        e.preventDefault();
        e.stopPropagation();

        // Check if target voice can accept external drops (12-sample limit)
        if (isVoiceAtSampleLimit(samples)) {
          // Show "voice full" feedback
          setDragOverSlot(slotNumber);
          setDropZone({ mode: "blocked", slot: slotNumber });
          return;
        }

        // Dropped files always go after the last sample, wherever
        // the pointer is, so highlight that slot rather than promise an
        // insert. Reordering is a drag within the kit.
        const appendSlot = samples.filter(Boolean).length;

        setDragOverSlot(appendSlot);
        setDropZone({ mode: "append", slot: appendSlot });
      }
    },
    [isEditable, samples],
  );

  const handleDragLeave = useCallback(() => {
    setDragOverSlot(null);
    setDropZone(null);
  }, []);

  // One message for every file the drop didn't add
  const reportRejections = useCallback(
    (rejections: DropRejection[]) => {
      const message = formatDropRejections(rejections, voice);
      if (message) onMessage?.(message.text, message.type);
    },
    [onMessage, voice],
  );

  // Add a drop's files. `waited`: another drop ran since this one landed,
  // so what's in the voice is read from the store, not from the last render
  const addDroppedFiles = useCallback(
    async (
      files: File[],
      slotNumber: number,
      waited: boolean,
    ) => /* NOSONAR - S3776 accepted: each dropped file's checks share the batch's slots and rejections */ {
      const rejections: DropRejection[] = [];
      const reject = (from: number, reason: DropRejectionReason) => {
        for (const file of files.slice(from)) {
          rejections.push({ fileName: file.name, reason });
        }
      };

      // Check if drop is blocked due to 12-sample limit
      if (!waited && isVoiceAtSampleLimit(samples)) {
        log.debug("Drop blocked: voice already has 12 samples");
        reject(0, "full");
        reportRejections(rejections);
        return;
      }

      // The file being handled, so a failure can name it and the rest
      let current = 0;
      const added: AddedDropFile[] = [];
      try {
        const allSamples = await sampleProcessing.getCurrentKitSamples(waited);
        if (!allSamples) {
          reject(0, "checkFailed");
          return;
        }

        // Track occupied slots during this batch to avoid stale state
        const occupiedSlots = waited
          ? slotsInStore(allSamples as Sample[], voice)
          : slotsShown(samples);

        const { processAssignment } = sampleProcessing;
        for (; current < files.length; current++) {
          const file = files[current];
          const filePath = await fileValidation.getFilePathFromDrop(file);
          log.debug("Processing dropped file:", filePath);

          const isDuplicate = await sampleProcessing.isDuplicateSample(
            allSamples,
            filePath,
          );
          if (isDuplicate) {
            rejections.push({ fileName: file.name, reason: "duplicate" });
            continue;
          }

          const check = await fileValidation.validateDroppedFile(filePath);
          if ("rejection" in check) {
            rejections.push({ fileName: file.name, reason: check.rejection });
            continue;
          }

          // Find next available slot, starting from the drop target
          const targetSlot = firstFreeSlot(occupiedSlots, slotNumber);

          if (targetSlot < 0) {
            log.debug("No available slots remaining in this voice");
            reject(current, "full");
            break;
          }

          // Adds run one at a time: the next file's slot depends on whether
          // this one was added. NOSONAR suppresses S9382 for that reason.
          const wasAdded = await processAssignment(filePath, targetSlot); // NOSONAR
          // A refused add has told the user why; count only real
          // additions, so the slot stays free for the next file (#542)
          if (!wasAdded) continue;

          occupiedSlots.add(targetSlot);
          added.push({
            channels: check.validation.metadata?.channels,
            fileName: file.name,
          });
        }
      } catch (error) {
        log.error("Error handling drop:", error);
        reject(current, "checkFailed");
      } finally {
        reportRejections(rejections);
      }

      if (added.length > 0) {
        try {
          await stereoDropRef.current?.report(voice, added);
        } catch (error) {
          log.error("Error reporting a stereo drop:", error);
        }
      }
    },
    [
      fileValidation,
      reportRejections,
      sampleProcessing,
      samples,
      stereoDropRef,
      voice,
    ],
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent, slotNumber: number) => {
      e.preventDefault();
      e.stopPropagation();

      if (!isEditable) return;

      setDragOverSlot(null);
      setDropZone(null);

      // Read now: the browser empties dataTransfer once the event is over
      const files = Array.from(e.dataTransfer.files);
      if (files.length === 0) return;

      const before = lastDropRef.current;
      const drop = before
        ? before.then(() => addDroppedFiles(files, slotNumber, true))
        : addDroppedFiles(files, slotNumber, false);
      // The next drop waits for this one, even if it failed
      const settled = drop.catch(() => {});
      lastDropRef.current = settled;
      try {
        await drop;
      } finally {
        if (lastDropRef.current === settled) lastDropRef.current = null;
      }
    },
    [addDroppedFiles, isEditable],
  );

  return {
    dragOverSlot,
    dropZone,
    handleDragLeave,
    handleDragOver,
    handleDrop,
  };
}

/** The first free slot from `from` on, wrapping round, or -1 */
function firstFreeSlot(occupied: Set<number>, from: number): number {
  for (let i = 0; i < 12; i++) {
    const candidate = (from + i) % 12;
    if (!occupied.has(candidate)) return candidate;
  }
  return -1;
}

/** The voice's filled slots, from the kit's sample rows */
function slotsInStore(rows: Sample[], voice: number): Set<number> {
  return new Set(
    rows.filter((r) => r.voice_number === voice).map((r) => r.slot_number),
  );
}

/** The filled slots, as the panel shows them */
function slotsShown(samples: string[]): Set<number> {
  return new Set(samples.flatMap((sample, i) => (sample ? [i] : [])));
}

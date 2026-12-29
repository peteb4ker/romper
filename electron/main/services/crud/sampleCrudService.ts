import type { DbResult, NewSample, Sample } from "@romper/shared/db/schema.js";
import type { VoiceSnapshot } from "@romper/shared/undoTypes.js";

import { getErrorMessage } from "@romper/shared/errorUtils.js";
import * as path from "node:path";

import {
  addSampleTx,
  flagKitModified,
  requireEditableKitTx,
  requireNoSamplesOnLinkedPartnerTx,
  restoreVoicesTx,
  withDbTransaction,
} from "../../db/romperDbCoreORM.js";
import { ServicePathManager } from "../../utils/fileSystemUtils.js";
import { sampleBatchOperationsService } from "../sampleBatchOperations.js";
import { sampleValidationService } from "../sampleValidation.js";

/**
 * Service for sample CRUD (Create, Read, Update, Delete) operations
 * Handles adding, deleting, and moving samples between slots
 */
export class SampleCrudService {
  /**
   * Add a sample to a specific voice slot
   */
  addSampleToSlot(
    inMemorySettings: Record<string, unknown>,
    kitName: string,
    voiceNumber: number,
    slotNumber: number,
    filePath: string,
  ): DbResult<{ sampleId: number }> {
    const localStorePath = this.getLocalStorePath(inMemorySettings);
    if (!localStorePath) {
      return { error: "No local store path configured", success: false };
    }

    const dbPath = this.getDbPath(localStorePath);

    // Validate voice and slot
    const voiceSlotValidation = sampleValidationService.validateVoiceAndSlot(
      voiceNumber,
      slotNumber,
    );
    if (!voiceSlotValidation.isValid) {
      return { error: voiceSlotValidation.error, success: false };
    }

    const linkValidation =
      sampleValidationService.validateVoiceNotLinkedPartner(
        dbPath,
        kitName,
        voiceNumber,
      );
    if (!linkValidation.isValid) {
      return { error: linkValidation.error, success: false };
    }

    // Validate file
    const fileValidation = sampleValidationService.validateSampleFile(filePath);
    if (!fileValidation.isValid) {
      return { error: fileValidation.error, success: false };
    }

    try {
      // Create sample record
      const filename = path.basename(filePath);

      // Stereo is a voice configuration, not a sample property.
      // The voice's stereo_mode determines stereo behavior at sync time.
      const sampleRecord: NewSample = {
        filename,
        kit_name: kitName,
        slot_number: slotNumber, // ZERO-BASED: 0-11 (UI shows 1-12, DB stores 0-11)
        source_path: filePath,
        voice_number: voiceNumber,
        // The header validation just read, as a scan would store it
        ...fileValidation.metadata,
      };

      // The row and the kit's modified flag commit together, and
      // only to an editable kit (#572)
      return withDbTransaction(dbPath, (db) => {
        requireEditableKitTx(db, kitName);
        const added = addSampleTx(db, sampleRecord);
        flagKitModified(db, kitName);
        return added;
      });
    } catch (error) {
      return {
        error: `Failed to add sample: ${getErrorMessage(error)}`,
        success: false,
      };
    }
  }

  /**
   * Delete a sample from a specific voice slot with automatic contiguity maintenance
   */
  deleteSampleFromSlot(
    inMemorySettings: Record<string, unknown>,
    kitName: string,
    voiceNumber: number,
    slotNumber: number,
  ): DbResult<{ affectedSamples: Sample[]; deletedSamples: Sample[] }> {
    return sampleBatchOperationsService.deleteSampleFromSlot(
      inMemorySettings,
      kitName,
      voiceNumber,
      slotNumber,
    );
  }

  /**
   * Move a sample from one slot to another with contiguity maintenance
   * Task 22.2: Cross-voice sample movement within same kit
   */
  moveSampleInKit(
    inMemorySettings: Record<string, unknown>,
    kitName: string,
    fromVoice: number,
    fromSlot: number,
    toVoice: number,
    toSlot: number,
    mode: "insert",
  ): DbResult<{
    affectedSamples: ({ original_slot_number: number } & Sample)[];
    movedSample: Sample;
  }> {
    return sampleBatchOperationsService.moveSampleInKit(
      inMemorySettings,
      kitName,
      fromVoice,
      fromSlot,
      toVoice,
      toSlot,
      mode,
    );
  }

  /**
   * Put a kit's voices back as an undo snapshot had them, in one
   * transaction. Undo changes the kit's samples, so a kit made
   * read-only since the edit keeps them (#572). A voice that has become the
   * right-hand side of a linked stereo pair gets no samples back (#888).
   */
  restoreVoices(
    inMemorySettings: Record<string, unknown>,
    kitName: string,
    voices: VoiceSnapshot[],
  ): DbResult<void> {
    const localStorePath = this.getLocalStorePath(inMemorySettings);
    if (!localStorePath) {
      return { error: "No local store path configured", success: false };
    }
    return withDbTransaction(this.getDbPath(localStorePath), (db) => {
      requireEditableKitTx(db, kitName);
      restoreVoicesTx(db, kitName, voices);
      requireNoSamplesOnLinkedPartnerTx(db, kitName, voices);
    });
  }

  private getDbPath(localStorePath: string): string {
    return ServicePathManager.getDbPath(localStorePath);
  }

  private getLocalStorePath(
    inMemorySettings: Record<string, unknown>,
  ): null | string {
    return ServicePathManager.getLocalStorePath(inMemorySettings);
  }
}

// Export singleton instance
export const sampleCrudService = new SampleCrudService();

import type { DbResult, NewSample, Sample } from "@romper/shared/db/schema.js";
import type { VoiceSnapshot } from "@romper/shared/undoTypes.js";

import * as schema from "@romper/shared/db/schema.js";
import {
  columnsOfEdit,
  editOfSample,
  type SampleEditChange,
  type SampleEditColumns,
  sampleEditError,
} from "@romper/shared/sampleEdit.js";
import { describeLinkedPartnerRefusal } from "@romper/shared/stereoLinkRules.js";
import { and, eq, sql, type SQL } from "drizzle-orm";
import * as path from "node:path";

import type { SampleHeaderRead } from "./wavMetadataFields.js";

import {
  type RomperDb,
  withDb,
  withDbTransaction,
} from "../utils/dbUtilities.js";
import { requireEditableKitTx } from "./kitEditableGuard.js";
import { flagKitModified } from "./kitSyncOperations.js";
import { performVoiceReindexing } from "./sampleManagementOps.js";

const { kits, samples, voices } = schema;

/** What the user set about how a sample sounds */
type SampleSound = Pick<Sample, "gain_db"> & SampleEditColumns;

/**
 * Add a sample to the database
 */
export function addSample(
  dbDir: string,
  sample: NewSample,
): DbResult<{ sampleId: number }> {
  return withDb(dbDir, (db) => addSampleTx(db, sample));
}

/** Insert a sample row on the caller's handle */
export function addSampleTx(
  db: RomperDb,
  sample: NewSample,
): { sampleId: number } {
  const result = db.insert(samples).values(sample).run();
  return { sampleId: result.lastInsertRowid as number };
}

/**
 * Helper function to build delete conditions for samples
 */
export function buildDeleteConditions(
  kitName: string,
  filter?: { slotNumber?: number; voiceNumber?: number },
): SQL {
  const conditions = [eq(samples.kit_name, kitName)];

  if (filter?.voiceNumber !== undefined) {
    conditions.push(eq(samples.voice_number, filter.voiceNumber));
  }

  if (filter?.slotNumber !== undefined) {
    // Database stores 0-11 slot indices directly
    conditions.push(eq(samples.slot_number, filter.slotNumber));
  }

  if (conditions.length === 0) {
    throw new Error("No conditions provided to buildDeleteConditions");
  }

  if (conditions.length === 1) {
    return conditions[0];
  }

  const result = and(...conditions);
  if (!result) {
    throw new Error("Failed to combine conditions with AND operator");
  }

  return result;
}

/**
 * Delete samples and close the gaps they leave in their voices, in one
 * transaction
 */
export function deleteSamples(
  dbDir: string,
  kitName: string,
  filter?: { slotNumber?: number; voiceNumber?: number },
): DbResult<{ affectedSamples: Sample[]; deletedSamples: Sample[] }> {
  return withDbTransaction(dbDir, (db) => deleteSamplesTx(db, kitName, filter));
}

/** Delete samples and reindex their voices, on the caller's transaction */
export function deleteSamplesTx(
  db: RomperDb,
  kitName: string,
  filter?: { slotNumber?: number; voiceNumber?: number },
): { affectedSamples: Sample[]; deletedSamples: Sample[] } {
  const { deletedSamples } = deleteSamplesWithoutReindexingTx(
    db,
    kitName,
    filter,
  );
  const affectedSamples = performVoiceReindexing(db, kitName, deletedSamples);
  return { affectedSamples, deletedSamples };
}

/** Delete samples, leaving their slots empty, on the caller's handle */
export function deleteSamplesWithoutReindexingTx(
  db: RomperDb,
  kitName: string,
  filter?: { slotNumber?: number; voiceNumber?: number },
): { deletedSamples: Sample[] } {
  const whereCondition = buildDeleteConditions(kitName, filter);
  const deletedSamples = getSamplesToDelete(db, whereCondition);
  db.delete(samples).where(whereCondition).run();
  rememberRemovedFilesTx(db, kitName, deletedSamples);
  return { deletedSamples };
}

/**
 * Get all samples for a specific kit
 */
export function getKitSamples(
  dbDir: string,
  kitName: string,
): DbResult<Sample[]> {
  return withDb(dbDir, (db) => {
    return db.select().from(samples).where(eq(samples.kit_name, kitName)).all();
  });
}

/**
 * Helper function to get samples to delete
 */
export function getSamplesToDelete(
  db: RomperDb,
  whereCondition: SQL,
): Sample[] {
  return db.select().from(samples).where(whereCondition).all();
}

/**
 * Record the headers a write's planning read, so the next one doesn't read
 * them again. Each row is updated only if it still points at the file that
 * was read (#812). One statement, prepared once: an older library has every
 * sample to record the first time. On the caller's transaction.
 */
export function recordSampleHeadersTx(
  db: RomperDb,
  reads: readonly SampleHeaderRead[],
): void {
  const update = db
    .update(samples)
    .set({
      source_mtime_ms: sql`${sql.placeholder("source_mtime_ms")}`,
      source_size: sql`${sql.placeholder("source_size")}`,
      source_status: sql`${sql.placeholder("source_status")}`,
      wav_bit_depth: sql`${sql.placeholder("wav_bit_depth")}`,
      wav_bitrate: sql`${sql.placeholder("wav_bitrate")}`,
      wav_channels: sql`${sql.placeholder("wav_channels")}`,
      wav_format_tag: sql`${sql.placeholder("wav_format_tag")}`,
      wav_frames: sql`${sql.placeholder("wav_frames")}`,
      wav_sample_rate: sql`${sql.placeholder("wav_sample_rate")}`,
    })
    .where(
      and(
        eq(samples.id, sql.placeholder("id")),
        eq(samples.source_path, sql.placeholder("sourcePath")),
      ),
    )
    .prepare();
  for (const { fields, id, sourcePath } of reads) {
    update.run({ ...fields, id, sourcePath });
  }
}

/**
 * Undo and redo's guard (#888): throw, so the transaction rolls back, when
 * the snapshot would leave samples on the right-hand voice of a linked
 * stereo pair. Linking isn't an undo entry, so an older snapshot can name
 * a voice that has since become the hidden side of a pair. A restore that
 * leaves that voice empty is fine. Run it after `restoreVoicesTx`, on the
 * restored rows.
 */
export function requireNoSamplesOnLinkedPartnerTx(
  db: RomperDb,
  kitName: string,
  restored: VoiceSnapshot[],
): void {
  const linked = new Set(
    db
      .select({ voice_number: voices.voice_number })
      .from(voices)
      .where(and(eq(voices.kit_name, kitName), eq(voices.stereo_mode, true)))
      .all()
      .map((row) => row.voice_number),
  );
  for (const { samples: rows, voice } of restored) {
    if (rows.length > 0 && linked.has(voice - 1)) {
      throw new Error(describeLinkedPartnerRefusal(voice));
    }
  }
}

/**
 * Put voices back exactly as a snapshot had them, on the caller's
 * transaction: each voice's current rows are deleted and the
 * snapshot's rows inserted with their slots, gain and WAV details, and the
 * kit is flagged modified. Undo uses it, so a restore is one unit of work
 * instead of a delete and an add per sample. A sample that is still on one
 * of the voices keeps the gain, trim and tuning it has now: a gain isn't an
 * undo entry, and a trim or tuning is one of its own, so undoing another
 * edit mustn't take them back. Throws on a missing kit, a voice outside
 * 1-4, a slot outside 0-11 or a slot used twice.
 */
export function restoreVoicesTx(
  db: RomperDb,
  kitName: string,
  voices: VoiceSnapshot[],
): void {
  const kit = db
    .select({ name: kits.name })
    .from(kits)
    .where(eq(kits.name, kitName))
    .get();
  if (!kit) throw new Error(`Kit '${kitName}' not found`);

  const currentSound = readCurrentSounds(db, kitName, voices);
  for (const { samples: rows, voice } of voices) {
    if (!Number.isInteger(voice) || voice < 1 || voice > 4) {
      throw new Error(`Invalid voice ${voice}`);
    }
    const slots = new Set(rows.map((row) => row.slot_number));
    if (slots.size !== rows.length || !rows.every(isRestorableRow)) {
      throw new Error(`Invalid samples for voice ${voice}`);
    }

    db.delete(samples)
      .where(
        and(eq(samples.kit_name, kitName), eq(samples.voice_number, voice)),
      )
      .run();
    if (rows.length > 0) {
      db.insert(samples)
        .values(
          rows.map((row) => ({
            ...soundOf(row),
            ...currentSound(voice, row.source_path),
            filename: row.filename,
            kit_name: kitName,
            slot_number: row.slot_number,
            source_mtime_ms: row.source_mtime_ms ?? null,
            source_path: row.source_path,
            source_size: row.source_size ?? null,
            source_status: row.source_status ?? null,
            voice_number: voice,
            wav_bit_depth: row.wav_bit_depth,
            wav_bitrate: row.wav_bitrate,
            wav_channels: row.wav_channels,
            wav_format_tag: row.wav_format_tag ?? null,
            wav_frames: row.wav_frames ?? null,
            wav_sample_rate: row.wav_sample_rate,
          })),
        )
        .run();
    }
  }
  flagKitModified(db, kitName);
}

/**
 * Save samples' trims and tunings, all or none. They're made when the kit is
 * written, so the kit is marked modified in the same transaction, and only
 * an editable kit's samples change.
 */
export function updateSampleEdits(
  dbDir: string,
  kitName: string,
  changes: SampleEditChange[],
): DbResult<void> {
  return withDbTransaction(dbDir, (db) => {
    requireEditableKitTx(db, kitName);
    for (const { edit, slotNumber, voiceNumber } of changes) {
      const result = db
        .update(samples)
        .set(columnsOfEdit(edit))
        .where(
          and(
            eq(samples.kit_name, kitName),
            eq(samples.voice_number, voiceNumber),
            eq(samples.slot_number, slotNumber),
          ),
        )
        .run();
      if (result.changes === 0) {
        throw new Error(
          `Sample not found: kit=${kitName}, voice=${voiceNumber}, slot=${slotNumber}`,
        );
      }
    }
    flagKitModified(db, kitName);
  });
}

/**
 * Update per-sample gain (dB trim). Gain is applied when the sample is
 * written, so the kit is marked modified in the same transaction,
 * and only an editable kit's gain changes (#572).
 */
export function updateSampleGain(
  dbDir: string,
  kitName: string,
  voiceNumber: number,
  slotNumber: number,
  gainDb: number,
): DbResult<void> {
  return withDbTransaction(dbDir, (db) => {
    requireEditableKitTx(db, kitName);
    const result = db
      .update(samples)
      .set({ gain_db: gainDb })
      .where(
        and(
          eq(samples.kit_name, kitName),
          eq(samples.voice_number, voiceNumber),
          eq(samples.slot_number, slotNumber),
        ),
      )
      .run();

    if (result.changes === 0) {
      throw new Error(
        `Sample not found: kit=${kitName}, voice=${voiceNumber}, slot=${slotNumber}`,
      );
    }
    flagKitModified(db, kitName);
  });
}

/**
 * Update sample WAV metadata
 */
export function updateSampleMetadata(
  dbDir: string,
  sampleId: number,
  updates: Partial<Sample>,
): DbResult<void> {
  return withDb(dbDir, (db) => {
    const updateData: Partial<Sample> = {};

    // Only include metadata fields that exist in the Sample schema
    if (updates.filename !== undefined) updateData.filename = updates.filename;
    if (updates.source_path !== undefined)
      updateData.source_path = updates.source_path;

    // Handle WAV metadata fields that actually exist in the schema
    if (updates.wav_bit_depth !== undefined)
      updateData.wav_bit_depth = updates.wav_bit_depth;
    if (updates.wav_bitrate !== undefined)
      updateData.wav_bitrate = updates.wav_bitrate;
    if (updates.wav_channels !== undefined)
      updateData.wav_channels = updates.wav_channels;
    if (updates.wav_format_tag !== undefined)
      updateData.wav_format_tag = updates.wav_format_tag;
    if (updates.wav_sample_rate !== undefined)
      updateData.wav_sample_rate = updates.wav_sample_rate;
    if (updates.gain_db !== undefined) updateData.gain_db = updates.gain_db;

    if (Object.keys(updateData).length === 0) {
      return; // Nothing to update
    }

    const result = db
      .update(samples)
      .set(updateData)
      .where(eq(samples.id, sampleId))
      .run();

    if (result.changes === 0) {
      throw new Error(`Sample with ID ${sampleId} not found`);
    }
  });
}

/**
 * Record what reading a sample's file found (#537): its source status,
 * and its WAV details when it could be read. On the caller's transaction.
 *
 * With `checkedPath`, the row is updated only if it still points at the
 * file that was checked, so a result that arrives after an edit moved the
 * row to another file can't land on it (#812). Returns whether a row was
 * updated.
 */
export function updateSampleSourceStatusTx(
  db: RomperDb,
  sampleId: number,
  fields: Partial<
    Pick<
      Sample,
      | "source_mtime_ms"
      | "source_size"
      | "source_status"
      | "wav_bit_depth"
      | "wav_bitrate"
      | "wav_channels"
      | "wav_format_tag"
      | "wav_frames"
      | "wav_sample_rate"
    >
  >,
  checkedPath?: string,
): boolean {
  const row =
    checkedPath === undefined
      ? eq(samples.id, sampleId)
      : and(eq(samples.id, sampleId), eq(samples.source_path, checkedPath));
  return db.update(samples).set(fields).where(row).run().changes > 0;
}

function isRestorableRow(row: VoiceSnapshot["samples"][number]): boolean {
  const optionalInt = (v: unknown) => v === null || Number.isInteger(v);
  return (
    typeof row?.filename === "string" &&
    typeof row.source_path === "string" &&
    Number.isInteger(row.slot_number) &&
    row.slot_number >= 0 &&
    row.slot_number <= 11 &&
    Number.isFinite(row.gain_db) &&
    sampleEditError(editOfSample(row)) === null &&
    (row.source_status == null ||
      ["missing", "readable", "unreadable"].includes(row.source_status)) &&
    // Nor do those made before #793 have the file's size and mtime
    (row.source_mtime_ms === undefined || optionalInt(row.source_mtime_ms)) &&
    (row.source_size === undefined || optionalInt(row.source_size)) &&
    optionalInt(row.wav_bit_depth) &&
    optionalInt(row.wav_bitrate) &&
    optionalInt(row.wav_channels) &&
    // Undo entries made before #576 don't have it
    (row.wav_format_tag === undefined || optionalInt(row.wav_format_tag)) &&
    // Nor do those made before it was stored have the length
    (row.wav_frames === undefined || optionalInt(row.wav_frames)) &&
    optionalInt(row.wav_sample_rate)
  );
}

/**
 * Looks up the gain, trim and tuning a sample has now on the voices about
 * to be restored: on the same voice, or else on the other one a move took
 * it to.
 */
function readCurrentSounds(
  db: RomperDb,
  kitName: string,
  restored: VoiceSnapshot[],
): (voice: number, sourcePath: string) => SampleSound | undefined {
  const current = db
    .select({
      gain_db: samples.gain_db,
      source_path: samples.source_path,
      trim_end_frames: samples.trim_end_frames,
      trim_start_frames: samples.trim_start_frames,
      tune_cents: samples.tune_cents,
      tune_key: samples.tune_key,
      voice_number: samples.voice_number,
    })
    .from(samples)
    .where(eq(samples.kit_name, kitName))
    .all()
    .filter((row) => restored.some(({ voice }) => voice === row.voice_number));
  return (voice, sourcePath) => {
    const same = current.filter((row) => row.source_path === sourcePath);
    const row = same.find((r) => r.voice_number === voice) ?? same[0];
    return row && soundOf(row);
  };
}

/**
 * Note which of the deleted samples' files are in the kit's own folder. The
 * files stay there, so a scan of the kit once it's locked again would
 * otherwise take them for new ones and bring the samples back.
 */
function rememberRemovedFilesTx(
  db: RomperDb,
  kitName: string,
  deleted: Pick<Sample, "source_path">[],
): void {
  const files = deleted
    .map(({ source_path }) => source_path)
    .filter((file) => path.basename(path.dirname(file)) === kitName)
    .map((file) => path.basename(file));
  for (const file of files) {
    // One statement a file, with nothing read first
    db.update(kits)
      .set({
        removed_files: sql`json_insert(coalesce(${kits.removed_files}, '[]'), '$[#]', ${file})`,
      })
      .where(
        and(
          eq(kits.name, kitName),
          sql`not exists (select 1 from json_each(${kits.removed_files}) where value = ${file})`,
        ),
      )
      .run();
  }
}

/** A row's gain, trim and tuning; rows from before the last two have none */
function soundOf(
  row: Partial<SampleEditColumns> & Pick<Sample, "gain_db">,
): SampleSound {
  return { ...columnsOfEdit(editOfSample(row)), gain_db: row.gain_db };
}

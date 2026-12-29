import type { FormatValidationResult, SampleAudio } from "./audioTypes.js";
import type {
  Bank,
  DbResult,
  KitEdit,
  KitScanResult,
  KitWithRelations,
  LocalStoreValidationDetailedResult,
  Sample,
} from "./db/schema.js";
import type { RampleKitSaveView } from "./rampleKitSaveView.js";
import type { RampleSaveBackupResult } from "./rampleSave.js";
import type { SampleEditChange } from "./sampleEdit.js";
import type { SequenceId, SequenceOrder } from "./sequenceTypes.js";
import type { SliceStep, VoiceSliceSettings } from "./sliceTypes.js";
import type { WriteStereoSummary } from "./stereoLinkRules.js";
import type { SequenceSnapshot, VoiceSnapshot } from "./undoTypes.js";

/** Why the factory-samples install failed, sent over "archive-error" */
export interface ArchiveError {
  message?: string;
}

/**
 * A factory-samples download or extraction progress event, sent over the
 * "archive-progress" channel. `percent` is null while the size is unknown.
 */
export interface ArchiveProgress {
  file?: string;
  percent: null | number;
  phase: string;
}

/**
 * THE canonical contract for the preload bridge (window.electronAPI).
 *
 * Single source of truth, enforced on every side (#472):
 * - the preload implements it via `satisfies ElectronAPI`, so a missing or
 *   drifted method is a COMPILE ERROR in the preload build;
 * - the channels behind it (shared/ipcChannels.ts) are derived from it, and
 *   main registers each handler through that map (electron/main/ipcHandle.ts),
 *   so a handler whose arguments or result drift fails typecheck;
 * - the renderer's global declaration (app/renderer/electron.d.ts) imports
 *   this same type, so call sites see exactly what the preload exposes;
 * - the renderer tests' mock (tests/mocks/electron/electronAPI.ts) is
 *   checked against it too.
 *
 * A member that resolves with a result reports a failure the caller can act
 * on in it (`success: false` with `error`, or its own field such as
 * `isValid`), rather than rejecting.
 *
 * Every member is required: an optional member turns missing wiring into a
 * silent no-op at `?.` call sites — the bug class behind the dead About
 * links, the phantom playback API, and three orphaned IPC channels.
 * tests/unit/ipcChannelParity.test.ts guards that every channel is both
 * invoked and handled.
 */
export interface ElectronAPI {
  addSampleToSlot: (
    kitName: string,
    voiceNumber: number,
    slotNumber: number,
    filePath: string,
  ) => Promise<DbResult<{ sampleId: number } & SampleEditKit>>;
  /** Stop the setup download or extraction in progress */
  /**
   * Stop the search `findMissingFiles` is running, if any (#823). The
   * search then resolves with `cancelled`.
   */
  cancelFindMissingFiles: () => Promise<void>;
  /** Stop the write in progress after the file being written */
  cancelKitSync: () => Promise<void>;
  cancelSetup: () => Promise<{ success: boolean }>;
  checkDiskSpace: (
    targetPath: string,
    requiredBytes: number,
  ) => Promise<{
    availableBytes: number;
    error?: string;
    requiredBytes: number;
    sufficient: boolean;
  }>;
  /**
   * Whether setup can't use the folder, and why: it holds a library or kits
   * already, or it's on the card (`cardPath`) the kits come from. What a
   * setup that was killed left there is removed first.
   */
  checkExistingLocalStore: (
    targetPath: string,
    cardPath?: string,
  ) => Promise<{ error?: string; exists: boolean }>;
  /**
   * Check the files of a kit's samples that aren't known to be readable
   * (status unknown, missing or unreadable), in one batch, and record what
   * was found (#537). `changed` counts samples whose status or WAV details
   * changed. The kit editor calls it once when a kit opens.
   */
  checkKitSampleFiles: (
    kitName: string,
  ) => Promise<DbResult<{ changed: number; checked: number }>>;
  checkPathWritable: (
    targetPath: string,
  ) => Promise<{ error?: string; writable: boolean }>;
  // Moves aside a .romperdb that setup created this session; refuses others
  cleanupPartialInit: (
    targetPath: string,
  ) => Promise<{ error?: string; movedTo?: string; removed: boolean }>;
  closeApp: () => Promise<void>;
  copyDir: (
    src: string,
    dest: string,
  ) => Promise<{ error?: string; success: boolean }>;
  /** Resolves to the new kit, samples and all, when it can be read back (#452) */
  copyKit: (
    sourceKit: string,
    destKit: string,
  ) => Promise<DbResult<KitWithRelations>>;
  /** Resolves to the new kit, when it can be read back (#452) */
  createKit: (kitSlot: string) => Promise<DbResult<KitWithRelations>>;
  /**
   * Setup-wizard channels (createRomperDb, setupImportKit,
   * setupImportBankNames) name the
   * new store's `.romperdb` folder because it isn't configured yet; main
   * rejects any folder outside the roots it has granted.
   */
  createRomperDb: (dbDir: string) => Promise<RomperDbResult>;
  deleteKit: (kitName: string) => Promise<DbResult>;
  deleteSampleFromSlot: (
    kitName: string,
    voiceNumber: number,
    slotNumber: number,
  ) => Promise<
    DbResult<
      { affectedSamples: Sample[]; deletedSamples: Sample[] } & SampleEditKit
    >
  >;
  /** Stop saying the kit's loop conditions didn't fit A and B exactly */
  dismissSequenceNote: (kitName: string) => Promise<DbResult<KitEdit>>;
  /**
   * Installs the Squarp factory samples; main owns the archive URL.
   * `retryable` is set only when downloading again could succeed.
   */
  downloadAndExtractArchive: (
    destDir: string,
    onProgress?: (progress: ArchiveProgress) => void,
    onError?: (error: ArchiveError) => void,
  ) => Promise<{ cancelled?: boolean; retryable?: boolean } & DbResult>;
  ensureDir: (dir: string) => Promise<{ error?: string; success: boolean }>;
  /**
   * The store setup built at `targetPath` is complete, so quitting no longer
   * cleans it up, even if saving it as the local store fails (#616)
   */
  /**
   * Look for every kit's missing sample files in one search: as
   * `findMissingFiles`, with the same folder rule and limits. Nothing is
   * put back; each file says which one found is a clear match, if any.
   */
  findAllMissingFiles: (
    folder: string,
  ) => Promise<DbResult<FindAllMissingFilesResult>>;
  /**
   * Look for a kit's missing sample files (#823, stage 6 of
   * docs/developer/store-check.md): in the store's kit folders and in
   * `folder`, which must be one `pickSearchFolder` returned (D1). Main
   * checks each file is still missing first, and leaves out those on a
   * drive that isn't connected (D6). One fs operation at a time, each
   * under the store check's time limit; one search at a time.
   */
  findMissingFiles: (
    kitName: string,
    folder: string,
  ) => Promise<DbResult<FindMissingFilesResult>>;
  finishSetup: (
    targetPath: string,
  ) => Promise<{ error?: string; success: boolean }>;
  generateSyncChangeSummary: (
    sdCardPath?: string,
  ) => Promise<DbResult<SyncChangeSummary>>;
  getAllBanks: () => Promise<DbResult<Bank[]>>;
  getAllSamplesForKit: (kitName: string) => Promise<DbResult<Sample[]>>;
  getKit: (kitName: string) => Promise<DbResult<KitWithRelations>>;
  getKitDeleteSummary: (kitName: string) => Promise<
    DbResult<{
      kitName: string;
      locked: boolean;
      sampleCount: number;
      voiceCount: number;
    }>
  >;
  /**
   * The settings the Rample saved for a kit (`_save/<kit>.rpl`), from the
   * latest copy of the card's `_save` folder in the store (#800). Read-only;
   * the card isn't read.
   */
  getKitRampleSave: (kitName: string) => Promise<DbResult<RampleKitSaveView>>;
  getKits: () => Promise<DbResult<KitWithRelations[]>>;
  getLocalStoreStatus: () => Promise<LocalStoreValidationDetailedResult>;
  /**
   * The slot's audio file, or null for an empty slot. With `knownVersion`
   * (a `SampleAudio.version` from an earlier call), the file isn't read or
   * sent when it's still that version: `bytes` comes back null (#478).
   */
  getSampleAudioBuffer: (
    kitName: string,
    voiceNumber: number,
    slotNumber: number,
    knownVersion?: string,
  ) => Promise<DbResult<null | SampleAudio>>;
  /**
   * What the background store check has found so far (#812). The kit grid
   * calls it once it has loaded: the first call also starts the check.
   */
  getStoreCheckStatus: () => Promise<DbResult<StoreCheckStatus>>;
  getUserHomeDir: () => Promise<string>;
  /** A folder's entries; setup lists the card with it (#724) */
  /** `missing`: the folder isn't there, such as a card that was taken out */
  listFilesInRoot: (
    localStorePath: string,
  ) => Promise<{ missing?: boolean } & DbResult<string[]>>;
  moveSampleBetweenKits: (
    fromKit: string,
    fromVoice: number,
    fromSlot: number,
    toKit: string,
    toVoice: number,
    toSlot: number,
    mode: "insert",
  ) => Promise<
    DbResult<{
      affectedSamples: ({ original_slot_number: number } & Sample)[];
      movedSample: Sample;
    }>
  >;
  moveSampleInKit: (
    kitName: string,
    fromVoice: number,
    fromSlot: number,
    toVoice: number,
    toSlot: number,
  ) => Promise<
    DbResult<
      {
        affectedSamples: Sample[];
        movedSample: Sample;
      } & SampleEditKit
    >
  >;
  /**
   * Call `callback` when main finds the local store's database file missing
   * (deleted or moved while Romper runs, #535). Returns a function that
   * stops listening.
   */
  onLocalStoreDatabaseMissing: (callback: () => void) => () => void;
  /**
   * Call `callback` with the kits whose finding changed in a step of the
   * store check (#812). Returns a function that stops listening.
   */
  onStoreCheckUpdated: (
    callback: (update: StoreCheckUpdate) => void,
  ) => () => void;
  /**
   * Call `callback` with each progress event of the write in progress. It
   * replaces the previous callback; returns a function that stops listening.
   */
  onSyncProgress: (callback: (progress: SyncProgress) => void) => () => void;
  openExternal: (url: string) => Promise<{ error?: string; success: boolean }>;
  /**
   * Ask the user, in a native dialog main shows, for a folder to search
   * for the kit's missing files (#823, D1), or for every kit's when
   * `kitName` is null. It opens at the nearest folder above the first
   * missing file's old place that still exists. Resolves to the folder, or
   * null when the user cancels or nothing is missing.
   */
  pickSearchFolder: (
    kitName: null | string,
  ) => Promise<DbResult<null | string>>;
  readSettings: () => Promise<SettingsData>;
  /**
   * Remove a kit's samples whose files are missing (#822, stage 5 of
   * docs/developer/store-check.md). Main checks each file again first and
   * removes only the rows still missing, never one on a drive that isn't
   * connected (D6), closes the gaps in their voices and flags the kit
   * modified, in one transaction. Allowed on a read-only kit (D5). With
   * `undo`, the voices the removal returned instead: it puts back only the
   * rows it removed, and only while the voices are as it left them.
   */
  removeMissingSamples: (
    kitName: string,
    undo?: VoiceSnapshot[],
  ) => Promise<DbResult<RemoveMissingSamplesResult>>;
  /**
   * Ask main to allow a setup-wizard target folder the user typed. Main
   * confirms it with the user in a native prompt unless it is already inside
   * a folder Romper has been given.
   */
  requestLocalStoreAccess: (
    targetPath: string,
  ) => Promise<{ error?: string; granted: boolean }>;
  rescanKit: (kitName: string) => Promise<DbResult<KitScanResult>>;
  /**
   * Write the given parts of a kit's sequences (steps and slices of A and
   * B), for an edit of several, undo and redo: all of them or none (#570).
   * Null puts B back to unused.
   */
  restoreKitSequence: (
    kitName: string,
    parts: Partial<SequenceSnapshot>,
  ) => Promise<DbResult<void>>;
  restoreKitVoices: (
    kitName: string,
    voices: VoiceSnapshot[],
  ) => Promise<DbResult<void>>;
  /**
   * Put a kit's voices back as an undo snapshot had them: rows, slots,
   * gain and WAV details, in one transaction.
   */
  /**
   * Put a found file back for a missing sample (#823, D2), or undo that.
   * A sample whose old place is in the store gets a copy there, never
   * over an existing file; one outside the store is pointed at the found
   * file. Undo deletes only a copy Romper made that is unchanged, or
   * points the sample back.
   */
  restoreMissingFile: (
    kitName: string,
    request: RestoreMissingFileRequest,
  ) => Promise<DbResult<RestoreMissingFileResult>>;
  selectExistingLocalStore: () => Promise<{
    error: null | string;
    path: null | string;
    success: boolean;
  }>;
  selectLocalStorePath: () => Promise<string | undefined>;
  selectSdCard: () => Promise<null | string>;
  setSetting: (key: SettingsKey, value: unknown) => Promise<void>;
  /**
   * Copy the card's `_save` folder into the store setup is creating, in
   * main (#802, stage 2 of #786). Read-only on the card; a copy that fails
   * comes back as `status: "failed"`, not as an error, so setup carries
   * on. A card that stopped responding is an error, with setup's
   * card-not-responding message, and stops setup.
   */
  setupBackupRampleSave: (
    dbDir: string,
    cardPath: string,
  ) => Promise<DbResult<RampleSaveBackupResult>>;
  /**
   * Import the bank names in `sourcePath`'s name files into the store setup
   * is creating, in main: the card setup is copying from (#564), or the
   * store the factory archive was extracted into (#567).
   */
  setupImportBankNames: (
    dbDir: string,
    sourcePath: string,
  ) => Promise<DbResult<{ importedBanks: number }>>;
  /**
   * Import one kit folder into the store setup is creating, in main: the
   * kit, its samples (12 per voice), WAV metadata and voice names. Files
   * over the limit come back in `skippedFiles`.
   */
  setupImportKit: (
    dbDir: string,
    kitName: string,
  ) => Promise<DbResult<KitScanResult>>;
  showItemInFolder: (path: string) => Promise<void>;
  startKitSync: (options: SyncOptions) => Promise<DbResult<SyncOutcome>>;
  toggleKitFavorite: (
    kitName: string,
  ) => Promise<DbResult<{ isFavorite: boolean }>>;
  updateBank: (
    bankLetter: string,
    updates: { artist?: null | string },
  ) => Promise<DbResult<void>>;
  updateKit: (
    kitName: string,
    updates: KitMetadataUpdates,
  ) => Promise<DbResult>;
  updateKitBpm: (kitName: string, bpm: number) => Promise<DbResult>;
  /** Set the order the kit's sequences A and B play in */
  updateKitSequenceOrder: (
    kitName: string,
    order: SequenceOrder,
  ) => Promise<DbResult<KitEdit>>;
  updateKitSlicerDivision: (
    kitName: string,
    division: number,
  ) => Promise<DbResult<KitEdit>>;
  updateKitSwing: (kitName: string, swing: number) => Promise<DbResult>;
  /**
   * Trim and tune samples: every change is saved, or none is. Undo and redo
   * send the edits from before or after through it too.
   */
  updateSampleEdits: (
    kitName: string,
    changes: SampleEditChange[],
  ) => Promise<DbResult>;
  updateSampleGain: (
    kitName: string,
    voiceNumber: number,
    slotNumber: number,
    gainDb: number,
  ) => Promise<DbResult>;
  updateSliceSteps: (
    kitName: string,
    sliceSteps: (null | SliceStep)[][],
    sequence?: SequenceId,
  ) => Promise<DbResult<KitEdit>>;
  updateStepPattern: (
    kitName: string,
    stepPattern: number[][],
    sequence?: SequenceId,
  ) => Promise<DbResult<KitEdit>>;
  updateVoiceAlias: (
    kitName: string,
    voiceNumber: number,
    voiceAlias: string,
  ) => Promise<DbResult<KitEdit>>;
  updateVoiceSampleMode: (
    kitName: string,
    voiceNumber: number,
    sampleMode: string,
  ) => Promise<DbResult<KitEdit>>;
  updateVoiceSliceSettings: (
    kitName: string,
    voiceNumber: number,
    settings: Partial<VoiceSliceSettings>,
  ) => Promise<DbResult<KitEdit>>;
  updateVoiceStereoMode: (
    kitName: string,
    voiceNumber: number,
    stereoMode: boolean,
  ) => Promise<DbResult<KitEdit>>;
  updateVoiceVolume: (
    kitName: string,
    voiceNumber: number,
    volume: number,
  ) => Promise<DbResult<KitEdit>>;
  validateLocalStoreBasic: (
    localStorePath?: string,
  ) => Promise<LocalStoreValidationDetailedResult>;
  /** Only that the store opens: its database is there, readable and valid */
  validateLocalStoreOpens: (
    localStorePath?: string,
  ) => Promise<LocalStoreValidationDetailedResult>;
  validateSampleFormat: (
    filePath: string,
  ) => Promise<DbResult<FormatValidationResult>>;
}

/**
 * The preload's second bridge (window.electronFileAPI): the path of a file
 * the user dropped, which main then allows reading.
 */
export interface ElectronFileAPI {
  getDroppedFilePath: (file: File) => Promise<string>;
}

/** What `findAllMissingFiles` found, for every kit with missing files */
export interface FindAllMissingFilesResult extends Pick<
  FindMissingFilesResult,
  "cancelled" | "folderName" | "incomplete"
> {
  /** In slot order */
  kits: KitMissingFiles[];
}

/** What `findMissingFiles` found (#823) */
export interface FindMissingFilesResult {
  /** The search was stopped (`cancelFindMissingFiles`, or a newer search) */
  cancelled: boolean;
  /** One entry per missing sample searched for, in voice and slot order */
  files: MissingFileSearch[];
  /** The picked folder's name, as the results name it: "Samples" */
  folderName: string;
  /**
   * Why the search didn't look everywhere: it reached its depth or file
   * limit, or a drive didn't respond. Null when it looked everywhere.
   */
  incomplete: "limit" | "notResponding" | null;
  /**
   * Whether the kit is editable. A read-only kit isn't offered "Use this
   * file" (decided on #823, 2026-11-07); main refuses it there too.
   */
  kitEditable: boolean;
}

// createRomperDb returns a DbResult extended with the created file path
/** A file the search found for a missing sample (#823) */
export interface FoundFile {
  /** Same name, size and header (D3); otherwise only the name matched */
  match: boolean;
  mtimeMs: number;
  path: string;
  size: number;
  /** The folder it is in: from the picked folder's name ("Samples/Drums"), or a kit folder in the store from the kit ("B1") */
  where: string;
}

/**
 * The kit details `updateKit` may change. Main refuses any other field:
 * the rest of a kit has its own channel or belongs to main.
 */
export interface KitMetadataUpdates {
  alias?: null | string;
  editable?: boolean;
}

/** One kit's part of `FindAllMissingFilesResult` */
export interface KitMissingFiles {
  files: ({
    /**
     * The path of the one file found that is clearly the missing one, which
     * can be put back without asking; null when the user has to look
     */
    clearMatch: null | string;
  } & MissingFileSearch)[];
  kitEditable: boolean;
  kitName: string;
}

/** One missing sample and the files the search found for it (#823) */
export interface MissingFileSearch {
  /** Its file's name, as the results name it: "kick.wav" */
  fileName: string;
  /** Matches first, then possible matches */
  found: FoundFile[];
  /** Its old place is in the store: a found file is copied back (D2) */
  inStore: boolean;
  sampleId: number;
}

/** The arguments `moveSampleBetweenKits` sends over its channel, as one object */
export interface MoveSampleBetweenKitsParams {
  fromKit: string;
  fromSlot: number;
  fromVoice: number;
  mode: "insert";
  toKit: string;
  toSlot: number;
  toVoice: number;
}

/** What removing a kit's missing samples did, or its undo (#822) */
export interface RemoveMissingSamplesResult {
  /** The rows removed, or for an undo the rows put back */
  samples: number;
  /**
   * The voices the removal changed, as they were before it: what its undo
   * puts back. Empty when nothing was removed, and for an undo.
   */
  voicesBefore: VoiceSnapshot[];
}

/**
 * What `restoreMissingFile` did, so undo can reverse exactly that (#823):
 * a copy Romper made at the sample's old place in the store, or the sample
 * pointed from its old path to the found file
 */
export type RestoredMissingFile =
  | {
      fileName: string;
      foundPath: string;
      kind: "copy";
      path: string;
      sampleId: number;
    }
  | {
      fileName: string;
      from: string;
      kind: "repoint";
      sampleId: number;
      to: string;
    };

/** Put a found file back, or undo that (#823) */
export type RestoreMissingFileRequest =
  | { foundPath: string; kind: "restore"; sampleId: number }
  | { kind: "undo"; restored: RestoredMissingFile };

/** What `restoreMissingFile` did (#823) */
export interface RestoreMissingFileResult {
  /**
   * For an undo of a copy: the copy has changed since Romper made it, so
   * it was left where it is
   */
  changed: boolean;
  /** For a restore: what was done, for its undo entry */
  restored: null | RestoredMissingFile;
}

export interface RomperDbResult extends DbResult<void> {
  dbPath?: string;
}

/**
 * The environment the preload exposes as window.romperEnv, for end-to-end
 * tests
 */
export interface RomperEnv {
  ROMPER_LOCAL_PATH?: string;
  ROMPER_SDCARD_PATH?: string;
  ROMPER_SQUARP_ARCHIVE_URL?: string;
  ROMPER_TEST_MODE?: string;
}

/**
 * What a sample edit returns besides its own result (#452): the kit as the
 * edit left it, samples and all, so the renderer shows it instead of
 * reading it again; and for an edit undo can put back, the edited voices'
 * rows as they were before it, so the renderer doesn't read them first.
 * Either is left out if it can't be read.
 */
export interface SampleEditKit {
  kit?: KitWithRelations;
  voicesBefore?: VoiceSnapshot[];
}

export interface SettingsData {
  confirmDestructiveActions?: boolean;
  keepBeat?: boolean;
  localStorePath?: null | string;
  sdCardPath?: null | string;
  theme?: string;
  themeMode?: "dark" | "light" | "system";
  /** The key samples are tuned to by default, a NoteName */
  tuningKey?: string;
}

export type SettingsKey = keyof SettingsData;

/** How many of a kit's samples are on a drive that isn't connected (#824) */
export interface StoreCheckDriveSamples {
  samples: number;
  /** The drive's mount point or root, as the store check names it */
  volume: string;
}

/**
 * What the store check found about one kit (#812, #820): rows whose file is
 * missing, rows whose file can't be read, and whether that quarantines the
 * kit; and, for a read-only kit only, the folder side: voice-prefixed WAVs
 * in its folder that no row points at (`untracked`, file names), its folder
 * being gone (`folderMissing`), and drives that weren't connected or didn't
 * respond when its folder was listed (`unavailableVolumes`). The folder
 * side is in memory only and is rebuilt on every pass. Since #824 the
 * file side also says which rows are on a drive that isn't connected
 * (`notConnected`, D6) and which drives didn't respond (`notResponding`).
 */
export interface StoreCheckKitFinding {
  folderMissing: boolean;
  kitName: string;
  /**
   * Rows whose file is missing. Rows on a drive that isn't connected are in
   * `notConnected` instead (D6), never here.
   */
  missing: number;
  /** Rows whose file was missing on a drive that isn't connected (#824) */
  notConnected: StoreCheckDriveSamples[];
  /** Drives that didn't respond, so some of the kit's samples weren't checked (#824) */
  notResponding: string[];
  quarantined: boolean;
  unavailableVolumes: string[];
  unreadable: number;
  untracked: string[];
}

/** Where the store check is */
export type StoreCheckState = "idle" | "paused" | "running";

/** The store check so far; `kits` lists only kits with a finding */
export interface StoreCheckStatus {
  kits: StoreCheckKitFinding[];
  lastCompletedAt: null | number;
  state: StoreCheckState;
}

/**
 * Sent over the "store-check-updated" channel: the kits whose finding
 * changed in a step, a kit that's now clean included with zero counts
 */
export interface StoreCheckUpdate {
  kits: StoreCheckKitFinding[];
  state: StoreCheckState;
}

export interface SyncBankSummary {
  bank: string;
  fileCount: number;
  hasConversions: boolean;
  kitCount: number;
}

export interface SyncChangeSummary {
  banks: SyncBankSummary[];
  /**
   * Files the write re-encodes, by why (#576): their format (including a
   * mixdown to mono), or only to apply their gain
   */
  conversions: { edit: number; format: number; gain: number };
  /** Files that will be written to the card */
  fileCount: number;
  kitCount: number;
  /**
   * Rample content on the card that sync will delete because the store no
   * longer has it (paths relative to the card). Empty without a card path.
   */
  removals: string[];
  /**
   * Stereo pairs linked automatically, mixdowns, and quarantined kits,
   * which aren't written and whose copy on the card is kept (#537)
   */
  stereo: WriteStereoSummary;
  /**
   * The folder has other things in it and nothing that says it's a Rample
   * card, so the write needs `SyncOptions.confirmedTarget` (#897)
   */
  targetNeedsConfirmation?: boolean;
  /** Why the write would refuse this folder, such as the home folder */
  targetProblem?: string;
  /**
   * Samples that can't be written: the file is missing or can't be read,
   * or writing would put a file on the card that a sample uses at risk
   * (#885)
   */
  validationErrors: SyncValidationError[];
  warnings: string[];
}

/** A file a write couldn't convert or copy, in a progress event */
export interface SyncErrorDetails {
  canRetry: boolean;
  error: string;
  fileName: string;
  kitName?: string;
  operation: "convert" | "copy";
}

export interface SyncOptions {
  /**
   * Compare every file with the card's copy, including the ones that look
   * unchanged since the last write, which are otherwise left alone unread.
   * Finds card files that went bad without their size or time changing.
   */
  checkEveryFile?: boolean;
  /**
   * Confirms the user chose to write to a folder that doesn't look like a
   * Rample card (the summary's targetNeedsConfirmation, #897)
   */
  confirmedTarget?: boolean;
  /**
   * The summary's removals, as the user saw them (#884). The write removes
   * nothing else, and refuses to start when the card holds more to remove.
   * Without it, nothing was reviewed.
   */
  reviewedRemovals?: string[];
  sdCardPath: string;
  /**
   * Confirms the user chose to write everything except the samples listed
   * in the summary's validationErrors. Without it, sync refuses to start
   * while any sample would be skipped.
   */
  skipInvalidFiles?: boolean;
}

export interface SyncOutcome {
  /**
   * The user cancelled: writing stopped after the file in progress, and
   * nothing was removed from the card or marked as synced. Cancel during
   * the removal of what the store no longer has stops after the entry in
   * progress (#653); the next write removes the rest.
   */
  cancelled: boolean;
  /**
   * The copy of the card's `_save` folder taken before the write (#802,
   * stage 2 of #786). A copy that failed didn't stop the write, and the
   * write panel says so when it finishes; a card that stopped responding
   * during the copy fails the write instead.
   */
  rampleSaveBackup?: RampleSaveBackupResult;
  /** Samples that were not written because they failed validation */
  skippedFiles: SyncValidationError[];
  syncedFiles: number;
  warnings: string[];
}

/**
 * A progress event of the write in progress, sent over the "sync-progress"
 * channel (syncProgressManager in main)
 */
export interface SyncProgress {
  currentFile: string;
  /** 0 when the current file starts, 100 when it's written */
  currentFileProgress?: number;
  currentKitName?: string;
  /** Milliseconds since the write started */
  elapsedTime: number;
  errorDetails?: SyncErrorDetails;
  /** Seconds, from the files written so far */
  estimatedTimeRemaining: number;
  filesCompleted: number;
  /**
   * While status is "removing": entries removed from the card so far, of
   * those the store no longer has (#653)
   */
  removal?: { completed: number; total: number };
  status:
    | "completed"
    | "converting"
    | "copying"
    | "error"
    | "finalizing"
    | "removing";
  totalFiles: number;
}

export interface SyncValidationError {
  error: string;
  filename: string;
  kitName?: string;
  sourcePath: string;
  type: "access_denied" | "invalid_format" | "missing_file" | "other";
  /**
   * The file is there but its WAV can't be read: the kit is quarantined
   * rather than written without it (#537 rule 4)
   */
  unreadable?: boolean;
}

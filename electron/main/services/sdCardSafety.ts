import {
  BANK_NAME_FILE_PATTERN,
  cardNameKey,
  DEVICE_SAVE_FOLDER,
  isDeviceSaveFolderName,
  kitNameOfCardFolder,
  voiceOfCardFile,
} from "@romper/shared/rampleCardLayout.js";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { setImmediate as yieldToEventLoop } from "node:timers/promises";

import {
  CARD_NOT_RESPONDING_SETUP_MESSAGE,
  CARD_REMOVED_SETUP_MESSAGE,
  CardNotRespondingError,
  CardRemovedError,
  withCardWatchdog,
} from "./cardWatchdog.js";

/**
 * What a sync leaves on the card: for each kit folder the file names it
 * should hold, and the bank name files at the root.
 */
export interface CardContents {
  bankFiles: Iterable<string>;
  /**
   * Kits whose folder on the card is left exactly as it is: quarantined
   * kits, which aren't written (#537 rule 4). Nothing in them is stale.
   */
  keepKits?: Iterable<string>;
  kits: ReadonlyMap<string, Iterable<string>>;
  /**
   * Files on the card that the store's samples play from, as
   * {@link cardPathKey}s (#885). They're never stale, and neither is a
   * folder that holds one.
   */
  sourceFiles?: Iterable<string>;
}

export interface RemoveCardEntriesOptions {
  /**
   * Called after each entry is removed, with the count so far and the
   * number it will remove (refused entries aren't counted)
   */
  onRemoved?: (removed: number, total: number) => void;
  /** Checked before each entry: true stops the removal there (Cancel) */
  shouldStop?: () => boolean;
}

/** What {@link removeCardEntries} did with the entries it was given. */
export interface RemoveCardEntriesResult {
  /**
   * Entries it refused to remove, as given: the device's `_save` folder,
   * anything in it, or a path that holds it (#787). None of them is touched.
   */
  refused: string[];
  /** How many entries it removed */
  removed: number;
}

export interface SdCardTargetCheck {
  ok: boolean;
  reason?: string;
}

/** The names a folder on the card should hold, as {@link isKeptName} reads them */
interface KeptNames {
  /** The lower-case names, by the key the card compares names by */
  byKey: ReadonlyMap<string, readonly string[]>;
  /** The names in lower case, as written */
  lowerCase: ReadonlySet<string>;
}

/**
 * A temporary file a write that stopped partway left in a kit folder
 * (`cardTempPath`): Romper's own, so it's removed without being reviewed
 */
const LEFTOVER_TEMP_FILE = /^romper-[0-9a-f]{8}\.tmp$/;

/** Folders and files an OS puts at the root of a volume */
const SYSTEM_ENTRIES = new Set([
  "$recycle.bin",
  "lost+found",
  "system volume information",
]);

/**
 * What made a card operation fail: {@link CardRemovedError} when the card
 * is gone, otherwise `error` itself. A card taken out fails the operation
 * in progress with whatever the system makes of it: an I/O error on an open
 * file, or "permission denied" for the missing folder in macOS's /Volumes,
 * neither of which tells the user what to do.
 */
export async function cardFailureCause(
  error: unknown,
  sdCardPath: string,
): Promise<unknown> {
  if (
    error instanceof CardNotRespondingError ||
    error instanceof CardRemovedError
  ) {
    return error;
  }
  try {
    await withCardWatchdog(fs.promises.stat(sdCardPath));
    return error;
  } catch (statError) {
    return (statError as NodeJS.ErrnoException).code === "ENOENT"
      ? new CardRemovedError()
      : error;
  }
}

/**
 * Finds which files are on the card: resolves to a file's
 * {@link cardPathKey}, or null when it's somewhere else. Symlinks are
 * followed, so a file reached by another path is still found.
 */
export async function cardFileFinder(
  sdCardPath: string,
): Promise<(filePath: string) => Promise<null | string>> {
  const card = await canonicalize(sdCardPath, withCardWatchdog);
  return async (filePath) => {
    const file = await canonicalize(filePath);
    return file !== card && isSameOrInside(file, card)
      ? cardPathKey(path.relative(card, file))
      : null;
  };
}

/**
 * How a path on the card is compared with another: relative to the card,
 * ignoring case and how accented letters are composed, as the card does
 * (see {@link cardNameKey})
 */
export function cardPathKey(relativePath: string): string {
  return cardNameKey(relativePath.split(path.sep).join("/"));
}

/**
 * What setup says when reading the card failed because it was taken out or
 * stopped responding; undefined for any other failure
 */
export async function cardSetupFailure(
  error: unknown,
  sdCardPath: string,
): Promise<string | undefined> {
  const cause = await cardFailureCause(error, sdCardPath);
  if (cause instanceof CardNotRespondingError) {
    return CARD_NOT_RESPONDING_SETUP_MESSAGE;
  }
  return cause instanceof CardRemovedError
    ? CARD_REMOVED_SETUP_MESSAGE
    : undefined;
}

/**
 * The Rample content on the card that `contents` doesn't account for, as
 * paths relative to the card: kit folders for kits that aren't in the
 * store (or have no samples), anything else inside a kit folder, and bank
 * name files for banks without a name. Everything else on the card (any
 * other file or folder) is left out, and so is a kept kit's folder
 * (`keepKits`) with everything in it, and a file a sample plays from
 * (`sourceFiles`) with the folder it's in. The Rample's own `_save` folder is
 * skipped by name, whatever the kit and bank patterns match (#787).
 *
 * Names are compared as the card compares them ({@link isKeptName}):
 * ignoring case, since FAT32 cards and macOS volumes are case insensitive
 * and a file sync just overwrote may keep its old case, and ignoring
 * whether an accented letter is composed or decomposed, since macOS lists
 * a card's names decomposed whatever form they were written in (#881).
 */
export async function findStaleCardEntries(
  sdCardPath: string,
  contents: CardContents,
): Promise<string[]> {
  // Read asynchronously: a card can be slow, and the write summary runs
  // this on the main process
  const stats = await fs.promises.stat(sdCardPath).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  });
  if (!stats?.isDirectory()) return [];

  const kits = new Map<string, KeptNames>();
  for (const [kitName, fileNames] of contents.kits) {
    kits.set(kitName.toUpperCase(), keptNames(fileNames));
  }
  const bankFiles = keptNames(contents.bankFiles);
  const keepKits = new Set(
    [...(contents.keepKits ?? [])].map((kit) => kit.toUpperCase()),
  );

  const stale: string[] = [];
  const kitFolders: { keep: KeptNames; name: string }[] = [];
  const entries = await fs.promises.readdir(sdCardPath, {
    withFileTypes: true,
  });
  const listedAtRoot = lowerCaseSet(entries.map((entry) => entry.name));
  for (const entry of entries) {
    // The device's settings, never Romper's to remove
    if (isDeviceSaveFolderName(entry.name)) continue;
    const kitName = kitOfFolder(entry);
    if (kitName) {
      if (keepKits.has(kitName)) continue;
      const keep = kits.get(kitName);
      if (keep) {
        kitFolders.push({ keep, name: entry.name });
      } else {
        stale.push(entry.name);
      }
    } else if (isStaleBankFile(entry, bankFiles, listedAtRoot)) {
      stale.push(entry.name);
    }
  }
  // The kit folders are independent, so they're read together
  const kitContents = await Promise.all(
    kitFolders.map(({ name }) =>
      fs.promises.readdir(path.join(sdCardPath, name)),
    ),
  );
  kitFolders.forEach(({ keep, name }, i) => {
    const listed = lowerCaseSet(kitContents[i]);
    for (const fileName of kitContents[i]) {
      if (!isKeptName(fileName, keep, listed)) {
        stale.push(path.join(name, fileName));
      }
    }
  });
  const sources = [...(contents.sourceFiles ?? [])];
  return stale
    .filter((entry) => !holdsSource(entry, sources))
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Where the SD card folder picker should open: the platform's removable
 * volume folder when there is one, so the user starts near their card
 * instead of inside their home folder.
 */
export function getSdCardDialogDefaultPath(): string {
  for (const candidate of volumeFolders()) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return os.homedir();
}

/**
 * True when the write should ask before using a folder as the card (#897):
 * there are other things in it, and nothing that says it's a Rample card (a
 * `_save` folder, a bank name file, or a kit folder with a sample named for
 * its voice). An empty folder or a freshly formatted card has nothing to
 * lose, so it doesn't ask. Nor does it ask again after a write, whose kits
 * make the folder one it recognizes.
 */
export async function needsTargetConfirmation(
  sdCardPath: string,
): Promise<boolean> {
  const entries = await withCardWatchdog(
    fs.promises.readdir(sdCardPath, { withFileTypes: true }),
  ).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  });
  const found = entries.filter(
    ({ name }) =>
      !name.startsWith(".") && !SYSTEM_ENTRIES.has(name.toLowerCase()),
  );
  if (found.length === 0) return false;
  if (
    found.some(
      (entry) =>
        isDeviceSaveFolderName(entry.name) ||
        (entry.isFile() && BANK_NAME_FILE_PATTERN.test(entry.name)),
    )
  ) {
    return false;
  }
  for (const folder of found.filter(kitOfFolder)) {
    // The first kit with a sample is enough, so a card's others aren't read
    const files = await withCardWatchdog(
      fs.promises.readdir(path.join(sdCardPath, folder.name)),
    ); // NOSONAR: sequential on purpose
    if (files.some((f) => /\.wav$/i.test(f) && voiceOfCardFile(f) !== null)) {
      return false;
    }
  }
  return true;
}

/**
 * True when writing or removing `cardPath` could change the device's
 * `_save` folder (#787): the path is the folder or inside it, compared
 * ignoring case as FAT32 does, or it is the card itself or outside the
 * card, so it holds the folder. `cardPath` is absolute, or relative to the
 * card.
 */
export function reachesDeviceSaveFolder(
  sdCardPath: string,
  cardPath: string,
): boolean {
  const card = path.resolve(sdCardPath);
  const relative = path.relative(card, path.resolve(card, cardPath));
  const first = relative.split(/[\\/]/)[0];
  return (
    relative === "" ||
    first === ".." ||
    path.isAbsolute(relative) ||
    isDeviceSaveFolderName(first)
  );
}

/**
 * Remove the AppleDouble file (`._<name>`) macOS made beside a file just
 * written to the card (#653). On a FAT or exFAT card, macOS keeps a file's
 * extended attributes in a `._` file next to it, and it tags every file a
 * downloaded app creates with `com.apple.provenance`, which can't be
 * removed. So each sample written got a 4 KB `._` file, which the Rample
 * doesn't need and the write's stale-entry removal then deleted, one by
 * one, at the end. Removing it as each file is written keeps the card
 * clean, even after a cancelled write. Only macOS makes these files.
 */
export async function removeAppleDoubleCompanion(
  cardFilePath: string,
): Promise<void> {
  if (process.platform !== "darwin") return;
  await fs.promises.rm(
    path.join(path.dirname(cardFilePath), `._${path.basename(cardFilePath)}`),
    { force: true },
  );
}

/**
 * Delete entries (paths relative to the card) found by
 * {@link findStaleCardEntries}. Folders are removed with their contents;
 * symlinks are removed, never followed.
 *
 * Whatever list it's given, it refuses any entry that
 * {@link reachesDeviceSaveFolder}: the device's `_save` folder, anything in
 * it, or the card itself (#787). Refused entries are checked before
 * anything is removed, left alone, and returned in `refused`.
 *
 * Removal is asynchronous, one entry at a time, yielding between entries
 * (#653): deleting kit folders on a slow card blocked the main process,
 * froze the window and kept Cancel from being handled. Each entry has the
 * card watchdog's time limit, so a card that stops responding fails the
 * write instead of leaving it waiting.
 */
export async function removeCardEntries(
  sdCardPath: string,
  entries: readonly string[],
  options: RemoveCardEntriesOptions = {},
): Promise<RemoveCardEntriesResult> {
  const refused: string[] = [];
  const removable: string[] = [];
  for (const entry of entries) {
    (reachesDeviceSaveFolder(sdCardPath, entry) ? refused : removable).push(
      entry,
    );
  }
  if (refused.length > 0) {
    console.warn(
      `Refused to remove ${refused.length} card entries that would change the Rample's ${DEVICE_SAVE_FOLDER} folder:`,
      refused,
    );
  }

  let removed = 0;
  for (const entry of removable) {
    if (options.shouldStop?.()) break;
    // One at a time, so Cancel and the watchdog act between entries
    const removal = fs.promises.rm(path.join(sdCardPath, entry), {
      force: true,
      recursive: true,
    });
    await withCardWatchdog(removal); // NOSONAR: sequential on purpose (#653)
    removed++;
    options.onRemoved?.(removed, removable.length);
    await yieldToEventLoop(); // NOSONAR: yields between entries on purpose (#653)
  }
  return { refused, removed };
}

/**
 * The entries of `stale` (from {@link findStaleCardEntries}) that weren't
 * in the removals the user reviewed (#884). Two kinds need no review: a
 * temporary file an earlier write left, and a kit or bank name file listed
 * under another spelling of a name the write writes, which that file
 * replaces (#881).
 */
export function unreviewedCardEntries(
  stale: readonly string[],
  reviewed: readonly string[],
  contents: CardContents,
): string[] {
  const seen = new Set(reviewed);
  const written = new Set([...contents.bankFiles].map(cardPathKey));
  for (const [kitName, fileNames] of contents.kits) {
    for (const fileName of fileNames) {
      written.add(cardPathKey(path.join(kitName, fileName)));
    }
  }
  return stale.filter(
    (entry) =>
      !seen.has(entry) &&
      !written.has(cardPathKey(entry)) &&
      !(
        path.dirname(entry) !== "." &&
        LEFTOVER_TEMP_FILE.test(path.basename(entry))
      ),
  );
}

/**
 * Check that a sync target is safe to write to (and, if asked, to clear).
 * Refuses the system root, the home folder and anything above it, the
 * folder removable volumes are mounted in (#897), and any folder that is,
 * contains or sits inside a local store.
 *
 * The write runs this first, so resolving the card's path is asynchronous
 * and under the card watchdog: a card that stopped responding fails the
 * write instead of freezing the window (#656).
 */
export async function validateSdCardTarget(
  sdCardPath: string,
  protectedStorePaths: readonly string[],
): Promise<SdCardTargetCheck> {
  if (!sdCardPath || !path.isAbsolute(sdCardPath)) {
    return { ok: false, reason: "No SD card folder selected" };
  }

  const target = await canonicalize(sdCardPath, withCardWatchdog);

  if (target === (await systemRoot())) {
    return {
      ok: false,
      reason: `Refusing to use the system root (${sdCardPath}) as the SD card`,
    };
  }

  const home = await canonicalize(os.homedir());
  if (isSameOrInside(home, target)) {
    return {
      ok: false,
      reason: `Refusing to use your home folder, or a folder above it (${sdCardPath}), as the SD card`,
    };
  }

  for (const folder of volumeFolders()) {
    if (target === (await canonicalize(folder))) {
      return {
        ok: false,
        reason: `${sdCardPath} is the folder your cards and drives appear in, not an SD card. Choose the card inside it.`,
      };
    }
  }

  for (const storePath of protectedStorePaths) {
    if (!storePath) continue;
    const store = await canonicalize(storePath);
    if (isSameOrInside(target, store) || isSameOrInside(store, target)) {
      return {
        ok: false,
        reason: `The SD card folder (${sdCardPath}) overlaps the local store (${storePath}). Choose the SD card itself.`,
      };
    }
  }

  return { ok: true };
}

/**
 * Resolve symlinks where the path exists; normalise case on
 * case-insensitive platforms. `guard` wraps the lookup (the card watchdog,
 * for the card's path).
 */
async function canonicalize(
  p: string,
  guard: <T>(lookup: Promise<T>) => Promise<T> = (lookup) => lookup,
): Promise<string> {
  let resolved: string;
  try {
    resolved = await guard(fs.promises.realpath(p));
  } catch (error) {
    // A card that stopped responding fails the write
    if (error instanceof CardNotRespondingError) throw error;
    resolved = path.resolve(p);
  }
  return process.platform === "darwin" || process.platform === "win32"
    ? resolved.toLowerCase()
    : resolved;
}

/** True when a card entry is one of `sources` or a folder that holds one */
function holdsSource(entry: string, sources: readonly string[]): boolean {
  const key = cardPathKey(entry);
  return sources.some(
    (source) => source === key || source.startsWith(`${key}/`),
  );
}

/**
 * True when `name`, as a folder on the card lists it, is one of the names
 * that folder should hold. `listed` is everything the folder lists, in
 * lower case.
 *
 * A name that differs from a wanted one only in how its accented letters
 * are composed is that file as this card lists it (macOS on FAT32 or
 * exFAT, #881). The exception is a card that lists the wanted spelling
 * too: a file system that keeps both (FAT32 on Linux) holds two files,
 * and only the one the write wrote is kept, so a kit doesn't gain a layer.
 */
function isKeptName(
  name: string,
  kept: KeptNames,
  listed: ReadonlySet<string>,
): boolean {
  if (kept.lowerCase.has(name.toLowerCase())) return true;
  const spellings = kept.byKey.get(cardNameKey(name));
  return (
    spellings !== undefined &&
    !spellings.some((spelling) => listed.has(spelling))
  );
}

/** True if `child` is `parent` or is inside it. Both must be canonical. */
function isSameOrInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return (
    relative === "" ||
    (relative.split(path.sep)[0] !== ".." && !path.isAbsolute(relative))
  );
}

/** A bank name file at the card root for a bank that no longer has that name */
function isStaleBankFile(
  entry: fs.Dirent,
  bankFiles: KeptNames,
  listedAtRoot: ReadonlySet<string>,
): boolean {
  return (
    entry.isFile() &&
    BANK_NAME_FILE_PATTERN.test(entry.name) &&
    !isKeptName(entry.name, bankFiles, listedAtRoot)
  );
}

/** The names a folder on the card should hold, indexed for {@link isKeptName} */
function keptNames(names: Iterable<string>): KeptNames {
  const lowerCase = lowerCaseSet(names);
  const byKey = new Map<string, string[]>();
  for (const name of lowerCase) {
    const key = cardNameKey(name);
    byKey.set(key, [...(byKey.get(key) ?? []), name]);
  }
  return { byKey, lowerCase };
}

/**
 * The kit a card-root entry holds, by the rule setup imports by (#573): a
 * folder `a5` is kit A5's. Null for anything else.
 */
function kitOfFolder(entry: fs.Dirent): null | string {
  return entry.isDirectory() ? kitNameOfCardFolder(entry.name) : null;
}

function lowerCaseSet(names: Iterable<string>): Set<string> {
  return new Set([...names].map((name) => name.toLowerCase()));
}

async function systemRoot(): Promise<string> {
  if (process.platform === "win32") {
    const systemDrive = process.env.SystemDrive || "C:";
    return canonicalize(`${systemDrive}\\`);
  }
  return "/";
}

/** The folders this platform mounts removable volumes in */
function volumeFolders(): string[] {
  if (process.platform === "darwin") return ["/Volumes"];
  if (process.platform !== "linux") return [];
  const user = os.userInfo().username;
  return [`/media/${user}`, `/run/media/${user}`, "/media", "/run/media"];
}

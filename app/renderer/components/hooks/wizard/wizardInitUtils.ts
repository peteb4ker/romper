import { CARD_NOT_RESPONDING_SETUP_MESSAGE } from "@romper/shared/cardMessages";

import type { ElectronAPI } from "../../../electron.d";

import { type LocalStoreSource } from "./useLocalStoreWizardState";

/**
 * Pure helpers for the local store wizard's initialization flow.
 */

/** Where a new library goes unless the user says otherwise */
export function defaultLibraryFolder(homeDir: string): string {
  const separator = separatorOf(homeDir);
  return [homeDir, "Documents", "romper"].join(separator);
}

/** The last part of a folder's path, or the whole path of a root */
export function folderName(path: string): string {
  const folder = withoutTrailingSeparators(path);
  return folder.slice(folder.lastIndexOf(separatorOf(path)) + 1) || path;
}

export function getElectronAPI(): ElectronAPI {
  // Use type assertion to avoid type conflict with window.electronAPI
  return typeof globalThis !== "undefined" && globalThis.electronAPI
    ? globalThis.electronAPI
    : ({} as ElectronAPI);
}

/**
 * The library folder for a folder the user picked: a `romper` folder inside
 * it, unless the picked folder is already called that, in any case.
 */
export function libraryFolderIn(picked: string): string {
  const folder = withoutTrailingSeparators(picked);
  return folderName(folder).toLowerCase() === "romper"
    ? folder
    : `${folder}${separatorOf(picked)}romper`;
}

/** Map low-level error strings to actionable user-facing messages */
export function normalizeErrorMessage(msg: string) {
  if (msg.includes("premature close")) {
    return "Download failed: The connection was closed before completion. Please check your internet connection and try again.";
  }
  return msg;
}

/**
 * Verify the target is approved, holds no local store yet, is writable, and
 * has enough space for the chosen source. Runs before setup writes anything.
 * Main only lets the wizard use a folder the user picked or confirmed, so a
 * typed path is confirmed first (RE-03); main won't even probe it before.
 */
export async function runPreChecks(
  api: ElectronAPI,
  targetPath: string,
  source: LocalStoreSource,
) {
  if (api.requestLocalStoreAccess) {
    const access = await api.requestLocalStoreAccess(targetPath);
    if (!access.granted) {
      throw new Error(
        access.error ??
          `Romper wasn't given permission to use ${targetPath}. Choose another folder.`,
      );
    }
  }

  // Setting up over an existing store would clash with (and, before RE-10,
  // delete) it; send the user to "Open an Existing Library" instead
  if (api.checkExistingLocalStore) {
    const existing = await api.checkExistingLocalStore(targetPath);
    if (existing.exists) {
      throw new Error(
        existing.error ?? "This folder already holds a Romper library.",
      );
    }
  }

  if (api.checkPathWritable) {
    const writableResult = await api.checkPathWritable(targetPath);
    if (!writableResult.writable) {
      throwIfCardNotResponding(writableResult.error);
      throw new Error(
        `Cannot write to ${targetPath}. Please choose a folder you have permission to write to.`,
      );
    }
  }

  if (api.checkDiskSpace && source !== "blank") {
    const requiredBytes =
      source === "squarp" ? 1024 * 1024 * 1024 : 500 * 1024 * 1024;
    const spaceResult = await api.checkDiskSpace(targetPath, requiredBytes);
    if (!spaceResult.sufficient) {
      throwIfCardNotResponding(spaceResult.error);
      const availableMB = Math.round(
        spaceResult.availableBytes / (1024 * 1024),
      );
      const requiredMB = Math.round(spaceResult.requiredBytes / (1024 * 1024));
      throw new Error(
        `Not enough disk space. Need ~${requiredMB} MB but only ${availableMB} MB available at ${targetPath}.`,
      );
    }
  }
}

/** A backslash for a Windows path, or else a slash */
function separatorOf(path: string): string {
  return /^(?:[a-z]:|\\\\)/i.test(path) ? "\\" : "/";
}

/**
 * Main gave up on a folder that stopped responding (a card, #724): say so,
 * rather than that the folder can't be written or is full
 */
function throwIfCardNotResponding(error: string | undefined) {
  if (error === CARD_NOT_RESPONDING_SETUP_MESSAGE) throw new Error(error);
}

function withoutTrailingSeparators(path: string): string {
  const isWindows = separatorOf(path) === "\\";
  let end = path.length;
  while (path[end - 1] === "/" || (isWindows && path[end - 1] === "\\")) {
    end--;
  }
  return path.slice(0, end);
}

import { beforeEach, describe, expect, it, vi } from "vitest";

// Mock dependencies
vi.mock("electron", () => ({
  ipcMain: {
    handle: vi.fn(),
  },
}));

/** The write the mocked service accepts (#886) */
const WRITE = vi.hoisted(() => ({ id: 1 }));

vi.mock("../../services/syncService.js", () => ({
  syncService: {
    beginKitSync: vi.fn(() => WRITE),
    cancelSync: vi.fn(),
    endKitSync: vi.fn(),
    generateChangeSummary: vi.fn(),
    startKitSync: vi.fn(),
  },
}));

vi.mock("../../security/pathAccess.js", () => ({
  checkPathAccess: vi.fn(() => Promise.resolve({ ok: true })),
}));

import { WRITE_IN_PROGRESS_MESSAGE } from "@romper/shared/cardMessages.js";

import { ipcChannels, ipcHandler } from "../../../../tests/utils/ipcHandler.js";
import { checkPathAccess } from "../../security/pathAccess.js";
import { syncService } from "../../services/syncService.js";
import { registerSyncIpcHandlers } from "../syncIpcHandlers";

beforeEach(() => {
  registerSyncIpcHandlers({ localStorePath: "/store" });
});

it("registers the card write channels and no others", () => {
  expect(ipcChannels()).toEqual([
    "generateSyncChangeSummary",
    "startKitSync",
    "cancelKitSync",
  ]);
});

describe("startKitSync path authorization", () => {
  it("refuses to sync into a folder Romper wasn't given", async () => {
    vi.mocked(checkPathAccess).mockResolvedValueOnce({
      error: "Access denied",
      ok: false,
    });
    const result = await ipcHandler("startKitSync")({
      sdCardPath: "/Users/me/Library/LaunchAgents",
    });
    expect(checkPathAccess).toHaveBeenCalledWith(
      "/Users/me/Library/LaunchAgents",
      { write: true },
    );
    expect(result).toEqual({ error: "Access denied", success: false });
    expect(syncService.startKitSync).not.toHaveBeenCalled();
  });

  it("[UC-34] begins the write before it checks the card, so Cancel works from the start (#883)", async () => {
    vi.mocked(checkPathAccess).mockImplementationOnce(async () => {
      expect(syncService.beginKitSync).toHaveBeenCalledOnce();
      return { error: "Access denied", ok: false };
    });

    await ipcHandler("startKitSync")({ sdCardPath: "/Volumes/RAMPLE" });

    expect(checkPathAccess).toHaveBeenCalledOnce();
    // A write that didn't start ends there
    expect(syncService.endKitSync).toHaveBeenCalledExactlyOnceWith(WRITE);
  });

  it("[UC-34] [Q-04] refuses a write while one is in progress, and leaves that one alone (#886)", async () => {
    vi.mocked(syncService.beginKitSync).mockReturnValueOnce(null);

    const result = await ipcHandler("startKitSync")({
      sdCardPath: "/Volumes/RAMPLE",
    });

    expect(result).toEqual({
      error: WRITE_IN_PROGRESS_MESSAGE,
      success: false,
    });
    expect(checkPathAccess).not.toHaveBeenCalled();
    expect(syncService.startKitSync).not.toHaveBeenCalled();
    // The running write isn't ended by the refused request
    expect(syncService.endKitSync).not.toHaveBeenCalled();
  });

  it("[UC-34] ends the write when it throws (#886)", async () => {
    vi.mocked(syncService.startKitSync).mockRejectedValueOnce(
      new Error("card pulled"),
    );

    await expect(
      ipcHandler("startKitSync")({ sdCardPath: "/Volumes/RAMPLE" }),
    ).rejects.toThrow("card pulled");

    expect(syncService.endKitSync).toHaveBeenCalledExactlyOnceWith(WRITE);
  });

  it("syncs to an allowed SD card folder", async () => {
    const options = { sdCardPath: "/Volumes/RAMPLE" };
    await ipcHandler("startKitSync")(options);
    expect(syncService.startKitSync).toHaveBeenCalledWith(
      { localStorePath: "/store" },
      options,
      WRITE,
    );
  });
});

describe("generateSyncChangeSummary path authorization", () => {
  it("reads only a card folder Romper was given", async () => {
    vi.mocked(checkPathAccess).mockResolvedValueOnce({
      error: "Access denied",
      ok: false,
    });
    const result = await ipcHandler("generateSyncChangeSummary")(
      "/Users/me/Documents",
    );
    expect(checkPathAccess).toHaveBeenCalledWith("/Users/me/Documents", {
      write: true,
    });
    expect(result).toEqual({ error: "Access denied", success: false });
    expect(syncService.generateChangeSummary).not.toHaveBeenCalled();
  });

  it("summarizes without a card path and without a check", async () => {
    await ipcHandler("generateSyncChangeSummary")("");
    expect(checkPathAccess).not.toHaveBeenCalled();
    expect(syncService.generateChangeSummary).toHaveBeenCalledWith(
      { localStorePath: "/store" },
      "",
    );
  });
});

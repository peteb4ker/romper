import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mock path
vi.mock("node:path", () => ({
  join: vi.fn((...args) => args.join("/")),
}));

// Mock database operations
vi.mock("../../db/romperDbCoreORM.js", () => ({
  addKit: vi.fn(),
  copyKit: vi.fn(),
  deleteKit: vi.fn(),
  getKit: vi.fn(),
  getKitDeleteSummary: vi.fn(),
}));

import type { InMemorySettings } from "../../types/settings.js";

import { createMockKit } from "../../../../tests/factories/kit.factory";
import {
  addKit,
  copyKit,
  deleteKit,
  getKit,
  getKitDeleteSummary,
} from "../../db/romperDbCoreORM.js";
import { KitService } from "../kitService.js";

const mockPath = vi.mocked(path);
const mockAddKit = vi.mocked(addKit);
const mockCopyKit = vi.mocked(copyKit);
const mockDeleteKit = vi.mocked(deleteKit);
const mockGetKit = vi.mocked(getKit);
const mockGetKitDeleteSummary = vi.mocked(getKitDeleteSummary);

describe("KitService", () => {
  let kitService: KitService;
  const mockInMemorySettings: InMemorySettings = {
    localStorePath: "/test/path",
  };
  const noStoreSettings: InMemorySettings = { localStorePath: null };

  beforeEach(() => {
    kitService = new KitService();

    mockPath.join.mockImplementation((...args) => args.join("/"));
    mockAddKit.mockReturnValue({ success: true });
    mockCopyKit.mockReturnValue({ success: true });
    mockGetKit.mockReturnValue({ success: false }); // Kit doesn't exist by default
  });

  describe("[UC-14] createKit", () => {
    it("[Q-01] returns the new kit, read back after it's added (#452)", () => {
      const created = { ...createMockKit({ name: "A5" }), samples: [] };
      mockGetKit
        .mockReturnValueOnce({ data: null, success: true })
        .mockReturnValueOnce({ data: created, success: true });

      expect(kitService.createKit(mockInMemorySettings, "A5")).toEqual({
        data: created,
        success: true,
      });
    });

    it("succeeds without a kit when it can't be read back", () => {
      mockGetKit
        .mockReturnValueOnce({ data: null, success: true })
        .mockReturnValueOnce({ error: "database is locked", success: false });

      expect(kitService.createKit(mockInMemorySettings, "A5")).toEqual({
        success: true,
      });
    });

    it("successfully creates a new kit", () => {
      const result = kitService.createKit(mockInMemorySettings, "A5");

      expect(result.success).toBe(true);
      expect(mockGetKit).toHaveBeenCalledWith("/test/path/.romperdb", "A5");
      expect(mockAddKit).toHaveBeenCalledWith(
        "/test/path/.romperdb",
        expect.objectContaining({
          alias: null,
          bank_letter: "A",
          editable: true,
          locked: false,
          // New since the last write
          modified_since_sync: true,
          name: "A5",
          step_pattern: null,
        }),
      );
    });

    it("rejects if kit already exists", () => {
      mockGetKit.mockReturnValue({
        data: createMockKit({ bank_letter: "A", name: "A5" }),
        success: true,
      });

      const result = kitService.createKit(mockInMemorySettings, "A5");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Kit already exists.");
      expect(mockAddKit).not.toHaveBeenCalled();
    });

    it.each(["A0", "B12", "Z99"])("accepts the slot %s", (slot) => {
      const result = kitService.createKit(mockInMemorySettings, slot);

      expect(result.success).toBe(true);
      expect(mockAddKit).toHaveBeenCalledWith(
        "/test/path/.romperdb",
        expect.objectContaining({ bank_letter: slot.charAt(0), name: slot }),
      );
    });
  });

  describe("[Q-07] an invalid slot is refused in the result, not by throwing (#472)", () => {
    const refused = {
      error: "Invalid kit slot. Use format A0-Z99.",
      success: false,
    };

    it.each(["AA0", "A", "A100", "a5", "0A", "A-1", ""])(
      "createKit refuses '%s'",
      (slot) => {
        expect(kitService.createKit(mockInMemorySettings, slot)).toEqual(
          refused,
        );
        expect(mockAddKit).not.toHaveBeenCalled();
      },
    );

    it.each([
      ["invalid", "B2"],
      ["A1", "invalid"],
    ])("copyKit refuses %s to %s", (from, to) => {
      expect(kitService.copyKit(mockInMemorySettings, from, to)).toEqual(
        refused,
      );
      expect(mockCopyKit).not.toHaveBeenCalled();
    });

    it("deleteKit and getKitDeleteSummary refuse it", () => {
      expect(kitService.deleteKit(mockInMemorySettings, "invalid")).toEqual(
        refused,
      );
      expect(
        kitService.getKitDeleteSummary(mockInMemorySettings, "invalid"),
      ).toEqual(refused);
      expect(mockDeleteKit).not.toHaveBeenCalled();
      expect(mockGetKitDeleteSummary).not.toHaveBeenCalled();
    });
  });

  it.each([
    ["createKit", (s: KitService) => s.createKit(noStoreSettings, "A5")],
    ["copyKit", (s: KitService) => s.copyKit(noStoreSettings, "A1", "B2")],
    ["deleteKit", (s: KitService) => s.deleteKit(noStoreSettings, "A0")],
    [
      "getKitDeleteSummary",
      (s: KitService) => s.getKitDeleteSummary(noStoreSettings, "A0"),
    ],
  ])("%s fails when no local store path is configured", (_name, call) => {
    expect(call(kitService)).toEqual({
      error: "No local store path configured",
      success: false,
    });
  });

  describe("[UC-15] copyKit", () => {
    it("delegates to the atomic db copy operation", () => {
      const result = kitService.copyKit(mockInMemorySettings, "A1", "B2");

      expect(result.success).toBe(true);
      expect(mockCopyKit).toHaveBeenCalledWith(
        "/test/path/.romperdb",
        "A1",
        "B2",
      );
    });

    it("passes through errors from the db layer", () => {
      mockCopyKit.mockReturnValue({
        error: "Source kit does not exist.",
        success: false,
      });

      const result = kitService.copyKit(mockInMemorySettings, "A1", "B2");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Source kit does not exist.");
    });
  });

  describe("[UC-16] deleteKit", () => {
    it("successfully deletes an unlocked, editable kit", () => {
      mockGetKit.mockReturnValue({
        data: createMockKit({ editable: true, locked: false, name: "A0" }),
        success: true,
      });
      mockDeleteKit.mockReturnValue({ success: true });

      const result = kitService.deleteKit(mockInMemorySettings, "A0");

      expect(result.success).toBe(true);
      expect(mockDeleteKit).toHaveBeenCalledWith("/test/path/.romperdb", "A0");
    });

    it("rejects deletion of locked kit", () => {
      mockGetKit.mockReturnValue({
        data: createMockKit({ locked: true, name: "A0" }),
        success: true,
      });

      const result = kitService.deleteKit(mockInMemorySettings, "A0");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Kit is locked. Unlock it before deleting.");
      expect(mockDeleteKit).not.toHaveBeenCalled();
    });

    // #572: the kit card offers delete only on an editable kit
    it("[UC-17] refuses to delete a kit that isn't editable", () => {
      mockGetKit.mockReturnValue({
        data: createMockKit({ editable: false, locked: false, name: "A0" }),
        success: true,
      });

      const result = kitService.deleteKit(mockInMemorySettings, "A0");

      expect(result).toEqual({
        error: "Kit A0 isn't editable.",
        success: false,
      });
      expect(mockDeleteKit).not.toHaveBeenCalled();
    });

    it("returns error for non-existent kit", () => {
      mockGetKit.mockReturnValue({ success: false });

      const result = kitService.deleteKit(mockInMemorySettings, "A0");

      expect(result.success).toBe(false);
      expect(result.error).toBe("Kit not found.");
      expect(mockDeleteKit).not.toHaveBeenCalled();
    });
  });

  describe("getKitDeleteSummary", () => {
    it("returns summary from database layer", () => {
      mockGetKitDeleteSummary.mockReturnValue({
        data: { kitName: "A0", locked: false, sampleCount: 5, voiceCount: 4 },
        success: true,
      });

      const result = kitService.getKitDeleteSummary(mockInMemorySettings, "A0");

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        kitName: "A0",
        locked: false,
        sampleCount: 5,
        voiceCount: 4,
      });
    });
  });

  describe("with ROMPER_LOCAL_PATH set", () => {
    beforeEach(() => {
      vi.stubEnv("ROMPER_LOCAL_PATH", "/env/store");
    });

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("creates the kit in the override's database, not the saved path's", () => {
      const result = kitService.createKit(mockInMemorySettings, "A5");

      expect(result.success).toBe(true);
      expect(mockGetKit).toHaveBeenCalledWith("/env/store/.romperdb", "A5");
      expect(mockAddKit).toHaveBeenCalledWith(
        "/env/store/.romperdb",
        expect.objectContaining({ name: "A5" }),
      );
    });

    it("works when only the override is set", () => {
      const noSavedPath = { localStorePath: null };

      kitService.copyKit(noSavedPath, "A0", "A1");
      kitService.getKitDeleteSummary(noSavedPath, "A0");

      expect(mockCopyKit).toHaveBeenCalledWith(
        "/env/store/.romperdb",
        "A0",
        "A1",
      );
      expect(mockGetKitDeleteSummary).toHaveBeenCalledWith(
        "/env/store/.romperdb",
        "A0",
      );
    });

    it("deletes from the override's database", () => {
      mockGetKit.mockReturnValue({
        data: { editable: true, locked: false, name: "A0" },
        success: true,
      } as unknown as ReturnType<typeof getKit>);
      mockDeleteKit.mockReturnValue({ success: true });

      const result = kitService.deleteKit({ localStorePath: null }, "A0");

      expect(result.success).toBe(true);
      expect(mockDeleteKit).toHaveBeenCalledWith("/env/store/.romperdb", "A0");
    });
  });
});

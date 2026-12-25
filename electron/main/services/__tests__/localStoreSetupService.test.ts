import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  closeDbConnection,
  createRomperDbFile,
} from "../../db/romperDbCoreORM.js";
import {
  EXISTING_LOCAL_STORE_MESSAGE,
  LocalStoreSetupService,
} from "../localStoreSetupService";
import { hasSetupRecord, SETUP_RECORD_FILE } from "../setupRecord.js";

// Stand-in for the real database creation: writes a file so the directory
// looks like a store. The real path is covered by the integration test.
vi.mock("../../db/romperDbCoreORM.js", () => ({
  closeDbConnection: vi.fn(),
  createRomperDbFile: vi.fn((dbDir: string) => {
    fs.mkdirSync(dbDir, { recursive: true });
    fs.writeFileSync(path.join(dbDir, "romper.sqlite"), "db");
    return { dbPath: path.join(dbDir, "romper.sqlite"), success: true };
  }),
}));

// renameSync passes through to the real one unless a test overrides it
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { ...actual, renameSync: vi.fn(actual.renameSync) };
});

vi.mock("../../utils/logger.js", () => ({
  logger: { log: vi.fn() },
}));

// Real filesystem in a temp dir; only database creation is stubbed
describe("[UC-01] [UC-02] [UC-03] LocalStoreSetupService", () => {
  let tmpRoot: string;
  let target: string;
  let dbDir: string;
  let service: LocalStoreSetupService;

  beforeEach(() => {
    vi.clearAllMocks();
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "romper-setup-"));
    target = path.join(tmpRoot, "store");
    fs.mkdirSync(target);
    dbDir = path.join(target, ".romperdb");
    service = new LocalStoreSetupService();
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { force: true, recursive: true });
  });

  function makeExistingStore() {
    fs.mkdirSync(dbDir);
    fs.writeFileSync(path.join(dbDir, "romper.sqlite"), "user data");
  }

  describe("hasExistingLocalStore", () => {
    it("reports a folder with a populated .romperdb", () => {
      makeExistingStore();
      expect(service.hasExistingLocalStore(target)).toEqual({
        error: EXISTING_LOCAL_STORE_MESSAGE,
        exists: true,
      });
    });

    it("points the user at the existing-store flow", () => {
      expect(EXISTING_LOCAL_STORE_MESSAGE).toContain(
        "Open an Existing Library",
      );
    });

    it("does not count a missing or empty .romperdb", () => {
      expect(service.hasExistingLocalStore(target)).toEqual({ exists: false });
      fs.mkdirSync(dbDir);
      expect(service.hasExistingLocalStore(target)).toEqual({ exists: false });
    });

    it("counts kit folders, which setup would mix its own with", () => {
      fs.mkdirSync(path.join(target, "b7"));
      const result = service.hasExistingLocalStore(target);
      expect(result.exists).toBe(true);
      expect(result.error).toContain("such as b7");
    });

    it("doesn't count other folders, or a file named like a kit", () => {
      fs.mkdirSync(path.join(target, "Photos"));
      fs.writeFileSync(path.join(target, "A0"), "");
      expect(service.hasExistingLocalStore(target)).toEqual({ exists: false });
    });

    it("counts a .romperdb that is a file, not a directory", () => {
      fs.writeFileSync(dbDir, "not a dir");
      expect(service.hasExistingLocalStore(target).exists).toBe(true);
    });
  });

  describe("createSetupDatabase", () => {
    it("creates a database in a fresh or empty directory", () => {
      fs.mkdirSync(dbDir); // the wizard's ensureDir runs first
      const result = service.createSetupDatabase(dbDir);
      expect(result.success).toBe(true);
      expect(createRomperDbFile).toHaveBeenCalledWith(path.resolve(dbDir));
    });

    it("refuses an existing store without touching it", () => {
      makeExistingStore();
      const result = service.createSetupDatabase(dbDir);
      expect(result).toEqual({
        error: EXISTING_LOCAL_STORE_MESSAGE,
        success: false,
      });
      expect(createRomperDbFile).not.toHaveBeenCalled();
      expect(fs.readFileSync(path.join(dbDir, "romper.sqlite"), "utf-8")).toBe(
        "user data",
      );
    });
  });

  describe("cleanupFailedSetup", () => {
    it("moves aside a database this setup created", () => {
      service.createSetupDatabase(dbDir);

      const result = service.cleanupFailedSetup(target);

      expect(result.removed).toBe(true);
      // Closed first: Windows can't rename an open database
      expect(closeDbConnection).toHaveBeenCalledWith(dbDir);
      expect(
        vi.mocked(closeDbConnection).mock.invocationCallOrder[0],
      ).toBeLessThan(vi.mocked(fs.renameSync).mock.invocationCallOrder.at(-1)!);
      expect(result.movedTo).toMatch(/\.romperdb\.failed-\d+$/);
      expect(fs.existsSync(dbDir)).toBe(false);
      expect(fs.existsSync(path.join(result.movedTo!, "romper.sqlite"))).toBe(
        true,
      );
      // A retry can start fresh
      expect(service.hasExistingLocalStore(target).exists).toBe(false);
    });

    it("succeeds when the created database is already gone", () => {
      service.createSetupDatabase(dbDir);
      fs.rmSync(dbDir, { force: true, recursive: true });

      expect(service.cleanupFailedSetup(target)).toEqual({ removed: true });
    });

    it("refuses a pre-existing store it did not create", () => {
      makeExistingStore();

      const result = service.cleanupFailedSetup(target);

      expect(result.removed).toBe(false);
      expect(result.error).toMatch(/did not create/);
      expect(fs.readFileSync(path.join(dbDir, "romper.sqlite"), "utf-8")).toBe(
        "user data",
      );
    });

    it("refuses a store whose creation it refused", () => {
      // First run created it and succeeded; a later run is refused. The
      // refused run's cleanup must not touch the (now real) store.
      service.createSetupDatabase(dbDir);
      service.createSetupDatabase(dbDir);

      expect(service.cleanupFailedSetup(target).removed).toBe(false);
      expect(fs.existsSync(path.join(dbDir, "romper.sqlite"))).toBe(true);
    });

    it("refuses the configured local store once it's finished", () => {
      service.createSetupDatabase(dbDir);
      fs.rmSync(path.join(target, SETUP_RECORD_FILE));

      const result = service.cleanupFailedSetup(target, `${target}/`);

      expect(result.removed).toBe(false);
      expect(result.error).toMatch(/configured local store/);
      expect(fs.existsSync(dbDir)).toBe(true);
    });

    it("cleans up at most once per creation", () => {
      service.createSetupDatabase(dbDir);
      expect(service.cleanupFailedSetup(target).removed).toBe(true);

      makeExistingStore();
      expect(service.cleanupFailedSetup(target).removed).toBe(false);
      expect(fs.existsSync(dbDir)).toBe(true);
    });

    it("refuses paths that only look like the created one", () => {
      service.createSetupDatabase(dbDir);
      const other = path.join(tmpRoot, "other");
      fs.mkdirSync(path.join(other, ".romperdb"), { recursive: true });

      expect(service.cleanupFailedSetup(other).removed).toBe(false);
      expect(fs.existsSync(path.join(other, ".romperdb"))).toBe(true);
    });

    it("reports a rename failure", () => {
      service.createSetupDatabase(dbDir);
      vi.mocked(fs.renameSync).mockImplementationOnce(() => {
        throw new Error("EBUSY");
      });

      const result = service.cleanupFailedSetup(target);

      expect(result).toEqual({
        error: expect.stringContaining("EBUSY"),
        removed: false,
      });
      expect(fs.existsSync(dbDir)).toBe(true);
    });
  });

  describe("a setup that was killed", () => {
    /** Setup got part way, then the process went away without cleaning up */
    async function killedSetup() {
      const killed = new LocalStoreSetupService();
      await killed.trackCreatedEntries(target, (claim) => {
        claim("A0");
        fs.mkdirSync(path.join(target, "A0"));
        fs.writeFileSync(path.join(target, "A0", "1.wav"), "part");
        // Recorded, but killed before it was made
        claim("A1");
      });
      killed.createSetupDatabase(dbDir);
    }

    it("is told from a finished library", async () => {
      await killedSetup();
      expect(hasSetupRecord(target)).toBe(true);
    });

    it("leaves no record once setup finishes", async () => {
      service.createSetupDatabase(dbDir);
      expect(hasSetupRecord(target)).toBe(true);
      service.markSetupComplete(target);
      expect(fs.readdirSync(target)).toEqual([".romperdb"]);
      expect(service.isSetupRunning()).toBe(false);
    });

    it("is removed before setup starts there again, and nothing else is", async () => {
      fs.writeFileSync(path.join(target, "notes.txt"), "mine");
      await killedSetup();

      expect(service.removeInterruptedSetup(target)).toEqual({});

      const left = fs.readdirSync(target);
      expect(left).toHaveLength(2);
      expect(left).toEqual(
        expect.arrayContaining([
          "notes.txt",
          expect.stringMatching(/^\.romperdb\.failed-/),
        ]),
      );
      expect(service.hasExistingLocalStore(target)).toEqual({ exists: false });
    });

    it("isn't assumed of a library without a record", () => {
      makeExistingStore();
      expect(service.removeInterruptedSetup(target)).toEqual({});
      expect(fs.existsSync(dbDir)).toBe(true);
    });

    it("[UC-05] starts again where the saved library was lost", async () => {
      await killedSetup();
      expect(service.removeInterruptedSetup(target, target)).toEqual({});
      expect(fs.existsSync(path.join(target, "A0"))).toBe(false);
    });

    it("never removes a finished library", () => {
      makeExistingStore();
      fs.mkdirSync(path.join(target, "A0"));
      expect(service.removeInterruptedSetup(target, target)).toEqual({});
      expect(fs.existsSync(path.join(target, "A0"))).toBe(true);
      expect(fs.existsSync(dbDir)).toBe(true);
    });

    it("can't be made to remove anything outside the folder", async () => {
      const outside = path.join(tmpRoot, "outside");
      fs.mkdirSync(outside);
      fs.writeFileSync(
        path.join(target, SETUP_RECORD_FILE),
        JSON.stringify({ created: ["../outside", "..", ".", "", 7, "A0"] }),
      );
      fs.mkdirSync(path.join(target, "A0"));

      service.removeInterruptedSetup(target);

      expect(fs.existsSync(outside)).toBe(true);
      expect(fs.readdirSync(target)).toEqual([]);
    });

    it("with a record that can't be read, loses only the database", () => {
      fs.writeFileSync(path.join(target, SETUP_RECORD_FILE), "{");
      fs.mkdirSync(path.join(target, "A0"));
      expect(service.removeInterruptedSetup(target)).toEqual({});
      expect(fs.readdirSync(target)).toEqual(["A0"]);
    });
  });

  describe("trackCreatedEntries", () => {
    it("refuses a name that's already in the folder, and leaves it", async () => {
      fs.writeFileSync(path.join(target, "A - Mine.rtf"), "mine");

      await expect(
        service.trackCreatedEntries(target, (claim) => claim("A - Mine.rtf")),
      ).rejects.toThrow('already holds "A - Mine.rtf"');

      service.cleanupFailedSetup(target);
      expect(fs.readdirSync(target)).toEqual(["A - Mine.rtf"]);
    });

    it("lets the same setup go on with an entry it made", async () => {
      await service.trackCreatedEntries(target, (claim) => {
        claim("A0");
        fs.mkdirSync(path.join(target, "A0"));
        claim("A0");
      });
      expect(service.cleanupFailedSetup(target)).toEqual({
        removed: true,
        removedEntries: 1,
      });
      expect(fs.readdirSync(target)).toEqual([]);
    });
  });

  describe("stopForQuit", () => {
    it("waits for the copy to stop, so cleanup removes all of it", async () => {
      const copy = service.trackCreatedEntries(
        target,
        async (claim, signal) => {
          claim("A0");
          fs.mkdirSync(path.join(target, "A0"));
          await new Promise((resolve) =>
            signal.addEventListener("abort", resolve),
          );
          // The file being copied when setup stopped still lands
          fs.writeFileSync(path.join(target, "A0", "1.wav"), "late");
        },
      );
      expect(service.isSetupRunning()).toBe(true);

      await service.stopForQuit();
      await copy;
      service.cleanupUnfinishedSetups(null);

      expect(fs.readdirSync(target)).toEqual([]);
      expect(service.isSetupRunning()).toBe(false);
    });

    it("refuses new work", async () => {
      await service.stopForQuit();
      await expect(
        service.trackCreatedEntries(target, (claim) => claim("A0")),
      ).rejects.toThrow("Setup cancelled");
      expect(service.createSetupDatabase(dbDir).success).toBe(false);
      expect(fs.readdirSync(target)).toEqual([]);
    });

    it("leaves a copy that won't stop to the next setup", async () => {
      let finish = () => {};
      const copy = service.trackCreatedEntries(target, async (claim) => {
        claim("A0");
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
      });

      await service.stopForQuit(1);

      expect(service.cleanupUnfinishedSetups(null)).toEqual([]);
      expect(hasSetupRecord(target)).toBe(true);
      finish();
      await copy;
    });
  });

  describe("cleanupUnfinishedSetups (quit mid-setup)", () => {
    const failedCopies = (dir: string) =>
      fs.readdirSync(dir).filter((n) => n.startsWith(".romperdb.failed-"));

    it("moves aside a store whose setup never finished", () => {
      service.createSetupDatabase(dbDir);

      const results = service.cleanupUnfinishedSetups(null);

      expect(results).toEqual([
        expect.objectContaining({ removed: true, targetPath: target }),
      ]);
      expect(fs.existsSync(dbDir)).toBe(false);
      expect(failedCopies(target)).toHaveLength(1);
      // The next launch can set up the same folder
      expect(service.hasExistingLocalStore(target).exists).toBe(false);
    });

    it("[UC-05] cleans up a new library half built where the lost one was", () => {
      service.createSetupDatabase(dbDir);

      expect(service.cleanupUnfinishedSetups(target)).toHaveLength(1);
      expect(fs.existsSync(dbDir)).toBe(false);
    });

    it("skips the configured local store once it's finished", () => {
      service.createSetupDatabase(dbDir);
      fs.rmSync(path.join(target, SETUP_RECORD_FILE));

      expect(service.cleanupUnfinishedSetups(target)).toEqual([]);
      expect(fs.existsSync(path.join(dbDir, "romper.sqlite"))).toBe(true);
    });

    it("skips a store whose setup finished", () => {
      service.createSetupDatabase(dbDir);
      service.markSetupComplete(target);

      // Even once another store is configured, the finished one stays
      expect(
        service.cleanupUnfinishedSetups(path.join(tmpRoot, "elsewhere")),
      ).toEqual([]);
      expect(fs.existsSync(path.join(dbDir, "romper.sqlite"))).toBe(true);
    });

    it("cleans up only the unfinished store among several", () => {
      const other = path.join(tmpRoot, "other");
      fs.mkdirSync(other);
      service.createSetupDatabase(dbDir);
      service.createSetupDatabase(path.join(other, ".romperdb"));
      service.markSetupComplete(target);

      const results = service.cleanupUnfinishedSetups(target);

      expect(results.map((r) => r.targetPath)).toEqual([other]);
      expect(fs.existsSync(dbDir)).toBe(true);
      expect(fs.existsSync(path.join(other, ".romperdb"))).toBe(false);
    });

    it("never touches a store it didn't create", () => {
      makeExistingStore();
      expect(service.cleanupUnfinishedSetups(null)).toEqual([]);
      expect(fs.existsSync(dbDir)).toBe(true);
    });
  });
});

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CARD_NOT_RESPONDING_SETUP_MESSAGE,
  CARD_OPERATION_TIMEOUT_MS,
  cardWatchdogSettings,
} from "../../services/cardWatchdog";
import {
  checkDiskSpace,
  checkDiskSpaceSufficient,
  checkPathWritable,
  ServicePathManager,
} from "../fileSystemUtils";

// The real file system, with every call recorded
vi.mock("node:fs", async (importOriginal) =>
  vi.mockObject(await importOriginal<typeof import("node:fs")>(), {
    spy: true,
  }),
);

describe("fileSystemUtils", () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "romper-fs-utils-"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(dir, { force: true, recursive: true });
  });

  describe("ServicePathManager", () => {
    it("keeps the database in .romperdb inside the store", () => {
      expect(ServicePathManager.getDbPath("/music")).toBe(
        path.join("/music", ".romperdb"),
      );
    });

    it.each([
      { env: "", expected: "/saved", saved: "/saved" },
      { env: "", expected: null, saved: undefined },
      { env: "", expected: null, saved: null },
      { env: "", expected: null, saved: "" },
      { env: "/env", expected: "/env", saved: "/saved" },
      { env: "/env", expected: "/env", saved: null },
      { env: "  ", expected: "/saved", saved: "/saved" },
    ])(
      "takes the store from ROMPER_LOCAL_PATH=$env and the saved $saved as $expected",
      ({ env, expected, saved }) => {
        vi.stubEnv("ROMPER_LOCAL_PATH", env);

        expect(
          ServicePathManager.getLocalStorePath({ localStorePath: saved }),
        ).toBe(expected);
      },
    );
  });

  describe("checkDiskSpace", () => {
    /** The disk says it has `blocks` blocks of 4 KB left */
    function freeBlocks(blocks: number) {
      vi.mocked(fs.promises.statfs).mockResolvedValue({
        bavail: blocks,
        bsize: 4096,
      } as unknown as fs.StatsFs);
    }

    it("counts the bytes the folder's disk has left", async () => {
      freeBlocks(10);

      expect(await checkDiskSpace(dir)).toEqual({
        availableBytes: 40960,
        sufficient: true,
      });
      expect(fs.promises.statfs).toHaveBeenCalledWith(dir);
    });

    it("asks the real disk, for a folder that isn't there yet through its parent", async () => {
      const result = await checkDiskSpace(path.join(dir, "new"));

      expect(result.sufficient).toBe(true);
      expect(result.availableBytes).toBeGreaterThan(0);
      expect(fs.promises.statfs).toHaveBeenCalledWith(dir);
    });

    it("fails when the parent isn't there either", async () => {
      expect(await checkDiskSpace(path.join(dir, "no", "such"))).toEqual({
        availableBytes: 0,
        error: "Path does not exist",
        sufficient: false,
      });
    });

    it.each([
      { required: 40960, sufficient: true },
      { required: 40961, sufficient: false },
    ])(
      "with 40960 bytes left, $required is sufficient: $sufficient",
      async ({ required, sufficient }) => {
        freeBlocks(10);

        expect(await checkDiskSpaceSufficient(dir, required)).toEqual({
          availableBytes: 40960,
          requiredBytes: required,
          sufficient,
        });
      },
    );

    it("says why the check failed", async () => {
      vi.mocked(fs.promises.statfs).mockRejectedValue(new Error("I/O error"));

      expect(await checkDiskSpaceSufficient(dir, 1)).toEqual({
        availableBytes: 0,
        error: "Disk space check failed: I/O error",
        requiredBytes: 1,
        sufficient: false,
      });
    });
  });

  describe("checkPathWritable", () => {
    it.each(["", "future-file.txt"])(
      "writes and removes a test file in the folder of '%s'",
      async (name) => {
        expect(await checkPathWritable(path.join(dir, name))).toEqual({
          writable: true,
        });
        expect(fs.promises.writeFile).toHaveBeenCalledWith(
          expect.stringContaining(path.join(dir, ".romper-write-test-")),
          "",
        );
        expect(fs.readdirSync(dir)).toEqual([]);
      },
    );

    it("fails for a folder that isn't there", async () => {
      expect(await checkPathWritable(path.join(dir, "no", "such"))).toEqual({
        error: `Directory does not exist: ${path.join(dir, "no")}`,
        writable: false,
      });
    });

    it("says why it can't write", async () => {
      vi.mocked(fs.promises.writeFile).mockRejectedValue(new Error("EACCES"));

      expect(await checkPathWritable(dir)).toEqual({
        error: "Cannot write to path: EACCES",
        writable: false,
      });
    });
  });

  // #724: the setup wizard checks the folder it sets up in, which could be
  // on a card whose driver stopped responding (#653). A synchronous call
  // would block the main process, so each check is asynchronous and the
  // card watchdog gives up on one that never finishes.
  describe("[UC-01] [Q-01] a folder that stops responding (#724)", () => {
    const never = () => new Promise<never>(() => undefined);

    beforeEach(() => {
      cardWatchdogSettings.timeoutMs = 20;
    });

    afterEach(() => {
      cardWatchdogSettings.timeoutMs = CARD_OPERATION_TIMEOUT_MS;
    });

    it.each(["stat", "writeFile"] as const)(
      "the writable check gives up on a %s that never ends",
      async (call) => {
        vi.mocked(fs.promises[call]).mockImplementation(never);

        expect(await checkPathWritable(dir)).toEqual({
          error: CARD_NOT_RESPONDING_SETUP_MESSAGE,
          writable: false,
        });
      },
    );

    it("the disk space check says the card stopped responding", async () => {
      vi.mocked(fs.promises.statfs).mockImplementation(never);

      expect(await checkDiskSpaceSufficient(dir, 1024)).toMatchObject({
        error: CARD_NOT_RESPONDING_SETUP_MESSAGE,
        sufficient: false,
      });
    });

    it("touches the folder only through fs.promises", async () => {
      await checkPathWritable(dir);
      await checkDiskSpaceSufficient(dir, 1);

      for (const sync of [
        fs.existsSync,
        fs.statSync,
        fs.statfsSync,
        fs.writeFileSync,
        fs.unlinkSync,
      ]) {
        expect(sync).not.toHaveBeenCalled();
      }
    });
  });
});

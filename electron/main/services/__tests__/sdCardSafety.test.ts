import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CARD_OPERATION_TIMEOUT_MS,
  CardNotRespondingError,
  CardRemovedError,
  cardWatchdogSettings,
} from "../cardWatchdog";
import {
  cardFailureCause,
  findStaleCardEntries,
  getSdCardDialogDefaultPath,
  needsTargetConfirmation,
  reachesDeviceSaveFolder,
  removeAppleDoubleCompanion,
  removeCardEntries,
  unreviewedCardEntries,
  validateSdCardTarget,
} from "../sdCardSafety";

const isWindows = process.platform === "win32";
const isCaseInsensitive =
  process.platform === "darwin" || process.platform === "win32";

describe("[UC-34] sdCardSafety", () => {
  let root: string;
  let store: string;
  let card: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "romper-sdcard-safety-"));
    store = path.join(root, "local-store");
    card = path.join(root, "sd-card");
    fs.mkdirSync(path.join(store, ".romperdb"), { recursive: true });
    fs.mkdirSync(card, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(root, { force: true, recursive: true });
  });

  describe("cardFailureCause", () => {
    it("is the card's removal when the card is gone", async () => {
      fs.rmSync(card, { recursive: true });

      expect(await cardFailureCause(new Error("EIO"), card)).toBeInstanceOf(
        CardRemovedError,
      );
    });

    it("is the error itself while the card is there", async () => {
      const error = new Error("ENOSPC");

      expect(await cardFailureCause(error, card)).toBe(error);
    });

    it("keeps a card that stopped responding as it is", async () => {
      fs.rmSync(card, { recursive: true });
      const error = new CardNotRespondingError();

      expect(await cardFailureCause(error, card)).toBe(error);
    });
  });

  describe("validateSdCardTarget", () => {
    it("accepts a separate SD card folder", async () => {
      expect(await validateSdCardTarget(card, [store])).toEqual({ ok: true });
    });

    it("accepts a separate folder that does not exist yet", async () => {
      expect(
        await validateSdCardTarget(path.join(root, "not-yet-created"), [store]),
      ).toEqual({ ok: true });
    });

    it("ignores empty protected paths", async () => {
      expect(await validateSdCardTarget(card, ["", store])).toEqual({
        ok: true,
      });
    });

    it("rejects an empty or relative path", async () => {
      expect((await validateSdCardTarget("", [store])).ok).toBe(false);
      expect((await validateSdCardTarget("relative/card", [store])).ok).toBe(
        false,
      );
    });

    it("rejects the filesystem root", async () => {
      const result = await validateSdCardTarget(path.parse(os.homedir()).root, [
        store,
      ]);
      expect(result.ok).toBe(false);
    });

    it("rejects the home folder", async () => {
      const result = await validateSdCardTarget(os.homedir(), [store]);
      expect(result.ok).toBe(false);
      expect(result.reason).toMatch(/home folder/);
    });

    it("rejects a folder above the home folder", async () => {
      const result = await validateSdCardTarget(path.dirname(os.homedir()), [
        store,
      ]);
      expect(result.ok).toBe(false);
    });

    it.runIf(process.platform !== "win32")(
      "[Q-03] rejects the folder volumes are mounted in, not a card inside it (#897)",
      async () => {
        const user = os.userInfo().username;
        const folders =
          process.platform === "darwin"
            ? ["/Volumes", "/volumes/"]
            : ["/media", `/media/${user}`, `/run/media/${user}/`];
        for (const folder of folders) {
          const result = await validateSdCardTarget(folder, [store]);
          expect(result.reason, folder).toMatch(/Choose the card inside it/);
        }
        expect(
          await validateSdCardTarget(`${folders[1]}/RAMPLE-TEST`, [store]),
        ).toEqual({ ok: true });
      },
    );

    it("rejects the local store itself", async () => {
      const result = await validateSdCardTarget(store, [store]);
      expect(result.ok).toBe(false);
      expect(result.reason).toMatch(/overlaps the local store/);
    });

    it("rejects a folder inside the local store", async () => {
      const inside = path.join(store, "A0");
      fs.mkdirSync(inside);
      expect((await validateSdCardTarget(inside, [store])).ok).toBe(false);
    });

    it("rejects a folder that contains the local store", async () => {
      expect((await validateSdCardTarget(root, [store])).ok).toBe(false);
    });

    it("checks every protected store, not just the first", async () => {
      const other = path.join(root, "other-store");
      fs.mkdirSync(other);
      expect((await validateSdCardTarget(other, [store, other])).ok).toBe(
        false,
      );
    });

    it("does not treat a sibling with a shared name prefix as inside the store", async () => {
      const sibling = `${store}-backup`;
      fs.mkdirSync(sibling);
      expect(await validateSdCardTarget(sibling, [store])).toEqual({
        ok: true,
      });
    });

    it.skipIf(isWindows)(
      "rejects a symlink that points at the local store",
      async () => {
        const link = path.join(root, "card-link");
        fs.symlinkSync(store, link);
        expect((await validateSdCardTarget(link, [store])).ok).toBe(false);
      },
    );

    it.skipIf(!isCaseInsensitive)(
      "compares paths case-insensitively where the filesystem does",
      async () => {
        expect(
          (await validateSdCardTarget(store.toUpperCase(), [store])).ok,
        ).toBe(false);
      },
    );

    it("[UC-34] says the card stopped responding when its path never resolves (#656)", async () => {
      const realpath = vi
        .spyOn(fs.promises, "realpath")
        .mockReturnValue(new Promise<string>(() => undefined));
      cardWatchdogSettings.timeoutMs = 20;
      try {
        await expect(validateSdCardTarget(card, [store])).rejects.toThrow(
          CardNotRespondingError,
        );
      } finally {
        cardWatchdogSettings.timeoutMs = CARD_OPERATION_TIMEOUT_MS;
        realpath.mockRestore();
      }
    });
  });

  describe("findStaleCardEntries", () => {
    const write = (relative: string) => {
      fs.mkdirSync(path.dirname(path.join(card, relative)), {
        recursive: true,
      });
      fs.writeFileSync(path.join(card, relative), "x");
    };
    const contents = (
      kits: Record<string, string[]>,
      bankFiles: string[] = [],
    ) => ({ bankFiles, kits: new Map(Object.entries(kits)) });

    it("lists kit folders the store doesn't have", async () => {
      write("A0/1-01 kick.wav");
      write("B3/1-01 old.wav");

      expect(
        await findStaleCardEntries(card, contents({ A0: ["1-01 kick.wav"] })),
      ).toEqual(["B3"]);
    });

    it("[UC-34] lists macOS's ._ files in kit folders, and leaves its root folders alone (#653)", async () => {
      write("A0/1-01 kick.wav");
      write("A0/._1-01 kick.wav");
      write("._A0");
      write(".fseventsd/fseventsd-uuid");
      write(".Spotlight-V100/Store-V2/x");
      write(".Trashes/501/x");
      write("._.Trashes");

      expect(
        await findStaleCardEntries(card, contents({ A0: ["1-01 kick.wav"] })),
      ).toEqual([path.join("A0", "._1-01 kick.wav")]);
    });

    it("[UC-34] keeps a quarantined kit's folder and everything in it (#537)", async () => {
      write("A0/1-01 kick.wav");
      write("A0/2-01 old snare.wav");
      write("B3/1-01 old.wav");

      expect(
        await findStaleCardEntries(card, {
          ...contents({}),
          keepKits: ["a0"],
        }),
      ).toEqual(["B3"]);
    });

    it("lists files and folders inside a kit that the store doesn't have", async () => {
      write("A0/1-01 kick.wav");
      write("A0/1-02 removed.wav");
      write("A0/2/old layout.wav");
      write("A0/.DS_Store");

      expect(
        await findStaleCardEntries(card, contents({ A0: ["1-01 kick.wav"] })),
      ).toEqual([
        path.join("A0", ".DS_Store"),
        path.join("A0", "1-02 removed.wav"),
        path.join("A0", "2"),
      ]);
    });

    it("lists bank name files for banks without a name", async () => {
      write("A - ALWIS.rtf");
      write("B - OLD NAME.rtf");

      expect(
        await findStaleCardEntries(card, contents({}, ["A - ALWIS.rtf"])),
      ).toEqual(["B - OLD NAME.rtf"]);
    });

    it("compares names ignoring case, as FAT32 does", async () => {
      write("a0/1-01 KICK.wav");
      write("A - alwis.RTF");

      expect(
        await findStaleCardEntries(
          card,
          contents({ A0: ["1-01 kick.wav"] }, ["A - ALWIS.rtf"]),
        ),
      ).toEqual([]);
    });

    // macOS lists the names on a FAT32 or exFAT card decomposed (e + a
    // combining accent), whatever form they were written in. Compared as
    // they came, the sample a write had just put there was "stale" and the
    // same write removed it (#881).
    describe("[Q-04] names with accents (#881)", () => {
      const composed = "Café"; // as the database usually holds it
      const decomposed = "Café"; // as macOS lists it on a card

      it("keeps a sample the card lists in decomposed form", async () => {
        write(`A0/1-01 ${decomposed}.wav`);
        write("A0/1-02 kick.wav");

        expect(
          await findStaleCardEntries(
            card,
            contents({ A0: [`1-01 ${composed}.wav`, "1-02 kick.wav"] }),
          ),
        ).toEqual([]);
      });

      it("keeps a sample the store holds in decomposed form", async () => {
        write(`A0/1-01 ${composed}.wav`);

        expect(
          await findStaleCardEntries(
            card,
            contents({ A0: [`1-01 ${decomposed}.wav`] }),
          ),
        ).toEqual([]);
      });

      it("keeps a bank name file the card lists in decomposed form", async () => {
        write(`A - ${decomposed}.rtf`);

        expect(
          await findStaleCardEntries(
            card,
            contents({}, [`A - ${composed}.rtf`]),
          ),
        ).toEqual([]);
      });

      it("still lists a file whose name only looks alike", async () => {
        write("A0/1-01 Cafe.wav");

        expect(
          await findStaleCardEntries(
            card,
            contents({ A0: [`1-01 ${composed}.wav`] }),
          ),
        ).toEqual([path.join("A0", "1-01 Cafe.wav")]);
      });

      // A card that keeps both spellings as two files (FAT32 on Linux)
      // holds the file the write wrote and an older copy: one layer, not two
      it("lists the other spelling when the card holds both", async () => {
        const wanted = `1-01 ${composed}.wav`;
        const other = `1-01 ${decomposed}.wav`;
        const bank = `A - ${composed}.rtf`;
        const otherBank = `A - ${decomposed}.rtf`;
        const dirent = (name: string, isFile: boolean) =>
          ({ isDirectory: () => !isFile, isFile: () => isFile, name }) as never;
        const readdir = vi.spyOn(fs.promises, "readdir");
        readdir.mockImplementation((async (dir: string) =>
          dir === card
            ? [dirent("A0", false), dirent(bank, true), dirent(otherBank, true)]
            : [other, wanted.toUpperCase()]) as never);

        try {
          expect(
            await findStaleCardEntries(
              card,
              contents({ A0: [wanted] }, [bank]),
            ),
          ).toEqual([otherBank, path.join("A0", other)]);
        } finally {
          readdir.mockRestore();
        }
      });
    });

    it("leaves everything that isn't Rample content", async () => {
      write("_save/A0.rpl");
      write("Documents/1kick.wav");
      write("A100/1kick.wav");
      // Not a kit folder by the card's rule, though Ä is a capital (#573)
      write("Ä1/1kick.wav");
      write("notes.txt");
      write("readme.rtf");
      write("D7");

      expect(await findStaleCardEntries(card, contents({}))).toEqual([]);
    });

    it.skipIf(isWindows)(
      "never follows a symlink named like a kit",
      async () => {
        const outside = path.join(root, "outside");
        fs.mkdirSync(outside);
        fs.writeFileSync(path.join(outside, "precious.wav"), "x");
        fs.symlinkSync(outside, path.join(card, "C3"));

        expect(await findStaleCardEntries(card, contents({}))).toEqual([]);
      },
    );

    it("returns nothing for a card that doesn't exist", async () => {
      expect(
        await findStaleCardEntries(path.join(root, "missing"), contents({})),
      ).toEqual([]);
    });
  });

  describe("[Q-03] needsTargetConfirmation (#897)", () => {
    const put = (name: string) => {
      fs.mkdirSync(path.dirname(path.join(card, name)), { recursive: true });
      fs.writeFileSync(path.join(card, name), "x");
    };

    it("doesn't ask about a folder with nothing in it to lose", async () => {
      expect(await needsTargetConfirmation(path.join(root, "none"))).toBe(
        false,
      );
      expect(await needsTargetConfirmation(card)).toBe(false);
      put(".DS_Store");
      put("System Volume Information/IndexerVolumeGuid");
      expect(await needsTargetConfirmation(card)).toBe(false);
    });

    it.each(["_save/A0.rpl", "A - ALWIS.rtf", "b7/1 KICK.WAV"])(
      "doesn't ask about a folder with %s in it",
      async (name) => {
        put("notes.txt");
        expect(await needsTargetConfirmation(card)).toBe(true);
        put(name);
        expect(await needsTargetConfirmation(card)).toBe(false);
      },
    );

    it("asks when kit-named folders hold no kit's samples", async () => {
      put("A1/invoice.pdf");
      put("B2/holiday.wav");
      expect(await needsTargetConfirmation(card)).toBe(true);
    });
  });

  describe("[Q-03] unreviewedCardEntries (#884)", () => {
    it("lists what the user didn't see, but not what the write replaces", () => {
      const contents = {
        bankFiles: ["A - Café.rtf".normalize("NFC")],
        kits: new Map([["A0", ["1-01 Café.wav".normalize("NFC")]]]),
      };
      const inKit = (name: string) => path.join("A0", name);

      expect(
        unreviewedCardEntries(
          [
            "A - Café.rtf".normalize("NFD"),
            inKit("1-01 Café.wav".normalize("NFD")),
            inKit("1-02 seen.wav"),
            inKit("1-03 new.wav"),
            inKit("romper-0123abcd.old"),
            inKit("romper-0123abcd.tmp"),
            "Z9",
          ],
          [inKit("1-02 seen.wav")],
          contents,
        ),
      ).toEqual([inKit("1-03 new.wav"), inKit("romper-0123abcd.old"), "Z9"]);
    });
  });

  describe("removeCardEntries", () => {
    it("removes the listed files and folders, and nothing else", async () => {
      fs.mkdirSync(path.join(card, "A0", "2"), { recursive: true });
      fs.writeFileSync(path.join(card, "A0", "2", "old.wav"), "x");
      fs.writeFileSync(path.join(card, "A0", "1-01 kick.wav"), "x");
      fs.mkdirSync(path.join(card, "B3"));
      fs.writeFileSync(path.join(card, "B - OLD.rtf"), "x");

      const result = await removeCardEntries(card, [
        path.join("A0", "2"),
        "B3",
        "B - OLD.rtf",
      ]);

      expect(result).toEqual({ refused: [], removed: 3 });
      expect(fs.readdirSync(card)).toEqual(["A0"]);
      expect(fs.readdirSync(path.join(card, "A0"))).toEqual(["1-01 kick.wav"]);
    });

    it.skipIf(isWindows)(
      "removes a symlink inside a kit without touching its target",
      async () => {
        const outside = path.join(root, "outside");
        fs.mkdirSync(outside);
        fs.writeFileSync(path.join(outside, "precious.wav"), "x");
        fs.mkdirSync(path.join(card, "A0"));
        fs.symlinkSync(outside, path.join(card, "A0", "linked"));

        await removeCardEntries(card, [path.join("A0", "linked")]);

        expect(fs.existsSync(path.join(card, "A0", "linked"))).toBe(false);
        expect(fs.existsSync(path.join(outside, "precious.wav"))).toBe(true);
      },
    );

    it.runIf(process.platform === "darwin")(
      "[UC-34] removes the ._ file macOS made beside a written file (#653)",
      async () => {
        fs.mkdirSync(path.join(card, "A0"));
        fs.writeFileSync(path.join(card, "A0", "1-01 kick.wav"), "x");
        fs.writeFileSync(path.join(card, "A0", "._1-01 kick.wav"), "x");

        await removeAppleDoubleCompanion(
          path.join(card, "A0", "1-01 kick.wav"),
        );
        // And there's nothing to do when there's no ._ file
        await removeAppleDoubleCompanion(
          path.join(card, "A0", "1-01 kick.wav"),
        );

        expect(fs.readdirSync(path.join(card, "A0"))).toEqual([
          "1-01 kick.wav",
        ]);
      },
    );

    it.skipIf(process.platform === "darwin")(
      "leaves ._ files alone where macOS doesn't make them",
      async () => {
        fs.mkdirSync(path.join(card, "A0"));
        fs.writeFileSync(path.join(card, "A0", "._1-01 kick.wav"), "x");

        await removeAppleDoubleCompanion(
          path.join(card, "A0", "1-01 kick.wav"),
        );

        expect(fs.readdirSync(path.join(card, "A0"))).toEqual([
          "._1-01 kick.wav",
        ]);
      },
    );

    it("reports each removal and stops between entries when told to (#653)", async () => {
      for (const kit of ["B1", "B2", "B3"]) fs.mkdirSync(path.join(card, kit));
      const reported: string[] = [];

      const { removed } = await removeCardEntries(card, ["B1", "B2", "B3"], {
        onRemoved: (count, total) => reported.push(`${count}/${total}`),
        shouldStop: () => reported.length === 2,
      });

      expect(removed).toBe(2);
      expect(reported).toEqual(["1/3", "2/3"]);
      expect(fs.readdirSync(card)).toEqual(["B3"]);
    });

    it("says the card stopped responding when a removal never finishes (#653)", async () => {
      fs.mkdirSync(path.join(card, "B1"));
      const rm = vi
        .spyOn(fs.promises, "rm")
        .mockReturnValue(new Promise<void>(() => undefined));
      cardWatchdogSettings.timeoutMs = 20;
      try {
        await expect(removeCardEntries(card, ["B1", "B2"])).rejects.toThrow(
          CardNotRespondingError,
        );
        // It gave up on the first entry and didn't start the next
        expect(rm).toHaveBeenCalledTimes(1);
      } finally {
        cardWatchdogSettings.timeoutMs = CARD_OPERATION_TIMEOUT_MS;
        rm.mockRestore();
      }
    });
  });

  describe("[Q-04] [UC-34] the Rample's _save folder (#787)", () => {
    const write = (relative: string) => {
      fs.mkdirSync(path.dirname(path.join(card, relative)), {
        recursive: true,
      });
      fs.writeFileSync(path.join(card, relative), "rample");
    };

    it.each([
      "_save",
      "_SAVE",
      path.join("_save", "A0.rpl"),
      path.join("_Save", "settings.rpl"),
      path.join("A0", "..", "_save", "A0.rpl"),
      // Windows drops trailing dots and spaces: `_save.` opens `_save`
      "_save.",
      "_save ",
      // The card itself, and anything outside it, hold the folder
      "",
      ".",
      "..",
      path.join("..", "elsewhere"),
    ])("refuses %j", (entry) => {
      expect(reachesDeviceSaveFolder(card, entry)).toBe(true);
    });

    it("refuses an absolute path at or under the folder", () => {
      expect(reachesDeviceSaveFolder(card, path.join(card, "_save"))).toBe(
        true,
      );
      expect(
        reachesDeviceSaveFolder(card, path.join(card, "_save", "L1.rpl")),
      ).toBe(true);
      expect(
        reachesDeviceSaveFolder(card, path.join(card, "A0", "1-01 kick.wav")),
      ).toBe(false);
    });

    it.each([
      "A0",
      path.join("A0", "1-01 kick.wav"),
      // Only the folder at the card root is the device's
      path.join("A0", "_save"),
      "_saved",
      "save",
      "A - ALWIS.rtf",
    ])("allows %j", (entry) => {
      expect(reachesDeviceSaveFolder(card, entry)).toBe(false);
    });

    it("never lists the folder or anything in it as stale", async () => {
      write("_save/A0.rpl");
      write("_save/settings.rpl");
      write("B3/1-01 old.wav");

      expect(
        await findStaleCardEntries(card, {
          bankFiles: [],
          kits: new Map(),
        }),
      ).toEqual(["B3"]);
    });

    it("refuses a removal list that names the folder or its files, and removes the rest", async () => {
      write("_save/A0.rpl");
      write("_save/settings.rpl");
      write("B3/1-01 old.wav");
      const reported: string[] = [];
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      try {
        const result = await removeCardEntries(
          card,
          [
            "_save",
            path.join("_SAVE", "settings.rpl"),
            "B3",
            path.join("B3", "..", "_save", "A0.rpl"),
            ".",
          ],
          { onRemoved: (count, total) => reported.push(`${count}/${total}`) },
        );

        expect(result).toEqual({
          refused: [
            "_save",
            path.join("_SAVE", "settings.rpl"),
            path.join("B3", "..", "_save", "A0.rpl"),
            ".",
          ],
          removed: 1,
        });
        // The refusal is reported, and only the allowed entry counted
        expect(warn).toHaveBeenCalledTimes(1);
        expect(reported).toEqual(["1/1"]);
      } finally {
        warn.mockRestore();
      }
      expect(fs.readdirSync(card)).toEqual(["_save"]);
      expect(fs.readdirSync(path.join(card, "_save")).sort()).toEqual([
        "A0.rpl",
        "settings.rpl",
      ]);
      expect(fs.readFileSync(path.join(card, "_save", "A0.rpl"), "utf8")).toBe(
        "rample",
      );
    });
  });

  describe("getSdCardDialogDefaultPath", () => {
    it("opens at /Volumes on macOS", () => {
      if (process.platform !== "darwin") return;
      expect(getSdCardDialogDefaultPath()).toBe("/Volumes");
    });

    it("always returns an existing folder", () => {
      const result = getSdCardDialogDefaultPath();
      expect(fs.statSync(result).isDirectory()).toBe(true);
    });
  });
});

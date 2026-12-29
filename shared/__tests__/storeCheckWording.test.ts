import { describe, expect, it } from "vitest";

import type { StoreCheckKitFinding } from "../electronApi";

import { createStoreCheckFinding } from "../../tests/factories/storeCheck.factory";
import {
  COPY_BACK_LABEL,
  describeCopiesChanged,
  describeCopyChanged,
  describeDrive,
  describeDriveNotConnected,
  describeDriveNotResponding,
  describeFindMissingFilesButton,
  describeFixedSamples,
  describeFixingSamples,
  describeFolderMissing,
  describeFoundFile,
  describeFoundPossibleFile,
  describeFoundSeveralFiles,
  describeKitBadge,
  describeKitsNeedAttention,
  describeMissingFiles,
  describeNewMissingFiles,
  describeNotFound,
  describeRemovedMissingSamples,
  describeRemoveMissingSamples,
  describeRemoveMissingSamplesButton,
  describeRestoredMissingFile,
  describeRestoredMissingFiles,
  describeScanKit,
  describeSearchFolderPrompt,
  describeSearchIncomplete,
  describeStatusBarItem,
  describeUntrackedFiles,
  FIND_MISSING_FILES_LABEL,
  hasKitBadge,
  LIBRARY_CHECK_EMPTY,
  LIBRARY_CHECK_HEADINGS,
  POSSIBLE_MATCH_NOTE,
  REMOVE_MISSING_SAMPLES_LABEL,
  SCAN_KIT_LABEL,
  summarizeStoreCheck,
  USE_THIS_FILE_LABEL,
} from "../storeCheckWording";

const finding = (overrides: Partial<StoreCheckKitFinding> = {}) =>
  createStoreCheckFinding({ kitName: "A3", ...overrides });

// These pin the wording so a change to it is deliberate.
describe("[UC-05] [Q-06] store check wording (#824)", () => {
  describe("the Scan kit fix (#821)", () => {
    it("reads 'Scan kit' exactly, as approved", () => {
      expect(SCAN_KIT_LABEL).toBe("Scan kit");
    });

    it("names the kit in the button's accessible name, keeping the label first", () => {
      expect(describeScanKit("A3")).toBe("Scan kit A3");
    });
  });

  describe("[UC-05] Find all missing files", () => {
    const fixed = (
      overrides: Partial<Parameters<typeof describeFixedSamples>[0]>,
    ) =>
      describeFixedSamples({
        fixed: 0,
        folderName: "Samples",
        found: false,
        kits: 0,
        left: 0,
        ...overrides,
      });

    it("says how many samples it fixed and how many are left", () => {
      expect(describeFixingSamples(1)).toBe("Fixing 1 sample…");
      expect(fixed({ fixed: 41, kits: 12 })).toBe(
        "Fixed 41 samples in 12 kits.",
      );
      expect(fixed({ fixed: 1, kits: 1, left: 1 })).toBe(
        "Fixed 1 sample in 1 kit. 1 is still missing, listed below.",
      );
      expect(fixed({ fixed: 41, kits: 12, left: 3 })).toBe(
        "Fixed 41 samples in 12 kits. 3 are still missing, listed below.",
      );
    });

    it("says why it fixed none", () => {
      expect(fixed({ found: true, left: 2 })).toBe(
        "No clear matches to fix. What was found is listed under each kit.",
      );
      expect(fixed({ left: 2 })).toBe("No missing files found in Samples.");
    });

    it("names its undo, and the copies undo left", () => {
      expect(describeRestoredMissingFiles(41)).toBe("Fix 41 missing samples");
      expect(describeRestoredMissingFiles(1)).toBe("Fix 1 missing sample");
      expect(describeCopiesChanged(["kick.wav"])).toBe(
        describeCopyChanged("kick.wav"),
      );
      expect(describeCopiesChanged(["a.wav", "b.wav"])).toBe(
        "2 files have changed since Romper copied them, so they weren't removed.",
      );
    });
  });

  describe("[UC-05] Find missing files (#823)", () => {
    it("uses the approved button, prompt, result, restore and undo words", () => {
      expect(FIND_MISSING_FILES_LABEL).toBe("Find missing files…");
      expect(describeFindMissingFilesButton("A3")).toBe(
        "Find missing files… A3",
      );
      expect(describeSearchFolderPrompt(["kick.wav"])).toBe(
        "Choose a folder to search for kick.wav",
      );
      expect(describeFoundFile("kick.wav", "Samples/Drums")).toBe(
        "Found kick.wav in Samples/Drums.",
      );
      expect(describeFoundSeveralFiles(2, "kick.wav")).toBe(
        "Found 2 files named kick.wav. Choose one.",
      );
      expect(describeNotFound("kick.wav", "Samples")).toBe(
        "No copy of kick.wav found in Samples.",
      );
      expect(COPY_BACK_LABEL).toBe("Copy back");
      expect(USE_THIS_FILE_LABEL).toBe("Use this file");
      expect(describeCopyChanged("kick.wav")).toBe(
        "kick.wav has changed since Romper copied it, so it wasn't removed.",
      );
    });

    // Approved on #823 (2026-11-07)
    it("words the strings approved on #823", () => {
      expect(describeSearchFolderPrompt(["a.wav", "b.wav", "c.wav"])).toBe(
        "Choose a folder to search for 3 missing files",
      );
      expect(describeFoundPossibleFile("kick.wav", "Samples/Old")).toBe(
        "Found a file named kick.wav in Samples/Old, but its size or format is different.",
      );
      expect(POSSIBLE_MATCH_NOTE).toBe("Different size or format");
      expect(describeSearchIncomplete("limit", "Samples")).toBe(
        "Samples has too many files to search them all. Choose a folder inside it.",
      );
      expect(describeSearchIncomplete("notResponding", "Samples")).toBe(
        "A drive didn't respond, so some folders weren't searched.",
      );
      expect(describeRestoredMissingFile("copy", "kick.wav")).toBe(
        "Copy back kick.wav",
      );
      expect(describeRestoredMissingFile("repoint", "loop.wav")).toBe(
        "Use this file for loop.wav",
      );
    });
  });

  describe("[UC-05] Remove missing samples (#822)", () => {
    it("labels the button, and names it for its kit as Scan kit is", () => {
      expect(REMOVE_MISSING_SAMPLES_LABEL).toBe("Remove missing samples");
      expect(describeRemoveMissingSamplesButton("A3")).toBe(
        "Remove missing samples A3",
      );
    });

    it("asks in the popover, with the count and the kit, singular for one", () => {
      expect(describeRemoveMissingSamples(2, "A3")).toBe(
        "Remove 2 missing samples from A3? You can undo this. Your next write also removes them from the card.",
      );
      expect(describeRemoveMissingSamples(1, "A3")).toBe(
        "Remove 1 missing sample from A3? You can undo this. Your next write also removes it from the card.",
      );
    });

    it("names the removal for undo in the popover's words", () => {
      expect(describeRemovedMissingSamples(2, "A3")).toBe(
        "Remove 2 missing samples from A3",
      );
      expect(describeRemovedMissingSamples(1, "A3")).toBe(
        "Remove 1 missing sample from A3",
      );
    });
  });

  describe("the badge", () => {
    it("says how many sample files aren't found", () => {
      expect(describeKitBadge(finding({ missing: 2 }))).toBe(
        "2 sample files not found",
      );
    });

    it("says how many files in the folder aren't in the kit, and how to add them", () => {
      expect(describeKitBadge(finding({ untracked: ["a", "b", "c"] }))).toBe(
        "3 files in this kit's folder aren't in the kit. Scan the kit to add them.",
      );
    });

    it("says both when a kit has both", () => {
      expect(
        describeKitBadge(
          finding({ missing: 2, untracked: ["a.wav", "b.wav", "c.wav"] }),
        ),
      ).toBe(
        "2 sample files not found; 3 files in the folder aren't in the kit",
      );
    });

    it("says a read-only kit's folder is missing, when that is all there is", () => {
      expect(describeKitBadge(finding({ folderMissing: true }))).toBe(
        "A3's folder is missing from your library.",
      );
    });

    it("counts the files when the folder is missing too: its samples read as not found", () => {
      expect(
        describeKitBadge(finding({ folderMissing: true, missing: 4 })),
      ).toBe("4 sample files not found");
    });

    it("agrees with a count of one", () => {
      expect(describeMissingFiles(1)).toBe("1 sample file not found");
      expect(describeUntrackedFiles(1)).toBe(
        "1 file in this kit's folder isn't in the kit. Scan the kit to add it.",
      );
      expect(
        describeKitBadge(finding({ missing: 1, untracked: ["a.wav"] })),
      ).toBe("1 sample file not found; 1 file in the folder isn't in the kit");
    });

    it("is left off a kit with nothing to badge: a file that can't be read has the quarantine icon", () => {
      const unreadable = finding({ quarantined: true, unreadable: 1 });
      expect(describeKitBadge(unreadable)).toBeNull();
      expect(hasKitBadge(unreadable)).toBe(false);
      expect(describeKitBadge(finding())).toBeNull();
    });

    it("is left off a kit whose samples are on a drive that isn't connected or didn't respond", () => {
      expect(
        describeKitBadge(
          finding({
            notConnected: [{ samples: 3, volume: "/Volumes/SSD" }],
            notResponding: ["/Volumes/Slow"],
          }),
        ),
      ).toBeNull();
    });
  });

  describe("the notice", () => {
    it("names the status bar item by how many kits need attention", () => {
      expect(describeKitsNeedAttention(3)).toBe("3 kits need attention");
      expect(describeKitsNeedAttention(1)).toBe("1 kit needs attention");
    });

    it("tells once where the list is", () => {
      expect(describeNewMissingFiles(3)).toBe(
        "Romper found missing sample files in 3 kits. Open the list from the status bar.",
      );
      expect(describeNewMissingFiles(1)).toBe(
        "Romper found missing sample files in 1 kit. Open the list from the status bar.",
      );
    });

    it("names a kit with no folder", () => {
      expect(describeFolderMissing("A3")).toBe(
        "A3's folder is missing from your library.",
      );
    });
  });

  describe("the dialog and the status bar item (approved 2026-10-31)", () => {
    it("has the approved headings and empty line", () => {
      expect(LIBRARY_CHECK_HEADINGS).toEqual({
        missing: "Sample files not found",
        untracked: "Files not in the kit",
      });
      expect(LIBRARY_CHECK_EMPTY).toBe("No problems found.");
    });

    it("shows the kit count when kits need attention, even with drives", () => {
      expect(
        describeStatusBarItem(
          summarizeStoreCheck([
            finding({ missing: 1 }),
            finding({
              kitName: "B1",
              notConnected: [{ samples: 1, volume: "/Volumes/SSD" }],
            }),
          ]),
        ),
      ).toBe("1 kit needs attention");
    });

    it("shows the drive when that is all there is: not connected first", () => {
      const connected = { samples: 1, volume: "/Volumes/SSD" };
      expect(
        describeStatusBarItem(
          summarizeStoreCheck([
            finding({ notConnected: [connected], notResponding: ["/x"] }),
          ]),
        ),
      ).toBe("Drive not connected");
      expect(
        describeStatusBarItem(
          summarizeStoreCheck([finding({ notResponding: ["/Volumes/Slow"] })]),
        ),
      ).toBe("Drive not responding");
    });

    it("shows nothing when there is nothing to say", () => {
      expect(describeStatusBarItem(summarizeStoreCheck([]))).toBeNull();
      expect(
        describeStatusBarItem(
          summarizeStoreCheck([finding({ quarantined: true, unreadable: 1 })]),
        ),
      ).toBeNull();
    });
  });

  describe("drives", () => {
    it("names a drive that isn't connected, with what wasn't checked", () => {
      expect(
        describeDriveNotConnected({
          kits: 3,
          samples: 14,
          volume: "/Volumes/Samples SSD",
        }),
      ).toBe(
        `The drive "Samples SSD" isn't connected, so 14 samples in 3 kits weren't checked.`,
      );
      expect(
        describeDriveNotConnected({ kits: 1, samples: 1, volume: "/mnt/nas" }),
      ).toBe(
        `The drive "nas" isn't connected, so 1 sample in 1 kit wasn't checked.`,
      );
    });

    it("names a drive that didn't respond", () => {
      expect(describeDriveNotResponding("/Volumes/Samples SSD")).toBe(
        `The drive "Samples SSD" didn't respond, so some samples weren't checked.`,
      );
    });

    it.each([
      ["/Volumes/Samples SSD", "Samples SSD"],
      ["/media/pete/USB", "USB"],
      ["D:\\", "D:"],
      ["/", "/"],
    ])("calls %s %s", (volume, name) => {
      expect(describeDrive(volume)).toBe(name);
    });
  });

  describe("summarizeStoreCheck", () => {
    it("lists the kits with a badge in slot order, and totals each drive across kits", () => {
      const summary = summarizeStoreCheck([
        finding({
          kitName: "B1",
          notConnected: [{ samples: 3, volume: "/Volumes/SSD" }],
          untracked: ["1 x.wav"],
        }),
        finding({ kitName: "A10", missing: 1 }),
        finding({ kitName: "A2", missing: 2 }),
        finding({ kitName: "A5", quarantined: true, unreadable: 1 }),
        finding({
          kitName: "C0",
          notConnected: [
            { samples: 11, volume: "/Volumes/SSD" },
            { samples: 0, volume: "/Volumes/Empty" },
          ],
          notResponding: ["/Volumes/Slow"],
        }),
      ]);

      expect(summary.attention.map((kit) => kit.kitName)).toEqual([
        "A2",
        "A10",
        "B1",
      ]);
      expect(summary.notConnected).toEqual([
        { kits: 2, samples: 14, volume: "/Volumes/SSD" },
      ]);
      expect(summary.notResponding).toEqual(["/Volumes/Slow"]);
    });

    it("is empty when nothing was found", () => {
      expect(summarizeStoreCheck([])).toEqual({
        attention: [],
        notConnected: [],
        notResponding: [],
      });
    });
  });
});

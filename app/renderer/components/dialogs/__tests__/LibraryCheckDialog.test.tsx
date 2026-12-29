import type {
  FindAllMissingFilesResult,
  KitMissingFiles,
} from "@romper/shared/electronApi";

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStoreCheckFinding } from "../../../../../tests/factories/storeCheck.factory";
import { createMockSettings } from "../../../../../tests/mocks/settings";
import { storeCheckStore } from "../../hooks/kit-management/storeCheckStore";
import { MessageDisplayContext } from "../../MessageDisplayContext";
import StatusBar from "../../StatusBar";
import LibraryCheckDialog from "../LibraryCheckDialog";

const settings = vi.hoisted(() => ({ confirmDestructiveActions: true }));

vi.mock("../../../utils/SettingsContext", () => ({
  useConfirmDestructiveActions: () => settings.confirmDestructiveActions,
  useSettings: () =>
    createMockSettings({
      isDarkMode: false,
      localStorePath: "/store",
      themeMode: "light",
    }),
}));

vi.mock("../../hooks/shared/usePreferenceSaves", () => ({
  usePreferenceSaves: () => ({ saveThemeMode: vi.fn() }),
}));

const find = (...kits: Parameters<typeof createStoreCheckFinding>[0][]) => {
  act(() =>
    storeCheckStore.apply(kits.map((kit) => createStoreCheckFinding(kit))),
  );
};

const open = () => act(() => storeCheckStore.openDialog());

describe("[UC-05] [Q-06] LibraryCheckDialog (#824)", () => {
  beforeEach(() => {
    storeCheckStore.reset();
  });

  it("renders nothing until it's opened", () => {
    render(<LibraryCheckDialog />);
    find({ kitName: "A0", missing: 1 });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is a labelled modal dialog titled Library check", () => {
    render(<LibraryCheckDialog />);
    find({ kitName: "A0", missing: 1 });
    open();

    const dialog = screen.getByRole("dialog", { name: "Library check" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
  });

  it("groups the kits under the heading for what is wrong, in slot order, with each kit's lines", () => {
    render(<LibraryCheckDialog />);
    find(
      { kitName: "B1", untracked: ["2 a.wav", "2 b.wav"] },
      { kitName: "A10", missing: 1 },
      { kitName: "A2", missing: 2, untracked: ["3 c.wav"] },
      { folderMissing: true, kitName: "C3", missing: 4 },
      { kitName: "D4", quarantined: true, unreadable: 1 },
    );
    open();

    const missing = screen.getByTestId("library-check-group-missing");
    expect(
      within(missing).getByRole("heading", { name: "Sample files not found" }),
    ).toBeInTheDocument();
    const missingKits = [...missing.querySelectorAll(":scope > ul > li")];
    expect(missingKits.map((kit) => kit.getAttribute("data-testid"))).toEqual([
      "library-check-missing-A2",
      "library-check-missing-A10",
      "library-check-missing-C3",
    ]);
    expect(
      within(screen.getByTestId("library-check-missing-A2")).getByText(
        "2 sample files not found",
      ),
    ).toBeInTheDocument();
    // A kit with no folder reads its folder line too
    const c3 = within(screen.getByTestId("library-check-missing-C3"));
    expect(c3.getByText("4 sample files not found")).toBeInTheDocument();
    expect(
      c3.getByText("C3's folder is missing from your library."),
    ).toBeInTheDocument();

    const untracked = screen.getByTestId("library-check-group-untracked");
    expect(
      within(untracked).getByRole("heading", { name: "Files not in the kit" }),
    ).toBeInTheDocument();
    const untrackedKits = [...untracked.querySelectorAll(":scope > ul > li")];
    expect(untrackedKits.map((kit) => kit.getAttribute("data-testid"))).toEqual(
      ["library-check-untracked-A2", "library-check-untracked-B1"],
    );
    expect(
      within(screen.getByTestId("library-check-untracked-A2")).getByText(
        "1 file in this kit's folder isn't in the kit. Scan the kit to add it.",
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("library-check-untracked-B1")).getByText(
        "2 files in this kit's folder aren't in the kit. Scan the kit to add them.",
      ),
    ).toBeInTheDocument();
    // Only the quarantine icon covers a kit with a file that can't be read
    expect(screen.queryByText("D4")).toBeNull();
  });

  it("shows a heading only when a kit is under it", () => {
    render(<LibraryCheckDialog />);
    find({ kitName: "A0", missing: 1 });
    open();

    expect(
      screen.getByRole("heading", { name: "Sample files not found" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Files not in the kit" }),
    ).toBeNull();
  });

  it("has a line for each drive that isn't connected, totalled over kits, and each that didn't respond", () => {
    render(<LibraryCheckDialog />);
    find(
      {
        kitName: "A0",
        notConnected: [{ samples: 10, volume: "/Volumes/Samples SSD" }],
      },
      {
        kitName: "A1",
        notConnected: [{ samples: 4, volume: "/Volumes/Samples SSD" }],
        notResponding: ["/Volumes/Slow"],
      },
      {
        kitName: "A2",
        notConnected: [{ samples: 6, volume: "/Volumes/Samples SSD" }],
      },
    );
    open();

    const drives = within(screen.getByTestId("library-check-drives"));
    expect(
      drives.getByText(
        `The drive "Samples SSD" isn't connected, so 20 samples in 3 kits weren't checked.`,
      ),
    ).toBeInTheDocument();
    expect(
      drives.getByText(
        `The drive "Slow" didn't respond, so some samples weren't checked.`,
      ),
    ).toBeInTheDocument();
    // None of them is a kit to look at, and the dialog isn't empty
    expect(screen.queryByTestId("library-check-group-missing")).toBeNull();
    expect(screen.queryByTestId("library-check-group-untracked")).toBeNull();
    expect(screen.queryByText("No problems found.")).toBeNull();
  });

  it("follows the check while it's open: a kit drops off when its files are back", () => {
    render(<LibraryCheckDialog />);
    find({ kitName: "A0", missing: 1 }, { kitName: "B1", missing: 1 });
    open();

    find({ kitName: "A0" });

    expect(screen.queryByTestId("library-check-missing-A0")).toBeNull();
    expect(screen.getByTestId("library-check-missing-B1")).toBeInTheDocument();
  });

  it("says no problems were found when the list empties while it's open", () => {
    render(<LibraryCheckDialog />);
    find({ kitName: "A0", missing: 1 });
    open();
    expect(screen.queryByText("No problems found.")).toBeNull();

    find({ kitName: "A0" });

    expect(screen.getByText("No problems found.")).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Sample files not found" }),
    ).toBeNull();
    // Still a dialog, and it still closes
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes with the Close button", () => {
    render(<LibraryCheckDialog />);
    find({ kitName: "A0", missing: 1 });
    open();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(storeCheckStore.getDialogOpen()).toBe(false);
  });

  it("closes with Escape", () => {
    render(<LibraryCheckDialog />);
    find({ kitName: "A0", missing: 1 });
    open();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
  });

  describe("[UC-05] Scan kit (#821, stage 4)", () => {
    const rescan = () => vi.mocked(globalThis.electronAPI.rescanKit);

    beforeEach(() => {
      rescan().mockResolvedValue({
        data: {
          addedSamples: 1,
          locked: false,
          metadataUpdated: 0,
          missingSamples: [],
          scannedSamples: 1,
          skippedFiles: [],
          updatedVoices: 0,
        },
        success: true,
      });
    });

    it("has a Scan kit button for each kit listed, named for the kit", () => {
      render(<LibraryCheckDialog />);
      find(
        { kitName: "A2", missing: 2, untracked: ["3 c.wav"] },
        { kitName: "B1", untracked: ["2 a.wav"] },
        { kitName: "C3", missing: 1 },
      );
      open();

      const dialog = within(screen.getByRole("dialog"));
      // A kit listed under both headings has one under each
      expect(
        dialog.getAllByRole("button", { name: "Scan kit A2" }),
      ).toHaveLength(2);
      for (const kit of ["B1", "C3"]) {
        const button = dialog.getByRole("button", { name: `Scan kit ${kit}` });
        expect(button).toHaveTextContent("Scan kit");
      }
    });

    it("rescans the kit when pressed, and the kit's entry goes once main sends it clean", async () => {
      render(<LibraryCheckDialog />);
      find(
        { kitName: "A1", untracked: ["2 a.wav"] },
        { kitName: "B1", missing: 1 },
      );
      open();

      fireEvent.click(screen.getByRole("button", { name: "Scan kit A1" }));

      expect(rescan()).toHaveBeenCalledWith("A1");
      expect(rescan()).toHaveBeenCalledTimes(1);
      // Main re-checks the kit after the scan and pushes it, with nothing
      // found: the entry, and the heading over it, drop away
      await waitFor(() =>
        expect(globalThis.electronAPI.rescanKit).toHaveBeenCalled(),
      );
      find({ kitName: "A1" });
      expect(screen.queryByTestId("library-check-untracked-A1")).toBeNull();
      expect(
        screen.queryByRole("heading", { name: "Files not in the kit" }),
      ).toBeNull();
      expect(
        screen.getByTestId("library-check-missing-B1"),
      ).toBeInTheDocument();
    });

    it("waits for the scan: busy, and no second scan starts, until it ends", async () => {
      let finish!: () => void;
      rescan().mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = () =>
              resolve({
                data: {
                  addedSamples: 0,
                  locked: false,
                  metadataUpdated: 0,
                  missingSamples: [],
                  scannedSamples: 0,
                  skippedFiles: [],
                  updatedVoices: 0,
                },
                success: true,
              });
          }),
      );
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 1 }, { kitName: "B1", missing: 1 });
      open();
      const first = screen.getByRole("button", { name: "Scan kit A1" });
      const second = screen.getByRole("button", { name: "Scan kit B1" });

      fireEvent.click(first);

      expect(first).toHaveAttribute("aria-busy", "true");
      expect(first).toHaveAttribute("aria-disabled", "true");
      expect(second).toHaveAttribute("aria-disabled", "true");
      // Still a button in the tab order, so focus isn't lost
      expect(first).not.toBeDisabled();
      fireEvent.click(second);
      fireEvent.click(first);
      expect(rescan()).toHaveBeenCalledTimes(1);

      await act(async () => finish());

      expect(first).toHaveAttribute("aria-busy", "false");
      expect(first).toHaveAttribute("aria-disabled", "false");
      expect(second).toHaveAttribute("aria-disabled", "false");
    });

    it("shows main's own words when the scan fails, and leaves the kit listed", async () => {
      rescan().mockResolvedValue({
        error: "Kit directory not found: /store/B0",
        success: false,
      });
      const showMessage = vi.fn();
      render(
        <MessageDisplayContext.Provider
          value={
            { showMessage } as unknown as React.ContextType<
              typeof MessageDisplayContext
            >
          }
        >
          <LibraryCheckDialog />
        </MessageDisplayContext.Provider>,
      );
      find({ folderMissing: true, kitName: "B0", missing: 2 });
      open();

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Scan kit B0" }));
      });

      expect(showMessage).toHaveBeenCalledWith(
        "Kit directory not found: /store/B0",
        "error",
      );
      expect(
        screen.getByTestId("library-check-missing-B0"),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Scan kit B0" }),
      ).toHaveAttribute("aria-disabled", "false");
    });

    it("keeps focus in the dialog when the scanned kit's entry goes", async () => {
      render(<LibraryCheckDialog />);
      find(
        { kitName: "A1", untracked: ["2 a.wav"] },
        { kitName: "B1", missing: 1 },
      );
      open();
      const button = screen.getByRole("button", { name: "Scan kit A1" });
      button.focus();

      await act(async () => {
        fireEvent.click(button);
      });
      find({ kitName: "A1" });

      expect(button.isConnected).toBe(false);
      expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
        true,
      );
    });
  });

  describe("[UC-05] Remove missing samples (#822, stage 5)", () => {
    const remove = () => vi.mocked(globalThis.electronAPI.removeMissingSamples);
    const voicesBefore = [
      {
        samples: [
          {
            filename: "kick.wav",
            gain_db: 0,
            slot_number: 0,
            source_mtime_ms: null,
            source_path: "/store/A1/1 kick.wav",
            source_size: null,
            source_status: "missing" as const,
            trim_end_frames: null,
            trim_start_frames: null,
            tune_cents: 0,
            tune_key: null,
            wav_bit_depth: 16,
            wav_bitrate: null,
            wav_channels: 1,
            wav_format_tag: 1,
            wav_frames: null,
            wav_sample_rate: 44100,
          },
        ],
        voice: 1,
      },
    ];

    beforeEach(() => {
      settings.confirmDestructiveActions = true;
      remove().mockResolvedValue({
        data: { samples: 2, voicesBefore },
        success: true,
      });
    });

    it("is offered only for a kit with missing samples, named for the kit", () => {
      render(<LibraryCheckDialog />);
      find(
        { kitName: "A1", missing: 2, untracked: ["3 c.wav"] },
        { kitName: "B1", untracked: ["2 a.wav"] },
        // Its files are on a drive that isn't connected: main counts them
        // there, not as missing (D6), so nothing is offered for removal
        { folderMissing: true, kitName: "C3" },
      );
      open();

      const dialog = within(screen.getByRole("dialog"));
      const button = dialog.getByRole("button", {
        name: "Remove missing samples A1",
      });
      expect(button).toHaveTextContent("Remove missing samples");
      // Once, under "Sample files not found", not under "Files not in the kit"
      expect(
        dialog.getAllByRole("button", { name: /^Remove missing samples/ }),
      ).toHaveLength(1);
    });

    it("asks first, naming the kit and the count, and Cancel removes nothing", () => {
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 2 });
      open();

      fireEvent.click(
        screen.getByRole("button", { name: "Remove missing samples A1" }),
      );

      const popover = screen.getByRole("dialog", {
        name: "Remove 2 missing samples from A1? You can undo this. Your next write also removes them from the card.",
      });
      const cancel = within(popover).getByRole("button", { name: "Cancel" });
      expect(cancel).toHaveFocus();
      fireEvent.click(cancel);

      expect(remove()).not.toHaveBeenCalled();
      expect(
        screen.queryByTestId("library-check-remove-A1-confirm"),
      ).toBeNull();
      expect(
        screen.getByRole("button", { name: "Remove missing samples A1" }),
      ).toHaveFocus();
    });

    it("says 1 missing sample in the singular", () => {
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 1 });
      open();

      fireEvent.click(
        screen.getByRole("button", { name: "Remove missing samples A1" }),
      );

      expect(
        screen.getByRole("dialog", {
          name: "Remove 1 missing sample from A1? You can undo this. Your next write also removes it from the card.",
        }),
      ).toBeInTheDocument();
    });

    it("Escape closes the popover and leaves the dialog open", () => {
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 2 });
      open();
      fireEvent.click(
        screen.getByRole("button", { name: "Remove missing samples A1" }),
      );

      fireEvent.keyDown(screen.getByRole("button", { name: "Cancel" }), {
        key: "Escape",
      });

      expect(
        screen.queryByTestId("library-check-remove-A1-confirm"),
      ).toBeNull();
      expect(
        screen.getByRole("dialog", { name: "Library check" }),
      ).toBeInTheDocument();
    });

    it("removes them when confirmed, and puts one undo entry for the kit on the undo stack", async () => {
      const added = vi.fn();
      const refreshed = vi.fn();
      const onAdd = (e: Event) => added((e as CustomEvent).detail);
      const onRefresh = (e: Event) => refreshed((e as CustomEvent).detail);
      document.addEventListener("romper:add-undo-action", onAdd);
      document.addEventListener("romper:refresh-samples", onRefresh);
      try {
        render(<LibraryCheckDialog />);
        find({ kitName: "A1", missing: 2 });
        open();
        fireEvent.click(
          screen.getByRole("button", { name: "Remove missing samples A1" }),
        );

        await act(async () => {
          fireEvent.click(
            screen.getByTestId("library-check-remove-A1-confirm-button"),
          );
        });

        expect(remove()).toHaveBeenCalledWith("A1");
        expect(added).toHaveBeenCalledTimes(1);
        expect(added.mock.calls[0][0]).toMatchObject({
          data: { kitName: "A1", samples: 2, voicesBefore },
          description: "Remove 2 missing samples from A1",
          type: "REMOVE_MISSING_SAMPLES",
        });
        // The kit is read again, whether or not it's open
        expect(refreshed).toHaveBeenCalledWith({
          kitName: "A1",
          refreshAll: true,
        });
      } finally {
        document.removeEventListener("romper:add-undo-action", onAdd);
        document.removeEventListener("romper:refresh-samples", onRefresh);
      }
    });

    it("adds no undo entry when main found nothing still missing", async () => {
      remove().mockResolvedValue({
        data: { samples: 0, voicesBefore: [] },
        success: true,
      });
      const added = vi.fn();
      document.addEventListener("romper:add-undo-action", added);
      try {
        render(<LibraryCheckDialog />);
        find({ kitName: "A1", missing: 2 });
        open();
        fireEvent.click(
          screen.getByRole("button", { name: "Remove missing samples A1" }),
        );
        await act(async () => {
          fireEvent.click(
            screen.getByTestId("library-check-remove-A1-confirm-button"),
          );
        });

        expect(remove()).toHaveBeenCalledWith("A1");
        expect(added).not.toHaveBeenCalled();
      } finally {
        document.removeEventListener("romper:add-undo-action", added);
      }
    });

    it("removes at once, without asking, when Confirm destructive actions is off", async () => {
      settings.confirmDestructiveActions = false;
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 2 });
      open();

      await act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: "Remove missing samples A1" }),
        );
      });

      expect(remove()).toHaveBeenCalledWith("A1");
      expect(
        screen.queryByTestId("library-check-remove-A1-confirm"),
      ).toBeNull();
    });

    it("runs one fix at a time: a scan waits for the removal, and the removal for a scan", async () => {
      settings.confirmDestructiveActions = false;
      let finish!: () => void;
      remove().mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = () =>
              resolve({
                data: { samples: 0, voicesBefore: [] },
                success: true,
              });
          }),
      );
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 2 }, { kitName: "B1", missing: 1 });
      open();
      const removeA1 = screen.getByRole("button", {
        name: "Remove missing samples A1",
      });

      fireEvent.click(removeA1);

      expect(removeA1).toHaveAttribute("aria-busy", "true");
      const scanB1 = screen.getByRole("button", { name: "Scan kit B1" });
      expect(scanB1).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(scanB1);
      fireEvent.click(
        screen.getByRole("button", { name: "Remove missing samples B1" }),
      );
      expect(globalThis.electronAPI.rescanKit).not.toHaveBeenCalled();
      expect(remove()).toHaveBeenCalledTimes(1);

      await act(async () => finish());
      expect(removeA1).toHaveAttribute("aria-busy", "false");
      expect(scanB1).toHaveAttribute("aria-disabled", "false");
    });

    it("shows main's own words when the removal fails, and adds no undo entry", async () => {
      settings.confirmDestructiveActions = false;
      remove().mockResolvedValue({ error: "Kit A1 not found", success: false });
      const showMessage = vi.fn();
      const added = vi.fn();
      document.addEventListener("romper:add-undo-action", added);
      try {
        render(
          <MessageDisplayContext.Provider
            value={
              { showMessage } as unknown as React.ContextType<
                typeof MessageDisplayContext
              >
            }
          >
            <LibraryCheckDialog />
          </MessageDisplayContext.Provider>,
        );
        find({ kitName: "A1", missing: 2 });
        open();

        await act(async () => {
          fireEvent.click(
            screen.getByRole("button", { name: "Remove missing samples A1" }),
          );
        });

        expect(showMessage).toHaveBeenCalledWith("Kit A1 not found", "error");
        expect(added).not.toHaveBeenCalled();
      } finally {
        document.removeEventListener("romper:add-undo-action", added);
      }
    });
  });

  describe("[UC-05] Find missing files (#823, stage 6)", () => {
    beforeEach(() => {
      vi.mocked(globalThis.electronAPI.pickSearchFolder).mockResolvedValue({
        data: "/Samples",
        success: true,
      });
      vi.mocked(globalThis.electronAPI.findMissingFiles).mockResolvedValue({
        data: {
          cancelled: false,
          files: [
            {
              fileName: "kick.wav",
              found: [
                {
                  match: true,
                  mtimeMs: 0,
                  path: "/Samples/Drums/kick.wav",
                  size: 1000,
                  where: "Samples/Drums",
                },
              ],
              inStore: true,
              sampleId: 3,
            },
          ],
          folderName: "Samples",
          incomplete: null,
          kitEditable: false,
        },
        success: true,
      });
    });

    it("is offered only for a kit with missing samples, named for the kit", () => {
      render(<LibraryCheckDialog />);
      find(
        { kitName: "A1", missing: 2 },
        { kitName: "B1", untracked: ["2 a.wav"] },
        { folderMissing: true, kitName: "C1" },
      );
      open();

      expect(
        screen.getAllByRole("button", { name: /^Find missing files…/ }),
      ).toEqual([
        screen.getByRole("button", { name: "Find missing files… A1" }),
      ]);
    });

    it("lists what it found in the kit's entry, and puts the chosen file back", async () => {
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 1 });
      open();

      await act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: "Find missing files… A1" }),
        );
      });
      const entry = screen.getByTestId("library-check-missing-A1");
      expect(
        within(entry).getByText("Found kick.wav in Samples/Drums."),
      ).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(
          within(entry).getByRole("button", { name: "Copy back" }),
        );
      });

      expect(globalThis.electronAPI.restoreMissingFile).toHaveBeenCalledWith(
        "A1",
        { foundPath: "/Samples/Drums/kick.wav", kind: "restore", sampleId: 3 },
      );
    });

    it("runs one fix at a time: the other fixes wait while it searches", async () => {
      vi.mocked(globalThis.electronAPI.findMissingFiles).mockReturnValue(
        new Promise(() => undefined),
      );
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 1 }, { kitName: "A2", missing: 1 });
      open();

      await act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: "Find missing files… A1" }),
        );
      });

      for (const name of [
        "Scan kit A1",
        "Remove missing samples A2",
        "Find missing files… A2",
      ]) {
        expect(screen.getByRole("button", { name })).toHaveAttribute(
          "aria-disabled",
          "true",
        );
      }
      fireEvent.click(screen.getByRole("button", { name: "Scan kit A2" }));
      expect(globalThis.electronAPI.rescanKit).not.toHaveBeenCalled();
    });

    it("shows main's own words when the search fails", async () => {
      vi.mocked(globalThis.electronAPI.findMissingFiles).mockResolvedValue({
        error: "Kit A1 not found",
        success: false,
      });
      const showMessage = vi.fn();
      render(
        <MessageDisplayContext.Provider
          value={
            { showMessage } as unknown as React.ContextType<
              typeof MessageDisplayContext
            >
          }
        >
          <LibraryCheckDialog />
        </MessageDisplayContext.Provider>,
      );
      find({ kitName: "A1", missing: 1 });
      open();

      await act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: "Find missing files… A1" }),
        );
      });

      expect(showMessage).toHaveBeenCalledWith("Kit A1 not found", "error");
    });
  });

  describe("from the status bar item", () => {
    it("opens with the item, keeps focus inside, and gives focus back to the item when it closes", () => {
      render(
        <>
          <StatusBar />
          <LibraryCheckDialog />
        </>,
      );
      find({ kitName: "A0", missing: 1 });
      const item = screen.getByRole("button", {
        name: "1 kit needs attention",
      });
      item.focus();

      fireEvent.click(item);
      const dialog = screen.getByRole("dialog", { name: "Library check" });
      expect(dialog.contains(document.activeElement)).toBe(true);

      // Tab wraps inside the dialog
      const close = within(dialog).getByRole("button", { name: "Close" });
      close.focus();
      fireEvent.keyDown(document, { key: "Tab" });
      expect(dialog.contains(document.activeElement)).toBe(true);

      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(item).toHaveFocus();
    });
  });

  describe("[UC-05] Find all missing files", () => {
    const button = () =>
      screen.queryByRole("button", { name: "Find all missing files…" });
    const status = () => screen.getByTestId("library-check-find-all-status");
    const found = (name: string, match = true) => ({
      match,
      mtimeMs: 0,
      path: `/Samples/${name}`,
      size: 1000,
      where: "Samples",
    });
    const file = (
      sampleId: number,
      overrides: Partial<KitMissingFiles["files"][number]> = {},
    ): KitMissingFiles["files"][number] => ({
      clearMatch: `/Samples/${sampleId}.wav`,
      fileName: `${sampleId}.wav`,
      found: [found(`${sampleId}.wav`)],
      inStore: true,
      sampleId,
      ...overrides,
    });
    const searchFinds = (
      kits: KitMissingFiles[],
      overrides: Partial<FindAllMissingFilesResult> = {},
    ) =>
      vi.mocked(globalThis.electronAPI.findAllMissingFiles).mockResolvedValue({
        data: {
          cancelled: false,
          folderName: "Samples",
          incomplete: null,
          kits,
          ...overrides,
        },
        success: true,
      });
    const openWithTwoKits = () => {
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 2 }, { kitName: "B1", missing: 1 });
      open();
    };
    const findAll = () =>
      act(async () => {
        fireEvent.click(button()!);
      });
    let added = vi.fn<(action: unknown) => void>();
    const onAdded = (e: Event) => added((e as CustomEvent).detail);

    beforeEach(() => {
      added = vi.fn<(action: unknown) => void>();
      document.addEventListener("romper:add-undo-action", onAdded);
      vi.mocked(globalThis.electronAPI.pickSearchFolder).mockResolvedValue({
        data: "/Samples",
        success: true,
      });
      vi.mocked(globalThis.electronAPI.restoreMissingFile).mockImplementation(
        async (_kit, request) => ({
          data: {
            changed: false,
            restored:
              request.kind === "restore"
                ? {
                    fileName: `${request.sampleId}.wav`,
                    foundPath: request.foundPath,
                    kind: "copy",
                    path: "/store/x.wav",
                    sampleId: request.sampleId,
                  }
                : null,
          },
          success: true,
        }),
      );
    });

    afterEach(() => {
      document.removeEventListener("romper:add-undo-action", onAdded);
    });

    it("is offered only when more than one kit has missing samples", () => {
      render(<LibraryCheckDialog />);
      find({ kitName: "A1", missing: 2 }, { kitName: "B1", untracked: ["2"] });
      open();
      expect(button()).toBeNull();

      find({ kitName: "C1", missing: 1 });
      expect(button()).toBeInTheDocument();
    });

    it("fixes the clear matches with one undo entry, and lists the rest under their kits", async () => {
      searchFinds([
        {
          files: [file(1), file(2, { clearMatch: null })],
          kitEditable: true,
          kitName: "A1",
        },
        { files: [file(3)], kitEditable: true, kitName: "B1" },
      ]);
      openWithTwoKits();

      await findAll();

      expect(globalThis.electronAPI.pickSearchFolder).toHaveBeenCalledWith(
        null,
      );
      expect(
        vi
          .mocked(globalThis.electronAPI.restoreMissingFile)
          .mock.calls.map(([kit, r]) => [kit, "sampleId" in r && r.sampleId]),
      ).toEqual([
        ["A1", 1],
        ["B1", 3],
      ]);
      expect(added).toHaveBeenCalledTimes(1);
      expect(added.mock.calls[0][0]).toMatchObject({
        description: "Fix 2 missing samples",
        type: "RESTORE_MISSING_FILES",
      });
      expect(status()).toHaveTextContent(
        "Fixed 2 samples in 2 kits. 1 is still missing, listed below.",
      );
      const entry = screen.getByTestId("library-check-missing-A1");
      expect(
        within(entry).getByText("Found 2.wav in Samples."),
      ).toBeInTheDocument();
      expect(within(entry).queryByText(/1\.wav/)).toBeNull();
    });

    it("keeps a file main refused in the list, says why, and fixes the others", async () => {
      vi.mocked(
        globalThis.electronAPI.restoreMissingFile,
      ).mockResolvedValueOnce({ error: "No room", success: false });
      searchFinds([
        { files: [file(1)], kitEditable: true, kitName: "A1" },
        { files: [file(3)], kitEditable: true, kitName: "B1" },
      ]);
      const showMessage = vi.fn();
      render(
        <MessageDisplayContext.Provider
          value={
            { showMessage } as unknown as React.ContextType<
              typeof MessageDisplayContext
            >
          }
        >
          <LibraryCheckDialog />
        </MessageDisplayContext.Provider>,
      );
      find({ kitName: "A1", missing: 1 }, { kitName: "B1", missing: 1 });
      open();

      await findAll();

      expect(showMessage).toHaveBeenCalledWith("No room", "error");
      expect(status()).toHaveTextContent(
        "Fixed 1 sample in 1 kit. 1 is still missing, listed below.",
      );
      expect(screen.getByText("Found 1.wav in Samples.")).toBeInTheDocument();
    });

    it("says a locked kit has to be Editable, and offers no button there", async () => {
      searchFinds([
        {
          files: [file(1, { clearMatch: null, inStore: false })],
          kitEditable: false,
          kitName: "A1",
        },
      ]);
      openWithTwoKits();

      await findAll();

      const entry = screen.getByTestId("library-check-missing-A1");
      expect(
        within(entry).getByText(
          "This kit is locked. To use the files found, open it and switch it to Editable.",
        ),
      ).toBeInTheDocument();
      expect(
        within(entry).queryByRole("button", { name: "Use this file" }),
      ).toBeNull();
      expect(added).not.toHaveBeenCalled();
    });

    it("says when nothing was found, and when it didn't look everywhere", async () => {
      searchFinds(
        [
          {
            files: [file(1, { clearMatch: null, found: [] })],
            kitEditable: true,
            kitName: "A1",
          },
        ],
        { incomplete: "limit" },
      );
      openWithTwoKits();

      await findAll();

      expect(status()).toHaveTextContent("No missing files found in Samples.");
      expect(status()).toHaveTextContent(
        "Samples has too many files to search them all. Choose a folder inside it.",
      );
    });

    it("does nothing when the folder dialog is cancelled", async () => {
      vi.mocked(globalThis.electronAPI.pickSearchFolder).mockResolvedValue({
        data: null,
        success: true,
      });
      openWithTwoKits();

      await findAll();

      expect(globalThis.electronAPI.findAllMissingFiles).not.toHaveBeenCalled();
      expect(status()).toBeEmptyDOMElement();
      expect(button()).toHaveAttribute("aria-disabled", "false");
    });

    it("holds the other fixes while it searches; Cancel, or closing the dialog, stops it", async () => {
      vi.mocked(globalThis.electronAPI.findAllMissingFiles).mockReturnValue(
        new Promise(() => undefined),
      );
      openWithTwoKits();
      await findAll();

      fireEvent.click(screen.getByRole("button", { name: "Scan kit A1" }));
      expect(globalThis.electronAPI.rescanKit).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(
        globalThis.electronAPI.cancelFindMissingFiles,
      ).toHaveBeenCalledTimes(1);
      act(() => storeCheckStore.closeDialog());
      expect(
        globalThis.electronAPI.cancelFindMissingFiles,
      ).toHaveBeenCalledTimes(2);
    });

    it("forgets what it said once the dialog is closed", async () => {
      searchFinds([{ files: [file(1)], kitEditable: true, kitName: "A1" }]);
      openWithTwoKits();
      await findAll();
      expect(status()).not.toBeEmptyDOMElement();

      act(() => storeCheckStore.closeDialog());
      open();

      expect(status()).toBeEmptyDOMElement();
    });
  });
});

import { CARD_CHANGED_MESSAGE } from "@romper/shared/cardMessages";
import { RAMPLE_SAVE_WRITE_BACKUP_FAILED_MESSAGE } from "@romper/shared/rampleSaveMessages";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SyncUpdateDialog, { type SyncChangeSummary } from "../SyncUpdateDialog";

describe("[UC-34] SyncUpdateDialog", () => {
  const mockOnClose = vi.fn();
  const mockOnConfirm = vi.fn();

  const mockChangeSummary: SyncChangeSummary = {
    banks: [
      { bank: "A", fileCount: 8, hasConversions: false, kitCount: 5 },
      { bank: "B", fileCount: 7, hasConversions: true, kitCount: 3 },
    ],
    conversions: { edit: 0, format: 0, gain: 0 },
    fileCount: 15,
    kitCount: 8,
    removals: [],
    stereo: { autoLinks: [], mixdowns: [], quarantined: [] },
    validationErrors: [],
    warnings: [],
  };

  const summaryWithInvalidFiles: SyncChangeSummary = {
    ...mockChangeSummary,
    validationErrors: [
      {
        error: "Source file not found: /samples/missing.wav",
        filename: "missing.wav",
        kitName: "A1",
        sourcePath: "/samples/missing.wav",
        type: "missing_file",
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("when dialog is closed", () => {
    it("should not render when isOpen is false", () => {
      render(
        <SyncUpdateDialog
          isOpen={false}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      expect(screen.queryByText("Write to SD Card")).not.toBeInTheDocument();
    });
  });

  describe("[Q-03] the card the write goes to", () => {
    const open = (
      summary: SyncChangeSummary,
      props: Partial<React.ComponentProps<typeof SyncUpdateDialog>> = {},
    ) => (
      <SyncUpdateDialog
        isOpen={true}
        kitName="A0"
        localChangeSummary={summary}
        onClose={mockOnClose}
        onConfirm={mockOnConfirm}
        sdCardPath="/path/to/sd"
        {...props}
      />
    );

    it("sends the removals it showed with the write (#884)", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(open({ ...mockChangeSummary, removals: ["Z9"] }));

      await user.click(screen.getByTestId("confirm-sync"));

      expect(mockOnConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ reviewedRemovals: ["Z9"] }),
      );
    });

    it("shows a new summary when the card has changed, and can write again (#884)", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const generate = vi
        .fn()
        .mockResolvedValueOnce({ ...mockChangeSummary, removals: ["Z9"] })
        .mockResolvedValueOnce({ ...mockChangeSummary, removals: ["Q7"] });
      const props = {
        localChangeSummary: null,
        onGenerateChangeSummary: generate,
      };
      const { rerender } = render(open(mockChangeSummary, props));
      expect(await screen.findByText("Z9")).toBeInTheDocument();

      rerender(
        open(mockChangeSummary, {
          ...props,
          syncProgress: {
            currentFile: "",
            error: CARD_CHANGED_MESSAGE,
            filesCompleted: 0,
            status: "error",
            totalFiles: 0,
          },
        }),
      );

      expect(await screen.findByText("Q7")).toBeInTheDocument();
      expect(screen.queryByText("Z9")).not.toBeInTheDocument();
      expect(screen.getByText(CARD_CHANGED_MESSAGE)).toBeInTheDocument();
      expect(generate).toHaveBeenCalledTimes(2);
      await user.click(screen.getByTestId("confirm-sync"));
      expect(mockOnConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ reviewedRemovals: ["Q7"] }),
      );
    });

    it("asks before writing to a folder that doesn't look like a card (#897)", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(open({ ...mockChangeSummary, targetNeedsConfirmation: true }));
      const start = screen.getByTestId("confirm-sync");
      expect(start).toBeDisabled();

      await user.click(screen.getByTestId("confirm-target-checkbox"));
      await user.click(start);

      expect(mockOnConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ confirmedTarget: true }),
      );
    });

    it("says why it won't write to a folder (#897)", () => {
      render(open({ ...mockChangeSummary, targetProblem: "Not a card." }));

      expect(screen.getByTestId("target-problem")).toHaveTextContent(
        "Not a card.",
      );
      expect(screen.getByTestId("confirm-sync")).toBeDisabled();
    });
  });

  describe("when dialog is open", () => {
    it("should render panel with title", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      expect(screen.getByText("Write to SD Card")).toBeInTheDocument();
    });

    it("should render bank summary table with totals", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      expect(screen.getByTestId("bank-summary")).toBeInTheDocument();
      // Column headers
      expect(screen.getByText("Bank")).toBeInTheDocument();
      expect(screen.getByText("Kits")).toBeInTheDocument();
      expect(screen.getByText("Samples")).toBeInTheDocument();
      // Bank rows
      expect(screen.getByTestId("bank-A")).toBeInTheDocument();
      expect(screen.getByTestId("bank-B")).toBeInTheDocument();
      expect(screen.getByTestId("bank-A")).toHaveTextContent("5");
      expect(screen.getByTestId("bank-A")).toHaveTextContent("8");
      expect(screen.getByTestId("bank-B")).toHaveTextContent("3");
      expect(screen.getByTestId("bank-B")).toHaveTextContent("7");
      // Totals row
      expect(screen.getByTestId("total-kits")).toHaveTextContent("8");
      expect(screen.getByTestId("total-samples")).toHaveTextContent("15");
    });

    it("should show conversion indicator for banks needing conversion", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      // Bank B has conversions, shown as "convert" in its row
      expect(screen.getByText("convert")).toBeInTheDocument();
    });

    it("[Q-08] says how many samples are converted, for format and for gain (#576)", () => {
      const { rerender } = render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={{
            ...mockChangeSummary,
            conversions: { edit: 0, format: 2, gain: 1 },
          }}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );
      expect(screen.getByTestId("conversion-count")).toHaveTextContent(
        "3 samples will be converted (2 for format, 1 for gain).",
      );

      rerender(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={{
            ...mockChangeSummary,
            conversions: { edit: 0, format: 0, gain: 1 },
          }}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );
      expect(screen.getByTestId("conversion-count")).toHaveTextContent(
        "1 sample will be converted (1 for gain).",
      );
    });

    it("says nothing about conversions when there are none", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );
      expect(screen.queryByTestId("conversion-count")).not.toBeInTheDocument();
    });

    it("lists what sync will remove from the card", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={{
            ...mockChangeSummary,
            removals: ["A0/1-02 old.wav", "B3"],
          }}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/Volumes/RAMPLE"
        />,
      );

      const removals = screen.getByTestId("card-removals");
      expect(removals).toHaveTextContent(
        "2 items no longer in your library will be removed from the card",
      );
      expect(removals).toHaveTextContent("A0/1-02 old.wav");
      expect(removals).toHaveTextContent("B3");
    });

    it("shows no removals when the card has nothing stale", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      expect(screen.queryByTestId("card-removals")).not.toBeInTheDocument();
    });

    it("summarizes against the card, again when the user picks another", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const onGenerate = vi.fn().mockResolvedValue(mockChangeSummary);
      vi.mocked(globalThis.electronAPI.selectSdCard).mockResolvedValueOnce(
        "/Volumes/OTHER",
      );

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={null}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          onGenerateChangeSummary={onGenerate}
          sdCardPath="/Volumes/RAMPLE"
        />,
      );
      await waitFor(() =>
        expect(onGenerate).toHaveBeenCalledWith("/Volumes/RAMPLE"),
      );

      await user.click(screen.getByTestId("select-sd-card"));

      await waitFor(() =>
        expect(onGenerate).toHaveBeenLastCalledWith("/Volumes/OTHER"),
      );
    });

    it("should require SD card selection before writing", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      const startSyncButton = screen.getByText("Start Write");
      expect(startSyncButton).toBeDisabled();
      expect(screen.getByText("No SD card selected")).toBeInTheDocument();
    });

    it("should enable write when SD card is selected", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
        />,
      );

      const startSyncButton = screen.getByText("Start Write");
      expect(startSyncButton).not.toBeDisabled();

      await user.click(startSyncButton);
      expect(mockOnConfirm).toHaveBeenCalledWith({
        checkEveryFile: false,
        confirmedTarget: false,
        reviewedRemovals: [],
        sdCardPath: "/path/to/sd",
        skipInvalidFiles: false,
      });
    });

    it("compares every file only when asked, and asks again next time", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const dialog = (isOpen: boolean) => (
        <SyncUpdateDialog
          isOpen={isOpen}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
        />
      );
      const { rerender } = render(dialog(true));

      await user.click(screen.getByLabelText("Check every file on the card"));
      await user.click(screen.getByTestId("confirm-sync"));
      expect(mockOnConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ checkEveryFile: true }),
      );

      rerender(dialog(false));
      rerender(dialog(true));
      expect(
        screen.getByLabelText("Check every file on the card"),
      ).not.toBeChecked();
    });

    describe("with samples that can't be written", () => {
      it("lists them and blocks the write until the user agrees to skip them", async () => {
        const user = userEvent.setup({
          advanceTimers: vi.advanceTimersByTime,
        });

        render(
          <SyncUpdateDialog
            isOpen={true}
            kitName="A0"
            localChangeSummary={summaryWithInvalidFiles}
            onClose={mockOnClose}
            onConfirm={mockOnConfirm}
            sdCardPath="/path/to/sd"
          />,
        );

        const invalidFiles = screen.getByTestId("invalid-files");
        expect(invalidFiles).toHaveTextContent("1 sample can't be written");
        expect(invalidFiles).toHaveTextContent("A1");
        expect(invalidFiles).toHaveTextContent("missing.wav");
        expect(invalidFiles).toHaveTextContent(
          "Source file not found: /samples/missing.wav",
        );
        expect(screen.getByTestId("confirm-sync")).toBeDisabled();

        await user.click(screen.getByTestId("skip-invalid-files-checkbox"));
        expect(screen.getByTestId("confirm-sync")).not.toBeDisabled();

        await user.click(screen.getByTestId("confirm-sync"));
        expect(mockOnConfirm).toHaveBeenCalledWith({
          checkEveryFile: false,
          confirmedTarget: false,
          reviewedRemovals: [],
          sdCardPath: "/path/to/sd",
          skipInvalidFiles: true,
        });
      });

      it("shows how many were skipped once the write completes", () => {
        render(
          <SyncUpdateDialog
            isOpen={true}
            kitName="A0"
            localChangeSummary={summaryWithInvalidFiles}
            onClose={mockOnClose}
            onConfirm={mockOnConfirm}
            sdCardPath="/path/to/sd"
            syncProgress={{
              currentFile: "",
              filesCompleted: 15,
              status: "completed",
              totalFiles: 15,
            }}
          />,
        );

        expect(screen.getByTestId("skipped-count")).toHaveTextContent(
          "1 skipped",
        );
      });
    });

    it("shows sync warnings", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={{
            ...mockChangeSummary,
            warnings: [
              'Stereo sample "pad.wav" on voice 1 will play across voices 1 and 2',
            ],
          }}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      expect(screen.getByTestId("sync-warnings")).toHaveTextContent(
        'Stereo sample "pad.wav" on voice 1',
      );
    });

    it("should call onClose when Cancel button is clicked", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      await user.click(screen.getByText("Cancel"));
      vi.advanceTimersByTime(250);
      await waitFor(() => {
        expect(mockOnClose).toHaveBeenCalledTimes(1);
      });
    });

    it("[Q-07] doesn't call onClose if it unmounts while closing (#709)", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      const { unmount } = render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      await user.click(screen.getByText("Cancel"));
      unmount();
      vi.advanceTimersByTime(250);

      expect(mockOnClose).not.toHaveBeenCalled();
    });

    it("should disable buttons when loading", () => {
      render(
        <SyncUpdateDialog
          isLoading={true}
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      expect(screen.getByText("Cancel")).toBeDisabled();
      expect(screen.getByText("Writing...")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /close write dialog/i }),
      ).toBeDisabled();
    });

    it("should disable Start Write when no files to write", () => {
      const emptyChangeSummary: SyncChangeSummary = {
        banks: [],
        conversions: { edit: 0, format: 0, gain: 0 },
        fileCount: 0,
        kitCount: 0,
        removals: [],
        stereo: { autoLinks: [], mixdowns: [], quarantined: [] },
        validationErrors: [],
        warnings: [],
      };

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={emptyChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
        />,
      );

      expect(screen.getByText("Start Write")).toBeDisabled();
      // No bank table shown when empty
      expect(screen.queryByTestId("bank-summary")).not.toBeInTheDocument();
    });

    // An empty library can still clear what's left on the card
    it("[UC-34] allows a write that only removes from the card", () => {
      const removalsOnly: SyncChangeSummary = {
        banks: [],
        conversions: { edit: 0, format: 0, gain: 0 },
        fileCount: 0,
        kitCount: 0,
        removals: ["A0", "B - OLD.rtf"],
        stereo: { autoLinks: [], mixdowns: [], quarantined: [] },
        validationErrors: [],
        warnings: [],
      };

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={removalsOnly}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
        />,
      );

      expect(screen.getByTestId("card-removals")).toBeInTheDocument();
      expect(screen.getByText("Start Write")).not.toBeDisabled();
    });

    it("lets the user cancel a write in progress", async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const onCancelSync = vi.fn();

      render(
        <SyncUpdateDialog
          isLoading={true}
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onCancelSync={onCancelSync}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
          syncProgress={{
            currentFile: "kick.wav",
            filesCompleted: 1,
            status: "copying",
            totalFiles: 4,
          }}
        />,
      );

      const cancel = screen.getByTestId("cancel-write");
      expect(cancel).toHaveTextContent("Cancel");
      expect(cancel).toBeEnabled();

      await user.click(cancel);

      expect(onCancelSync).toHaveBeenCalledTimes(1);
      expect(mockOnClose).not.toHaveBeenCalled();
      expect(screen.getByTestId("cancel-write")).toHaveTextContent(
        "Cancelling...",
      );
      expect(screen.getByTestId("cancel-write")).toBeDisabled();
    });

    it("shows a cancelled write and offers Close", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onCancelSync={vi.fn()}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
          syncProgress={{
            currentFile: "",
            filesCompleted: 2,
            status: "cancelled",
            totalFiles: 4,
          }}
        />,
      );

      expect(screen.getByTestId("write-cancelled")).toHaveTextContent(
        "Write cancelled",
      );
      expect(screen.getByText("2/4")).toBeInTheDocument();
      expect(screen.getByTestId("cancel-sync")).toHaveTextContent("Close");
    });

    it("should show progress during sync", () => {
      const mockSyncProgress = {
        currentFile: "kick.wav",
        currentKitName: "A0",
        filesCompleted: 1,
        status: "copying" as const,
        totalFiles: 2,
      };

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
          syncProgress={mockSyncProgress}
        />,
      );

      expect(screen.getByTestId("current-kit-name")).toHaveTextContent("A0");
      expect(screen.getByText("1/2")).toBeInTheDocument();
    });

    it("counts the removals while old kits are removed from the card (#653)", () => {
      const removing = {
        currentFile: "",
        filesCompleted: 15,
        removal: { completed: 3, total: 40 },
        status: "removing" as const,
        totalFiles: 15,
      };
      const props = {
        isOpen: true,
        kitName: "A0",
        localChangeSummary: mockChangeSummary,
        onClose: mockOnClose,
        onConfirm: mockOnConfirm,
        sdCardPath: "/path/to/sd",
      };

      const { rerender } = render(
        <SyncUpdateDialog {...props} syncProgress={removing} />,
      );

      expect(screen.getByTestId("write-removing")).toHaveTextContent(
        "Removing old kits\u2026 3/40",
      );
      expect(screen.queryByText("Finalizing...")).not.toBeInTheDocument();

      // Recording the write, after the removals, is finishing work again
      rerender(
        <SyncUpdateDialog
          {...props}
          syncProgress={{
            ...removing,
            removal: undefined,
            status: "finalizing",
          }}
        />,
      );
      expect(screen.getByText("Finalizing...")).toBeInTheDocument();
      expect(screen.queryByTestId("write-removing")).not.toBeInTheDocument();
    });

    it("should show success message when write completes", () => {
      const mockSyncProgress = {
        currentFile: "",
        filesCompleted: 15,
        status: "completed" as const,
        totalFiles: 15,
      };

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
          syncProgress={mockSyncProgress}
        />,
      );

      expect(screen.getByText("Write Complete")).toBeInTheDocument();
      expect(screen.getByTestId("eject-reminder")).toHaveTextContent(
        "Eject the card before you take it out.",
      );
    });

    it.each(["cancelled", "error", "finalizing"] as const)(
      "[UC-34] has no eject reminder while the write is %s (#896)",
      (status) => {
        render(
          <SyncUpdateDialog
            isOpen={true}
            kitName="A0"
            localChangeSummary={mockChangeSummary}
            onClose={mockOnClose}
            onConfirm={mockOnConfirm}
            sdCardPath="/path/to/sd"
            syncProgress={{
              currentFile: "",
              filesCompleted: 1,
              status,
              totalFiles: 15,
            }}
          />,
        );
        expect(screen.queryByTestId("eject-reminder")).not.toBeInTheDocument();
      },
    );

    it.each(["completed", "cancelled"] as const)(
      "[UC-34] [Q-04] shows a %s write's notice that the copy of _save failed (#802)",
      (status) => {
        render(
          <SyncUpdateDialog
            isOpen={true}
            kitName="A0"
            localChangeSummary={mockChangeSummary}
            onClose={mockOnClose}
            onConfirm={mockOnConfirm}
            sdCardPath="/path/to/sd"
            syncProgress={{
              currentFile: "",
              filesCompleted: 15,
              notice: RAMPLE_SAVE_WRITE_BACKUP_FAILED_MESSAGE,
              status,
              totalFiles: 15,
            }}
          />,
        );

        expect(screen.getByTestId("rample-save-notice")).toHaveTextContent(
          RAMPLE_SAVE_WRITE_BACKUP_FAILED_MESSAGE,
        );
      },
    );

    it("doesn't show the notice while the write is still running", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
          syncProgress={{
            currentFile: "1-01 kick.wav",
            filesCompleted: 3,
            notice: RAMPLE_SAVE_WRITE_BACKUP_FAILED_MESSAGE,
            status: "copying",
            totalFiles: 15,
          }}
        />,
      );

      expect(screen.queryByTestId("rample-save-notice")).toBeNull();
    });

    it("should show SD card selection button", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      const selectButton = screen.getByTestId("select-sd-card");
      expect(selectButton).toBeInTheDocument();
      expect(selectButton).toHaveTextContent("Select");
    });

    it("should show Change button when SD card is selected", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/path/to/sd"
        />,
      );

      const selectButton = screen.getByTestId("select-sd-card");
      expect(selectButton).toHaveTextContent("Change");
      expect(screen.getByTestId("sd-card-path")).toHaveTextContent(
        "/path/to/sd",
      );
    });
  });

  describe("summary generation failure", () => {
    it("shows a distinct error when summary generation returns null", async () => {
      const onGenerate = vi.fn().mockResolvedValue(null);

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={null}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          onGenerateChangeSummary={onGenerate}
          sdCardPath="/sd"
        />,
      );

      const banner = await screen.findByTestId("summary-error");
      expect(banner).toHaveTextContent(/could not scan kits/i);

      // Confirm must be disabled — no summary, so no write
      expect(screen.getByTestId("confirm-sync")).toBeDisabled();
    });

    it("shows the failure reason when summary generation throws", async () => {
      const onGenerate = vi.fn().mockRejectedValue(new Error("SD unmounted"));

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={null}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          onGenerateChangeSummary={onGenerate}
          sdCardPath="/sd"
        />,
      );

      const banner = await screen.findByTestId("summary-error");
      expect(banner).toHaveTextContent("SD unmounted");
      expect(screen.getByTestId("confirm-sync")).toBeDisabled();
    });
  });

  describe("error handling", () => {
    it("should show detailed error message with error details", () => {
      const mockSyncProgressWithError = {
        currentFile: "test.wav",
        errorDetails: {
          canRetry: true,
          error: "Permission denied",
          fileName: "problematic_file.wav",
          operation: "copy" as const,
        },
        filesCompleted: 1,
        status: "error" as const,
        totalFiles: 2,
      };

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          syncProgress={mockSyncProgressWithError}
        />,
      );

      expect(screen.getAllByText("Write Failed")).toHaveLength(1);
      expect(screen.getByText("Permission denied")).toBeInTheDocument();
      expect(screen.getByText("problematic_file.wav")).toBeInTheDocument();
    });

    it("should show retry button for retryable errors", () => {
      const mockSyncProgressWithRetryableError = {
        currentFile: "test.wav",
        errorDetails: {
          canRetry: true,
          error: "Temporary network error",
          fileName: "test.wav",
          operation: "copy" as const,
        },
        filesCompleted: 1,
        status: "error" as const,
        totalFiles: 2,
      };

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          syncProgress={mockSyncProgressWithRetryableError}
        />,
      );

      expect(screen.getByTestId("retry-sync")).toBeInTheDocument();
      expect(screen.getByText("Retry")).toBeInTheDocument();
      expect(screen.getByText("Close")).toBeInTheDocument();
    });

    it("should show generic error message when no error details", () => {
      const mockSyncProgressWithGenericError = {
        currentFile: "test.wav",
        error: "Generic sync error occurred",
        filesCompleted: 1,
        status: "error" as const,
        totalFiles: 2,
      };

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          syncProgress={mockSyncProgressWithGenericError}
        />,
      );

      expect(screen.getAllByText("Write Failed")).toHaveLength(1);
      expect(
        screen.getByText(/Generic sync error occurred/),
      ).toBeInTheDocument();
    });

    it("should disable start write for non-retryable errors", () => {
      const mockSyncProgressWithNonRetryableError = {
        currentFile: "test.wav",
        errorDetails: {
          canRetry: false,
          error: "File corrupted",
          fileName: "corrupt.wav",
          operation: "convert" as const,
        },
        filesCompleted: 1,
        status: "error" as const,
        totalFiles: 2,
      };

      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
          sdCardPath="/test/path"
          syncProgress={mockSyncProgressWithNonRetryableError}
        />,
      );

      expect(screen.queryByTestId("retry-sync")).not.toBeInTheDocument();
      const startButton = screen.getByTestId("confirm-sync");
      expect(startButton).toBeDisabled();
    });
  });

  describe("accessibility", () => {
    it("should have proper aria labels", () => {
      render(
        <SyncUpdateDialog
          isOpen={true}
          kitName="A0"
          localChangeSummary={mockChangeSummary}
          onClose={mockOnClose}
          onConfirm={mockOnConfirm}
        />,
      );

      expect(
        screen.getByRole("button", { name: /close write dialog/i }),
      ).toBeInTheDocument();
    });
  });
});

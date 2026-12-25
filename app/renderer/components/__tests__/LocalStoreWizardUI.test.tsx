import { RAMPLE_SAVE_SETUP_BACKUP_FAILED_MESSAGE } from "@romper/shared/rampleSaveMessages";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { useLocalStoreWizard } from "../hooks/wizard/useLocalStoreWizard";
import type { LocalStoreWizardState } from "../hooks/wizard/useLocalStoreWizardState";

type WizardHook = ReturnType<typeof useLocalStoreWizard>;

// DRY: Common mock for useLocalStoreWizard
const getMockUseLocalStoreWizard = ({
  state,
  ...overrides
}: {
  state?: Partial<LocalStoreWizardState>;
} & Partial<Omit<WizardHook, "state">> = {}): WizardHook => ({
  cancelSetup: vi.fn(),
  canInitialize: false,
  defaultPath: "/mock/path/romper",
  errorMessage: null,
  handleSourceSelect: vi.fn(),
  initialize: vi.fn(),
  progress: null,
  setError: vi.fn(),
  setIsInitializing: vi.fn(),
  setSdCardPath: vi.fn(),
  setSource: vi.fn(),
  setTargetPath: vi.fn(),
  state: {
    error: null,
    isInitializing: false,
    source: null,
    targetPath: "",
    ...state,
  },
  ...overrides,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("LocalStoreWizardUI", () => {
  describe("[UC-01] [UC-02] [UC-03] the setup screen", () => {
    const show = async (
      state: Partial<LocalStoreWizardState>,
      onClose = vi.fn(),
    ) => {
      vi.resetModules();
      vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
        useLocalStoreWizard: () => getMockUseLocalStoreWizard({ state }),
      }));
      const { default: LocalStoreWizardUI } =
        await import("../LocalStoreWizardUI");
      render(
        <LocalStoreWizardUI
          onClose={onClose}
          setLocalStorePath={vi.fn()}
          titleId="t"
        />,
      );
      return onClose;
    };

    it("shows the sources and the folder together, before any choice", async () => {
      await show({ targetPath: "/me/Documents/romper" });
      expect(screen.getByTestId("wizard-source-sdcard")).toBeEnabled();
      expect(screen.getByLabelText("Keep my library in")).toHaveValue(
        "/me/Documents/romper",
      );
    });

    it("keeps both open to change once they're chosen", async () => {
      await show({ source: "blank", targetPath: "/me/romper" });
      expect(screen.getByTestId("wizard-source-squarp")).toBeEnabled();
      expect(screen.getByLabelText("Keep my library in")).toBeEnabled();
    });

    it.each([
      [{ cardKitCount: 40 }, "40 kits on RAMPLE"],
      [{ cardKitCount: 1 }, "1 kit on RAMPLE"],
      [{ cardKitCount: 0 }, "No kits on RAMPLE"],
      [{ isCheckingCard: true }, "Checking the card…"],
    ])("says what the chosen card holds: %o", async (card, text) => {
      await show({
        sdCardSourcePath: "/Volumes/RAMPLE",
        source: "sdcard",
        ...card,
      });
      expect(
        screen.getByTestId("wizard-source-sdcard-detail"),
      ).toHaveTextContent(text);
    });

    it("quits from a button that says so", async () => {
      const onClose = await show({});
      fireEvent.click(screen.getByRole("button", { name: "Quit Romper" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("does not show progress bar if not initializing", async () => {
    vi.resetModules();
    vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
      useLocalStoreWizard: () => getMockUseLocalStoreWizard(),
    }));
    const { default: LocalStoreWizardUI } =
      await import("../LocalStoreWizardUI");
    render(
      <LocalStoreWizardUI
        onClose={() => {}}
        setLocalStorePath={vi.fn()}
        titleId="t"
      />,
    );
    expect(screen.queryByTestId("wizard-progress-bar")).toBeNull();
  });

  it("shows error message when error is present", async () => {
    vi.resetModules();
    const mockHook = getMockUseLocalStoreWizard({
      canInitialize: true,
      errorMessage: "fail",
      state: { error: "fail", isInitializing: false },
    });
    vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
      useLocalStoreWizard: () => mockHook,
    }));
    const { default: LocalStoreWizardUI } =
      await import("../LocalStoreWizardUI");
    render(
      <LocalStoreWizardUI
        onClose={() => {}}
        setLocalStorePath={vi.fn()}
        titleId="t"
      />,
    );
    expect(screen.getByTestId("wizard-error")).toHaveTextContent("fail");
  });

  it("shows progress bar when initializing", async () => {
    vi.resetModules();
    vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
      useLocalStoreWizard: () =>
        getMockUseLocalStoreWizard({
          progress: { file: "foo.zip", percent: 42, phase: "Downloading" },
          state: { error: null, isInitializing: true },
        }),
    }));
    const { default: LocalStoreWizardUI } =
      await import("../LocalStoreWizardUI");
    render(
      <LocalStoreWizardUI
        onClose={() => {}}
        setLocalStorePath={vi.fn()}
        titleId="t"
      />,
    );
    expect(screen.getByTestId("wizard-progress-bar")).toBeInTheDocument();
    expect(screen.getByText("Downloading")).toBeInTheDocument();
    expect(screen.getByTestId("wizard-progress-file")).toHaveTextContent(
      "foo.zip",
    );
  });

  // The notice comes from this run's result, not from wizard state
  // captured before the run (which never had the warnings)
  describe("[UC-01] [UC-02] after setup", () => {
    const readyToInitialize = (initialize: WizardHook["initialize"]) =>
      getMockUseLocalStoreWizard({
        canInitialize: true,
        initialize,
        state: {
          error: null,
          isInitializing: false,
          source: "squarp",
          targetPath: "/tmp/store",
        },
      });

    it("[UC-01] names the samples left out when a voice had more than 12 (#518)", async () => {
      vi.resetModules();
      const onSuccess = vi.fn();
      const mockHook = readyToInitialize(async () => ({
        stereoNotices: [],
        success: true,
        truncationWarnings: [
          {
            kept: 12,
            kitName: "S62",
            skipped: 6,
            skippedFiles: Array.from(
              { length: 6 },
              (_, i) => `2 tom ${i + 13}.wav`,
            ),
            total: 18,
            voiceNumber: 2,
          },
        ],
      }));
      vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
        useLocalStoreWizard: () => mockHook,
      }));
      const { default: LocalStoreWizardUI } =
        await import("../LocalStoreWizardUI");
      render(
        <LocalStoreWizardUI
          onClose={() => {}}
          onSuccess={onSuccess}
          setLocalStorePath={vi.fn()}
          titleId="t"
        />,
      );

      fireEvent.click(screen.getByTestId("wizard-initialize-btn"));

      const notice = await screen.findByTestId("truncation-warnings");
      expect(notice).toHaveTextContent("S62");
      expect(notice).toHaveTextContent("6 of 18 samples left out");
      expect(notice).toHaveTextContent("2 tom 13.wav");
      expect(notice).toHaveTextContent("2 tom 18.wav");
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("[UC-01] lists what setup did with stereo voices (#537)", async () => {
      vi.resetModules();
      const onSuccess = vi.fn();
      const message =
        "Kit A0: voices 1 and 2 linked automatically as a stereo pair.";
      const mockHook = readyToInitialize(async () => ({
        stereoNotices: [{ kitName: "A0", message, voiceNumber: 1 }],
        success: true,
        truncationWarnings: [],
      }));
      vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
        useLocalStoreWizard: () => mockHook,
      }));
      const { default: LocalStoreWizardUI } =
        await import("../LocalStoreWizardUI");
      render(
        <LocalStoreWizardUI
          onClose={() => {}}
          onSuccess={onSuccess}
          setLocalStorePath={vi.fn()}
          titleId="t"
        />,
      );

      fireEvent.click(screen.getByTestId("wizard-initialize-btn"));

      const summary = await screen.findByTestId("stereo-summary");
      expect(summary).toHaveTextContent(message);
      expect(screen.queryByTestId("truncation-warnings")).toBeNull();
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("[UC-01] [Q-04] says when it couldn't keep a copy of the card's _save folder (#802)", async () => {
      vi.resetModules();
      const onSuccess = vi.fn();
      const mockHook = readyToInitialize(async () => ({
        rampleSaveNotice: RAMPLE_SAVE_SETUP_BACKUP_FAILED_MESSAGE,
        stereoNotices: [],
        success: true,
        truncationWarnings: [],
      }));
      vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
        useLocalStoreWizard: () => mockHook,
      }));
      const { default: LocalStoreWizardUI } =
        await import("../LocalStoreWizardUI");
      render(
        <LocalStoreWizardUI
          onClose={() => {}}
          onSuccess={onSuccess}
          setLocalStorePath={vi.fn()}
          titleId="t"
        />,
      );

      fireEvent.click(screen.getByTestId("wizard-initialize-btn"));

      const notice = await screen.findByTestId("rample-save-notice");
      expect(notice).toHaveTextContent(RAMPLE_SAVE_SETUP_BACKUP_FAILED_MESSAGE);
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("finishes straight away when nothing was left out", async () => {
      vi.resetModules();
      const onSuccess = vi.fn();
      const mockHook = readyToInitialize(async () => ({
        stereoNotices: [],
        success: true,
        truncationWarnings: [],
      }));
      vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
        useLocalStoreWizard: () => mockHook,
      }));
      const { default: LocalStoreWizardUI } =
        await import("../LocalStoreWizardUI");
      render(
        <LocalStoreWizardUI
          onClose={() => {}}
          onSuccess={onSuccess}
          setLocalStorePath={vi.fn()}
          titleId="t"
        />,
      );

      fireEvent.click(screen.getByTestId("wizard-initialize-btn"));

      await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId("truncation-warnings")).toBeNull();
    });
  });
  // Cancel during setup stops it, and the wizard closes only once
  // the work has stopped and been cleaned up
  describe("[UC-02] cancelling setup", () => {
    it("stops setup, then goes back to the screen", async () => {
      vi.resetModules();
      const onClose = vi.fn();
      const cancelSetup = vi.fn(async () => {});
      const mockHook = getMockUseLocalStoreWizard({
        cancelSetup,
        state: {
          error: null,
          isInitializing: true,
          source: "squarp",
          targetPath: "/tmp/store",
        },
      });
      vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
        useLocalStoreWizard: () => mockHook,
      }));
      vi.spyOn(globalThis, "confirm").mockReturnValue(true);
      const { default: LocalStoreWizardUI } =
        await import("../LocalStoreWizardUI");
      render(
        <LocalStoreWizardUI
          onClose={onClose}
          setLocalStorePath={vi.fn()}
          titleId="t"
        />,
      );

      fireEvent.click(screen.getByTestId("wizard-cancel-btn"));

      expect(cancelSetup).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("wizard-cancel-btn")).toHaveTextContent(
        "Stopping",
      );
      expect(onClose).not.toHaveBeenCalled();

      // Quitting isn't part of stopping
      expect(screen.queryByTestId("wizard-quit-btn")).toBeNull();
    });

    it("keeps going when the user doesn't confirm", async () => {
      vi.resetModules();
      const onClose = vi.fn();
      const cancelSetup = vi.fn(async () => {});
      const mockHook = getMockUseLocalStoreWizard({
        cancelSetup,
        state: { error: null, isInitializing: true, source: "squarp" },
      });
      vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
        useLocalStoreWizard: () => mockHook,
      }));
      vi.spyOn(globalThis, "confirm").mockReturnValue(false);
      const { default: LocalStoreWizardUI } =
        await import("../LocalStoreWizardUI");
      render(
        <LocalStoreWizardUI
          onClose={onClose}
          setLocalStorePath={vi.fn()}
          titleId="t"
        />,
      );

      fireEvent.click(screen.getByTestId("wizard-cancel-btn"));

      expect(cancelSetup).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe("[UC-04] Open an Existing Library", () => {
    const renderWizard = async (setLocalStorePath = vi.fn()) => {
      vi.resetModules();
      vi.doMock("../hooks/wizard/useLocalStoreWizard", () => ({
        useLocalStoreWizard: () => getMockUseLocalStoreWizard(),
      }));
      const { default: LocalStoreWizardUI } =
        await import("../LocalStoreWizardUI");
      const onSuccess = vi.fn();
      render(
        <LocalStoreWizardUI
          onClose={() => {}}
          onSuccess={onSuccess}
          setLocalStorePath={setLocalStorePath}
          titleId="t"
        />,
      );
      fireEvent.click(screen.getByTestId("choose-existing-store-btn"));
      return onSuccess;
    };

    it("opens the store once its path is saved", async () => {
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockResolvedValue({ error: null, path: "/store", success: true });
      const setLocalStorePath = vi.fn().mockResolvedValue(true);

      const onSuccess = await renderWizard(setLocalStorePath);

      await waitFor(() => expect(onSuccess).toHaveBeenCalled());
      expect(setLocalStorePath).toHaveBeenCalledWith("/store");
    });

    it("stays open and says why when the path can't be saved", async () => {
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockResolvedValue({ error: null, path: "/store", success: true });

      const onSuccess = await renderWizard(vi.fn().mockResolvedValue(false));

      expect(
        await screen.findByText(/Couldn't save the local store setting/),
      ).toBeInTheDocument();
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("shows why main refused the folder", async () => {
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockResolvedValue({
        error: "The library's database file is missing.",
        path: null,
        success: false,
      });
      const setLocalStorePath = vi.fn();

      const onSuccess = await renderWizard(setLocalStorePath);

      expect(
        await screen.findByText("The library's database file is missing."),
      ).toBeInTheDocument();
      expect(setLocalStorePath).not.toHaveBeenCalled();
      expect(onSuccess).not.toHaveBeenCalled();
    });
  });
});

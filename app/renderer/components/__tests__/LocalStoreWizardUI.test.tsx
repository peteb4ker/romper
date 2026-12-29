import { RAMPLE_SAVE_SETUP_BACKUP_FAILED_MESSAGE } from "@romper/shared/rampleSaveMessages";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LocalStoreWizardState } from "../hooks/wizard/useLocalStoreWizardState";

import { useLocalStoreWizard } from "../hooks/wizard/useLocalStoreWizard";
import LocalStoreWizardUI from "../LocalStoreWizardUI";

vi.mock("../hooks/wizard/useLocalStoreWizard", () => ({
  useLocalStoreWizard: vi.fn(),
}));

type WizardHook = ReturnType<typeof useLocalStoreWizard>;

const createWizard = ({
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

/** Shows setup with this wizard state, and returns its mocked callbacks */
function show(
  wizard: Parameters<typeof createWizard>[0] = {},
  setLocalStorePath = vi.fn(),
) {
  const hook = createWizard(wizard);
  vi.mocked(useLocalStoreWizard).mockReturnValue(hook);
  const onClose = vi.fn();
  const onSuccess = vi.fn();
  render(
    <LocalStoreWizardUI
      onClose={onClose}
      onSuccess={onSuccess}
      setLocalStorePath={setLocalStorePath}
      titleId="t"
    />,
  );
  return { hook, onClose, onSuccess, setLocalStorePath };
}

describe("LocalStoreWizardUI", () => {
  describe("[UC-01] [UC-02] [UC-03] the setup screen", () => {
    it("shows the sources and the folder together, before any choice", () => {
      show({ state: { targetPath: "/me/Documents/romper" } });

      expect(screen.getByTestId("wizard-source-sdcard")).toBeEnabled();
      expect(screen.getByLabelText("Keep my library in")).toHaveValue(
        "/me/Documents/romper",
      );
      expect(screen.queryByTestId("wizard-progress-bar")).toBeNull();
    });

    it("keeps both open to change once they're chosen", () => {
      show({ state: { source: "blank", targetPath: "/me/romper" } });

      expect(screen.getByTestId("wizard-source-squarp")).toBeEnabled();
      expect(screen.getByLabelText("Keep my library in")).toBeEnabled();
    });

    it.each([
      [{ cardKitCount: 40 }, "40 kits on RAMPLE"],
      [{ cardKitCount: 1 }, "1 kit on RAMPLE"],
      [{ cardKitCount: 0 }, "No kits on RAMPLE"],
      [{ isCheckingCard: true }, "Checking the card…"],
    ])("says what the chosen card holds: %o", (card, text) => {
      show({
        state: {
          sdCardSourcePath: "/Volumes/RAMPLE",
          source: "sdcard",
          ...card,
        },
      });

      expect(
        screen.getByTestId("wizard-source-sdcard-detail"),
      ).toHaveTextContent(text);
    });

    it("quits from a button that says so", () => {
      const { onClose } = show();
      fireEvent.click(screen.getByRole("button", { name: "Quit Romper" }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("shows why setup failed", () => {
      show({ canInitialize: true, errorMessage: "fail" });
      expect(screen.getByTestId("wizard-error")).toHaveTextContent("fail");
    });

    it("shows how far setup is", () => {
      show({
        progress: { file: "foo.zip", percent: 42, phase: "Downloading" },
        state: { isInitializing: true },
      });

      expect(screen.getByTestId("wizard-progress-bar")).toBeInTheDocument();
      expect(screen.getByText("Downloading")).toBeInTheDocument();
      expect(screen.getByTestId("wizard-progress-file")).toHaveTextContent(
        "foo.zip",
      );
    });
  });

  // The notice comes from this run's result, not from wizard state
  // captured before the run (which never had the warnings)
  describe("[UC-01] [UC-02] after setup", () => {
    /** Runs a setup that ends with `summary` */
    function setUp(summary: object = {}) {
      const shown = show({
        canInitialize: true,
        initialize: async () => ({
          stereoNotices: [],
          success: true,
          truncationWarnings: [],
          ...summary,
        }),
        state: { source: "squarp", targetPath: "/tmp/store" },
      });
      fireEvent.click(screen.getByTestId("wizard-initialize-btn"));
      return shown;
    }

    it("[UC-01] names the samples left out when a voice had more than 12 (#518)", async () => {
      const { onSuccess } = setUp({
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
      });

      const notice = await screen.findByTestId("truncation-warnings");
      expect(notice).toHaveTextContent("S62");
      expect(notice).toHaveTextContent("6 of 18 samples left out");
      expect(notice).toHaveTextContent("2 tom 13.wav");
      expect(notice).toHaveTextContent("2 tom 18.wav");
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("[UC-01] lists what setup did with stereo voices (#537)", async () => {
      const message =
        "Kit A0: voices 1 and 2 linked automatically as a stereo pair.";
      const { onSuccess } = setUp({
        stereoNotices: [{ kitName: "A0", message, voiceNumber: 1 }],
      });

      expect(await screen.findByTestId("stereo-summary")).toHaveTextContent(
        message,
      );
      expect(screen.queryByTestId("truncation-warnings")).toBeNull();
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("[UC-01] [Q-04] says when it couldn't keep a copy of the card's _save folder (#802)", async () => {
      const { onSuccess } = setUp({
        rampleSaveNotice: RAMPLE_SAVE_SETUP_BACKUP_FAILED_MESSAGE,
      });

      expect(await screen.findByTestId("rample-save-notice")).toHaveTextContent(
        RAMPLE_SAVE_SETUP_BACKUP_FAILED_MESSAGE,
      );
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("finishes straight away when nothing was left out", async () => {
      const { onSuccess } = setUp();

      await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
      expect(screen.queryByTestId("truncation-warnings")).toBeNull();
    });
  });

  // Cancel during setup stops it, and the wizard closes only once
  // the work has stopped and been cleaned up
  describe("[UC-02] cancelling setup", () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    function cancel(confirmed: boolean) {
      vi.spyOn(globalThis, "confirm").mockReturnValue(confirmed);
      const shown = show({
        cancelSetup: vi.fn(async () => {}),
        state: { isInitializing: true, source: "squarp" },
      });
      fireEvent.click(screen.getByTestId("wizard-cancel-btn"));
      return shown;
    }

    it("stops setup, then goes back to the screen", () => {
      const { hook, onClose } = cancel(true);

      expect(hook.cancelSetup).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("wizard-cancel-btn")).toHaveTextContent(
        "Stopping",
      );
      expect(onClose).not.toHaveBeenCalled();

      // Quitting isn't part of stopping
      expect(screen.queryByTestId("wizard-quit-btn")).toBeNull();
    });

    it("keeps going when the user doesn't confirm", () => {
      const { hook, onClose } = cancel(false);

      expect(hook.cancelSetup).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe("[UC-04] Open an Existing Library", () => {
    /** Picks a folder main answers with `picked`; the path saves or doesn't */
    function pickLibrary(
      picked: { error: null | string; path: null | string; success: boolean },
      saves = true,
    ) {
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockResolvedValue(picked);
      const shown = show({}, vi.fn().mockResolvedValue(saves));
      fireEvent.click(screen.getByTestId("choose-existing-store-btn"));
      return shown;
    }
    const FOUND = { error: null, path: "/store", success: true };

    it("opens the store once its path is saved", async () => {
      const { onSuccess, setLocalStorePath } = pickLibrary(FOUND);

      await waitFor(() => expect(onSuccess).toHaveBeenCalled());
      expect(setLocalStorePath).toHaveBeenCalledWith("/store");
    });

    it("stays open and says why when the path can't be saved", async () => {
      const { onSuccess } = pickLibrary(FOUND, false);

      expect(
        await screen.findByText(/Couldn't save the local store setting/),
      ).toBeInTheDocument();
      expect(onSuccess).not.toHaveBeenCalled();
    });

    it("shows why main refused the folder", async () => {
      const error = "The library's database file is missing.";
      const { onSuccess, setLocalStorePath } = pickLibrary({
        error,
        path: null,
        success: false,
      });

      expect(await screen.findByText(error)).toBeInTheDocument();
      expect(setLocalStorePath).not.toHaveBeenCalled();
      expect(onSuccess).not.toHaveBeenCalled();
    });
  });
});

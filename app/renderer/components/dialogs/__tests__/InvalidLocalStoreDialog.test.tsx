import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupElectronAPIMock } from "../../../../../tests/mocks/electron/electronAPI";
import { createMockSettings } from "../../../../../tests/mocks/settings";
import { useSettings } from "../../../utils/SettingsContext";
import InvalidLocalStoreDialog from "../InvalidLocalStoreDialog";

vi.mock("../../../utils/SettingsContext", () => ({
  useSettings: vi.fn(),
}));

const TITLE = "Can't open your library";

describe("[UC-05] InvalidLocalStoreDialog", () => {
  const defaultProps = {
    errorMessage: "Romper can't find your library's folder.",
    isOpen: true,
    localStorePath: "/old/romper",
    onSetUpNew: vi.fn(),
  };
  const setLocalStorePath = vi.fn();
  const refreshLocalStoreStatus = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    setupElectronAPIMock();
    vi.spyOn(console, "error").mockImplementation(() => {});
    setLocalStorePath.mockResolvedValue(true);
    refreshLocalStoreStatus.mockResolvedValue(undefined);
    vi.mocked(useSettings).mockReturnValue(
      createMockSettings({ refreshLocalStoreStatus, setLocalStorePath }),
    );
  });

  const click = (testId: string) => fireEvent.click(screen.getByTestId(testId));

  it("shows nothing when closed", () => {
    render(<InvalidLocalStoreDialog {...defaultProps} isOpen={false} />);
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it("says what's wrong and where the library was", () => {
    render(<InvalidLocalStoreDialog {...defaultProps} />);

    expect(screen.getByRole("dialog", { name: TITLE })).toBeInTheDocument();
    expect(screen.getByText(defaultProps.errorMessage)).toBeInTheDocument();
    expect(screen.getByText("/old/romper")).toBeInTheDocument();
  });

  describe("Find Library", () => {
    it("saves the library main found, in one step", async () => {
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockResolvedValue({ error: null, path: "/new/romper", success: true });
      render(<InvalidLocalStoreDialog {...defaultProps} />);

      click("find-library-btn");

      await waitFor(() =>
        expect(setLocalStorePath).toHaveBeenCalledWith("/new/romper"),
      );
      expect(
        screen.queryByTestId("invalid-local-store-problem"),
      ).not.toBeInTheDocument();
    });

    it("says why the picked folder can't be used, and saves nothing", async () => {
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockResolvedValue({
        error: "There's no Romper library in this folder.",
        path: null,
        success: false,
      });
      render(<InvalidLocalStoreDialog {...defaultProps} />);

      click("find-library-btn");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "There's no Romper library in this folder.",
      );
      expect(setLocalStorePath).not.toHaveBeenCalled();
    });

    it("reports a save that failed", async () => {
      setLocalStorePath.mockResolvedValue(false);
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockResolvedValue({ error: null, path: "/new/romper", success: true });
      render(<InvalidLocalStoreDialog {...defaultProps} />);

      click("find-library-btn");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't save the local store setting. Try again.",
      );
    });

    it("holds the other buttons while the picker is open", () => {
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockReturnValue(new Promise(() => {}));
      render(<InvalidLocalStoreDialog {...defaultProps} />);

      click("find-library-btn");

      for (const button of screen.getAllByRole("button")) {
        expect(button).toBeDisabled();
      }
    });
  });

  // A library on a drive that wasn't connected at launch
  describe("Try Again", () => {
    it("reopens the library once it can be opened", async () => {
      vi.mocked(
        globalThis.electronAPI.validateLocalStoreOpens,
      ).mockResolvedValue({ isValid: true });
      render(<InvalidLocalStoreDialog {...defaultProps} />);

      click("retry-local-store-btn");

      await waitFor(() => expect(refreshLocalStoreStatus).toHaveBeenCalled());
      expect(
        globalThis.electronAPI.validateLocalStoreOpens,
      ).toHaveBeenCalledWith("/old/romper");
      expect(setLocalStorePath).not.toHaveBeenCalled();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("says so when it still can't, and refreshes the reason", async () => {
      vi.mocked(
        globalThis.electronAPI.validateLocalStoreOpens,
      ).mockResolvedValue({ error: "Gone", isValid: false });
      render(<InvalidLocalStoreDialog {...defaultProps} />);

      click("retry-local-store-btn");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Romper still can't open it.",
      );
      expect(refreshLocalStoreStatus).toHaveBeenCalled();
    });

    it("says so when the check itself fails", async () => {
      vi.mocked(
        globalThis.electronAPI.validateLocalStoreOpens,
      ).mockRejectedValue(new Error("No answer"));
      render(<InvalidLocalStoreDialog {...defaultProps} />);

      click("retry-local-store-btn");

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Romper still can't open it.",
      );
    });
  });

  it("opens setup without forgetting where the library was", () => {
    render(<InvalidLocalStoreDialog {...defaultProps} />);

    click("set-up-new-library-btn");

    expect(defaultProps.onSetUpNew).toHaveBeenCalledOnce();
    expect(setLocalStorePath).not.toHaveBeenCalled();
  });

  it("quits Romper", () => {
    render(<InvalidLocalStoreDialog {...defaultProps} />);

    fireEvent.click(screen.getByText("Quit Romper"));

    expect(globalThis.electronAPI.closeApp).toHaveBeenCalled();
  });
});

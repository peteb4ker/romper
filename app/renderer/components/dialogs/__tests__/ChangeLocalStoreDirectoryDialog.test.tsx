import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMockSettings } from "../../../../../tests/mocks/settings";
import { useSettings } from "../../../utils/SettingsContext";
import ChangeLocalStoreDirectoryDialog from "../ChangeLocalStoreDirectoryDialog";

// Mock the useSettings hook
vi.mock("../../../utils/SettingsContext", () => ({
  useSettings: vi.fn(),
}));

// Mock FilePickerButton
vi.mock("../../utils/FilePickerButton", () => ({
  default: vi.fn(({ children, disabled, isSelecting, onClick, ...props }) => (
    <button
      data-testid="file-picker-button"
      disabled={disabled}
      onClick={onClick}
      {...props}
    >
      {isSelecting ? "Selecting..." : children}
    </button>
  )),
}));

// Mock @phosphor-icons/react
vi.mock("@phosphor-icons/react", () => ({
  ArrowsClockwiseIcon: vi.fn(() => <div data-testid="refresh">Refresh</div>),
  CheckCircleIcon: vi.fn(() => <div data-testid="check-circle">Check</div>),
  FolderIcon: vi.fn(() => <div data-testid="folder">Folder</div>),
  WarningIcon: vi.fn(() => <div data-testid="alert-triangle">Alert</div>),
  XIcon: vi.fn(() => <div data-testid="close-x">X</div>),
}));

const SETTINGS = createMockSettings({
  localStorePath: "/current/path",
  setLocalStorePath: vi.fn(async () => true),
});

/** Main's answer when the picked folder leads to a library at `path` */
const found = (path: string) => ({ error: null, path, success: true });

/** Main's answer when it doesn't */
const refused = (error: string) => ({ error, path: null, success: false });

/** Opens the dialog; `setOpen` closes it and opens it again */
function open() {
  const onClose = vi.fn();
  const onMessage = vi.fn();
  const dialog = (isOpen: boolean) => (
    <ChangeLocalStoreDirectoryDialog
      isOpen={isOpen}
      onClose={onClose}
      onMessage={onMessage}
    />
  );
  const { container, rerender } = render(dialog(true));
  return {
    container,
    onClose,
    onMessage,
    setOpen: (isOpen: boolean) => rerender(dialog(isOpen)),
  };
}

/** Opens the dialog and picks a folder, which main answers with `answer` */
async function pick(answer: ReturnType<typeof found | typeof refused>) {
  vi.mocked(globalThis.electronAPI.selectExistingLocalStore).mockResolvedValue(
    answer,
  );
  const dialog = open();
  fireEvent.click(screen.getByTestId("file-picker-button"));
  await screen.findByText("Choose Directory");
  return dialog;
}

/** Picks a new library and clicks Update Directory */
async function update() {
  const dialog = await pick(found("/new/path"));
  fireEvent.click(screen.getByText("Update Directory"));
  return dialog;
}

describe("[UC-06] ChangeLocalStoreDirectoryDialog", () => {
  beforeEach(() => {
    vi.mocked(useSettings).mockReturnValue(SETTINGS);
  });

  it("shows the current directory, and nothing to update yet", () => {
    open();

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(
      "Change Local Store Directory",
    );
    expect(
      screen
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["Current Directory", "Select New Directory"]);
    expect(screen.getByText("/current/path")).toBeInTheDocument();
    expect(screen.getByText("No directory selected")).toBeInTheDocument();
    expect(screen.getByText("Update Directory")).toBeDisabled();
  });

  it("says so when there's no current directory", () => {
    vi.mocked(useSettings).mockReturnValue({
      ...SETTINGS,
      localStorePath: null,
    });
    open();
    expect(screen.getByText("Not set")).toBeInTheDocument();
  });

  it("shows nothing until it's opened, and starts over when it's opened again", async () => {
    const { container, setOpen } = await pick(found("/new/path"));

    fireEvent.click(screen.getByLabelText("Close"));
    setOpen(false);
    expect(container).toBeEmptyDOMElement();

    setOpen(true);
    expect(screen.getByText("No directory selected")).toBeInTheDocument();
  });

  it.each([
    ["the close button", () => screen.getByLabelText("Close")],
    ["Cancel", () => screen.getByText("Cancel")],
  ])("closes from %s", (_label, button) => {
    const { onClose } = open();
    fireEvent.click(button());
    expect(onClose).toHaveBeenCalled();
  });

  describe("picking a directory", () => {
    // Main answers with the library's own folder when a folder around it
    // was picked
    it("shows the library main found, ready to update", async () => {
      await pick(found("/Documents/romper"));

      expect(screen.getByText("/Documents/romper").closest("div")).toHaveClass(
        "border-accent-success/50",
        "bg-accent-success/10",
      );
      expect(screen.getByText("Update Directory")).toBeEnabled();
    });

    it("changes nothing when the picker is cancelled", async () => {
      await pick(refused("Selection cancelled"));

      expect(screen.getByText("No directory selected")).toBeInTheDocument();
      expect(screen.queryByTestId("alert-triangle")).toBeNull();
    });

    it.each([
      [
        "the current directory",
        found("/current/path"),
        /This is the same as your current directory/,
      ],
      [
        "a folder without a library",
        refused("There's no Romper library in this folder."),
        "There's no Romper library in this folder.",
      ],
    ])("won't update to %s, and says why", async (_label, answer, reason) => {
      await pick(answer);

      expect(screen.getByText(reason)).toBeInTheDocument();
      expect(screen.getByTestId("alert-triangle")).toBeInTheDocument();
      expect(screen.getByText("Update Directory")).toBeDisabled();
    });

    it("reports a picker that failed", async () => {
      vi.mocked(
        globalThis.electronAPI.selectExistingLocalStore,
      ).mockRejectedValue(new Error("Permission denied"));
      const { onMessage } = open();
      fireEvent.click(screen.getByTestId("file-picker-button"));

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Failed to select directory: Permission denied",
          "error",
        ),
      );
    });
  });

  describe("updating the directory", () => {
    it("saves it, says so and closes", async () => {
      const { onClose, onMessage } = await update();

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(SETTINGS.setLocalStorePath).toHaveBeenCalledWith("/new/path");
      expect(onMessage).toHaveBeenCalledWith(
        "Local store directory updated successfully! The application has been refreshed with the new directory.",
        "success",
        5000,
      );
    });

    it.each([
      [
        "isn't saved",
        async () => false,
        "Couldn't save the new local store directory. The current one is still in use.",
      ],
      [
        "throws",
        async () => {
          throw new Error("Update failed");
        },
        "Failed to update directory: Update failed",
      ],
    ])("reports an update that %s and stays open", async (_how, save, says) => {
      vi.mocked(SETTINGS.setLocalStorePath).mockImplementation(save);
      const { onClose, onMessage } = await update();

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(says, "error"),
      );
      expect(onClose).not.toHaveBeenCalled();
    });

    it("waits while it saves", async () => {
      vi.mocked(SETTINGS.setLocalStorePath).mockReturnValue(
        new Promise(() => undefined),
      );
      await update();

      expect(screen.getByText("Updating...")).toBeInTheDocument();
      expect(screen.getByTestId("refresh")).toBeInTheDocument();
      expect(screen.getByTestId("file-picker-button")).toBeDisabled();
      expect(screen.getByText("Cancel")).toBeDisabled();
    });
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMockSettings } from "../../../../../tests/mocks/settings";
import { useSettings } from "../../../utils/SettingsContext";
import PreferencesDialog from "../PreferencesDialog";

vi.mock("../../../utils/SettingsContext", () => ({
  useSettings: vi.fn(),
}));

vi.mock("../../hooks/shared/useMessageApi", () => ({
  useMessageApi: () => ({ showMessage: vi.fn() }),
}));

const SETTINGS = createMockSettings({
  confirmDestructiveActions: true,
  localStorePath: "/test/path",
  setConfirmDestructiveActions: vi.fn(async () => true),
  setLocalStorePath: vi.fn(async () => true),
  setThemeMode: vi.fn(async () => true),
  themeMode: "system",
});

/** Opens Preferences, on `tab` if it's given */
function open(tab?: string) {
  const onClose = vi.fn();
  const dialog = (isOpen: boolean) => (
    <PreferencesDialog isOpen={isOpen} onClose={onClose} />
  );
  const { container, rerender } = render(dialog(true));
  if (tab) fireEvent.click(screen.getByRole("button", { name: tab }));
  return {
    container,
    onClose,
    setOpen: (isOpen: boolean) => rerender(dialog(isOpen)),
  };
}

describe("[UC-35] PreferencesDialog", () => {
  beforeEach(() => {
    vi.mocked(useSettings).mockReturnValue(SETTINGS);
  });

  it("shows nothing until it's opened, then a tab for each section", () => {
    const { container, setOpen } = open();
    for (const name of ["Sample Management", "Appearance", "Advanced"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }

    setOpen(false);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["Light", "light", "system"],
    ["Dark", "dark", "system"],
    ["System", "system", "dark"],
  ] as const)("changes the theme to %s", (label, mode, current) => {
    vi.mocked(useSettings).mockReturnValue({ ...SETTINGS, themeMode: current });
    open("Appearance");

    // The theme's button is beside its label
    const labelText = screen.getByText(label, { selector: "span" });
    fireEvent.click(labelText.parentElement!.querySelector("button")!);

    expect(SETTINGS.setThemeMode).toHaveBeenCalledWith(mode);
  });

  it("shows and changes whether to confirm destructive actions", () => {
    open();
    const checkbox = screen.getByRole("checkbox");
    expect(checkbox).toBeChecked();

    fireEvent.click(checkbox);

    expect(SETTINGS.setConfirmDestructiveActions).toHaveBeenCalledWith(false);
  });

  it.each([
    ["Done", () => fireEvent.click(screen.getByText("Done"))],
    [
      "a click outside",
      () => fireEvent.click(screen.getByTestId("preferences-dialog-backdrop")),
    ],
    ["Escape", () => fireEvent.keyDown(document, { key: "Escape" })],
  ])("closes on %s", (_how, act) => {
    const { onClose } = open();
    act();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("stays open on a click inside", () => {
    const { onClose } = open();
    fireEvent.click(screen.getByTestId("preferences-dialog"));
    expect(onClose).not.toHaveBeenCalled();
  });

  describe("[UC-05] [UC-06] changing the local store", () => {
    const refused = (error: null | string) => ({
      error,
      path: null,
      success: false,
    });
    const FOUND = { error: null, path: "/other", success: true };

    /** Opens the Advanced tab and picks a folder, answered by main in turn */
    async function pick(...answers: (Error | object | typeof FOUND)[]) {
      const select = vi.mocked(globalThis.electronAPI.selectExistingLocalStore);
      const dialog = open("Advanced");
      for (const [i, answer] of answers.entries()) {
        if (answer instanceof Error) select.mockRejectedValueOnce(answer);
        else select.mockResolvedValueOnce(answer as typeof FOUND);
        fireEvent.click(
          await screen.findByRole("button", { name: "Change..." }),
        );
        await waitFor(() => expect(select).toHaveBeenCalledTimes(i + 1));
      }
      return dialog;
    }

    it("saves the new store, and says nothing", async () => {
      await pick(refused("Selection cancelled"), FOUND);

      await waitFor(() =>
        expect(SETTINGS.setLocalStorePath).toHaveBeenCalledWith("/other"),
      );
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("says why main refused the folder, and keeps the store", async () => {
      await pick(refused("There's no Romper library in this folder."));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "There's no Romper library in this folder",
      );
      expect(SETTINGS.setLocalStorePath).not.toHaveBeenCalled();
    });

    it("says so when the new path can't be saved", async () => {
      vi.mocked(SETTINGS.setLocalStorePath).mockResolvedValue(false);
      await pick(FOUND);

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Couldn't save the local store setting",
      );
    });

    it("logs a picker that failed, and keeps the store", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const error = new Error("Permission denied");
      await pick(error);

      await waitFor(() =>
        expect(logged).toHaveBeenCalledWith(
          "Failed to choose a local store:",
          error,
        ),
      );
      expect(SETTINGS.setLocalStorePath).not.toHaveBeenCalled();
      logged.mockRestore();
    });

    it("clears the message when Preferences closes", async () => {
      const { setOpen } = await pick(refused("Not a store"));
      expect(await screen.findByRole("alert")).toBeInTheDocument();

      setOpen(false);
      setOpen(true);

      expect(screen.getByRole("button", { name: "Change..." })).toBeVisible();
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });
});

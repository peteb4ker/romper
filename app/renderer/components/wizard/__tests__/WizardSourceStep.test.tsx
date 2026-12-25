import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import WizardSourceStep, { type SourceOption } from "../WizardSourceStep";

describe("[UC-01] [UC-02] WizardSourceStep", () => {
  const options: SourceOption[] = [
    { detail: "3 kits", icon: <span />, label: "Card", value: "sdcard" },
    { detail: "Download", icon: <span />, label: "Factory", value: "squarp" },
  ];

  it("shows each option with its detail, and which one is chosen", () => {
    render(
      <WizardSourceStep
        disabled={false}
        onSelect={vi.fn()}
        options={options}
        selected="sdcard"
      />,
    );
    const card = screen.getByRole("button", { name: /^Card\s*3 kits$/ });
    expect(card).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: /^Factory\s*Download$/ }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("reports the option clicked, the chosen one included", async () => {
    const onSelect = vi.fn();
    render(
      <WizardSourceStep
        disabled={false}
        onSelect={onSelect}
        options={options}
        selected="sdcard"
      />,
    );
    await userEvent.click(screen.getByTestId("wizard-source-squarp"));
    // The chosen card again: the way to pick a different one
    await userEvent.click(screen.getByTestId("wizard-source-sdcard"));
    expect(onSelect.mock.calls).toEqual([["squarp"], ["sdcard"]]);
  });

  it("can't be changed while setup runs", () => {
    render(
      <WizardSourceStep
        disabled
        onSelect={vi.fn()}
        options={options}
        selected="sdcard"
      />,
    );
    expect(screen.getByTestId("wizard-source-squarp")).toBeDisabled();
  });
});

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";

import BeatMenu, { type BeatMenuProps } from "../BeatMenu";
import { STARTER_BEATS } from "../hooks/shared/starterBeats";

function open(overrides: Partial<BeatMenuProps> = {}) {
  const props = {
    keepBeat: false,
    onClear: vi.fn(),
    onKeepBeatChange: vi.fn(),
    onStarterBeat: vi.fn(),
    ...overrides,
  };
  render(<BeatMenu {...props} />);
  const button = screen.getByTestId("beat-menu-button");
  fireEvent.click(button);
  return { button, props };
}

describe("[UC-30] BeatMenu", () => {
  it("offers every starter beat, and closes once one is chosen", () => {
    const { button, props } = open();
    for (const beat of STARTER_BEATS) {
      expect(screen.getByText(beat.name)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByText("Backbeat"));
    expect(props.onStarterBeat).toHaveBeenCalledWith(
      expect.objectContaining({ id: "backbeat" }),
    );
    expect(screen.queryByTestId("beat-menu")).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it("clears the steps", () => {
    const { props } = open();
    fireEvent.click(screen.getByTestId("clear-beat"));
    expect(props.onClear).toHaveBeenCalledTimes(1);
  });

  it("turns keeping the beat on, and stays open to show it", () => {
    const { props } = open();
    expect(screen.getByTestId("keep-beat")).not.toBeChecked();
    fireEvent.click(screen.getByTestId("keep-beat"));
    expect(props.onKeepBeatChange).toHaveBeenCalledWith(true);
    expect(screen.getByTestId("beat-menu")).toBeInTheDocument();
  });

  it("moves between its items with the arrow keys, wrapping round", () => {
    open();
    const first = screen.getByTestId(`starter-beat-${STARTER_BEATS[0].id}`);
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowUp" });
    expect(screen.getByTestId("keep-beat")).toHaveFocus();
    fireEvent.keyDown(screen.getByTestId("keep-beat"), { key: "ArrowDown" });
    expect(first).toHaveFocus();
  });

  it("closes on a second click, Escape, or a click elsewhere", async () => {
    const { button } = open();
    fireEvent.mouseDown(button);
    fireEvent.click(button);
    expect(screen.queryByTestId("beat-menu")).not.toBeInTheDocument();
    fireEvent.click(button);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(screen.queryByTestId("beat-menu")).not.toBeInTheDocument();
    fireEvent.click(button);
    // It listens for clicks elsewhere from the next frame
    await new Promise((resolve) => requestAnimationFrame(resolve));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByTestId("beat-menu")).not.toBeInTheDocument();
  });
});

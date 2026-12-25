import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";

import SequenceBar from "../SequenceBar";

type Props = React.ComponentProps<typeof SequenceBar>;

const EMPTY = Array.from({ length: 4 }, () => new Array<number>(16).fill(0));

function show(overrides: Partial<Props> = {}) {
  const props: Props = {
    follow: false,
    onCopy: vi.fn(),
    onFollowChange: vi.fn(),
    onOrderChange: vi.fn(),
    onShow: vi.fn(),
    order: "ABAB",
    patterns: { A: EMPTY, B: EMPTY },
    shown: "A",
    ...overrides,
  };
  render(<SequenceBar {...props} />);
  return props;
}

describe("[UC-31] SequenceBar", () => {
  it("shows which sequence is on screen, and shows the other when asked", () => {
    const { onShow } = show();
    expect(screen.getByTestId("show-sequence-A")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByTestId("show-sequence-B"));
    expect(onShow).toHaveBeenCalledWith("B");
  });

  it("names the sequence that's playing and lights its letter in the order", () => {
    show({ playing: { position: 3, sequence: "B", step: 0 } });
    expect(
      screen.getByRole("button", { name: "Show sequence B, playing" }),
    ).toBeInTheDocument();
    const letters = [
      ...screen.getByTestId("sequence-order-ABAB").querySelectorAll("span"),
    ];
    expect(letters.map((l) => l.hasAttribute("data-lit"))).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(
      screen.getByTestId("sequence-order-AAAB").querySelector("[data-lit]"),
    ).toBeNull();
  });

  it.each([
    { sequence: "A", shown: "A" },
    { sequence: "A", shown: "B" },
    { sequence: "B", shown: "A" },
  ] as const)(
    "runs a playhead over $sequence's picture while it plays and $shown is on screen",
    ({ sequence, shown }) => {
      show({ playing: { position: 0, sequence, step: 4 }, shown });
      const playhead = screen.getByTestId("sequence-playhead");
      expect(screen.getByTestId(`show-sequence-${sequence}`)).toContainElement(
        playhead,
      );
      expect(playhead.style.left).toBe("25%");
    },
  );

  it("has no playhead while stopped", () => {
    show();
    expect(screen.queryByTestId("sequence-playhead")).not.toBeInTheDocument();
  });

  it("changes the play order, but not to the one it has", () => {
    const { onOrderChange } = show();
    fireEvent.click(
      screen.getByRole("button", { name: "Play A three times, then B" }),
    );
    fireEvent.click(screen.getByTestId("sequence-order-ABAB"));
    expect(vi.mocked(onOrderChange).mock.calls).toEqual([["AAAB"]]);
  });

  it("copies the sequence on screen to the other", () => {
    const { onCopy } = show({ shown: "B" });
    fireEvent.click(screen.getByRole("button", { name: "Copy B to A" }));
    expect(onCopy).toHaveBeenCalledTimes(1);
  });

  it("turns Follow on", () => {
    const { onFollowChange } = show();
    fireEvent.click(screen.getByRole("checkbox", { name: "Follow" }));
    expect(onFollowChange).toHaveBeenCalledWith(true);
  });

  it("pictures each sequence's steps", () => {
    const B = EMPTY.map((row) => [...row]);
    B[1][4] = 84;
    B[3][15] = 127;
    show({ patterns: { A: EMPTY, B } });
    expect(
      screen.getByTestId("show-sequence-A").querySelectorAll("rect"),
    ).toHaveLength(0);
    expect(
      screen.getByTestId("show-sequence-B").querySelectorAll("rect"),
    ).toHaveLength(2);
  });
});

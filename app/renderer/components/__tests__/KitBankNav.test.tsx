import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../tests/factories/kit.factory";
import KitBankNav from "../KitBankNav";

const BANKS = Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i));

/** The strip, for kits in these banks */
function show(
  banks: string[],
  props: Partial<React.ComponentProps<typeof KitBankNav>> = {},
) {
  const onBankClick = vi.fn();
  render(
    <KitBankNav
      kits={banks.map((bank_letter) =>
        createMockKitWithRelations({ bank_letter, name: `${bank_letter}1` }),
      )}
      onBankClick={onBankClick}
      {...props}
    />,
  );
  return onBankClick;
}

const bank = (letter: string) =>
  screen.getByRole("button", { name: `Jump to bank ${letter}` });

describe("[UC-07] KitBankNav", () => {
  it("has a button for each bank, disabled for those without kits", () => {
    show(["A", "B"]);

    for (const letter of BANKS) {
      expect(bank(letter).matches(":disabled")).toBe(!"AB".includes(letter));
    }
  });

  it("jumps to a bank with kits, and not to an empty one", () => {
    const onBankClick = show(["A"]);

    fireEvent.click(bank("B"));
    expect(onBankClick).not.toHaveBeenCalled();
    fireEvent.click(bank("A"));
    expect(onBankClick).toHaveBeenCalledExactlyOnceWith("A");
  });

  it("[UC-14] reports a click on an empty bank separately, when asked to", () => {
    const onEmptyBankClick = vi.fn();
    const onBankClick = show(["A"], { onEmptyBankClick });

    expect(bank("C")).toBeEnabled();
    fireEvent.click(bank("C"));
    fireEvent.click(bank("A"));

    expect(onEmptyBankClick).toHaveBeenCalledExactlyOnceWith("C");
    expect(onBankClick).toHaveBeenCalledExactlyOnceWith("A");
  });

  it.each([
    ["a bank with kits", "B"],
    ["[UC-14] an empty bank", "C"],
  ])("highlights %s when it's selected", (_label, letter) => {
    show(["A", "B"], { onEmptyBankClick: vi.fn(), selectedBank: letter });

    expect(bank(letter)).toHaveAttribute("aria-current", "true");
    expect(bank(letter)).toHaveClass("bg-surface-4");
    expect(bank("A")).not.toHaveAttribute("aria-current", "true");
  });

  it("titles a bank with its name", () => {
    show(["A"], { bankNames: { A: "Alpha" } });
    expect(screen.getByTitle("Alpha")).toBeInTheDocument();
  });

  describe("on hover", () => {
    beforeEach(() => {
      vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
        cb(0);
        return 1;
      });
      vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    // The strip starts at 100px, with 8px of padding above and below 26
    // buttons of 24px, so it's 640px tall unless it's stretched
    const TOP = 108;
    const BOTTOM = TOP + 26 * 24;

    /** Shows every bank, with the pointer at `clientY` */
    function hover(clientY: number, height = 640) {
      show(BANKS, { bankNames: { A: "Alpha", Z: "Zulu" } });
      const nav = screen.getByTestId("bank-nav");
      vi.spyOn(nav, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 100, 28, height),
      );
      // jsdom has no stylesheet for getComputedStyle to read
      nav.style.paddingTop = "8px";
      nav.style.paddingBottom = "8px";
      fireEvent.mouseMove(nav, { clientY });
      return nav;
    }

    it.each([
      ["A at the top", "A", TOP, 640],
      ["Z at the bottom", "Z", BOTTOM, 640],
      ["Z in a strip stretched past its buttons", "Z", BOTTOM - 12, 800],
    ])("highlights %s", (_label, letter, clientY, height) => {
      hover(clientY, height);

      const highlighted = BANKS.filter((name) =>
        bank(name).classList.contains("text-accent-primary"),
      );
      expect(highlighted).toEqual([letter]);
    });

    it("scales buttons with a transform, not their font size", () => {
      hover(TOP);

      expect(bank("A").style.fontSize).toBe("12px");
      expect(bank("A").style.transform).toMatch(/^scale\((?!1\))/);
      expect(bank("A").style.transition).toContain("transform");
      expect(bank("A").style.transition).not.toContain("font-size");
    });

    it("puts the hovered button, with its label, in front", () => {
      hover(TOP);

      expect(Number(bank("A").style.zIndex)).toBeGreaterThan(0);
      expect(bank("B").style.zIndex).toBe("auto");
    });

    it("goes back to normal when the pointer leaves", () => {
      fireEvent.mouseLeave(hover(TOP));

      expect(bank("A").style.transform).toBe("scale(1)");
      expect(window.cancelAnimationFrame).toHaveBeenCalled();
    });
  });
});

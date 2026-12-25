import { describe, expect, it } from "vitest";

import { kitIdColumns, textColumns } from "../ledFont";

describe("[UC-37] LED matrix letters", () => {
  it("sets text with a blank column between letters", () => {
    const [a, b] = [textColumns("A"), textColumns("B")];
    expect(textColumns("AB")).toEqual([...a, 0, ...b]);
  });

  it("drops accents and case, and leaves a gap for what it can't write", () => {
    expect(textColumns("é")).toEqual(textColumns("E"));
    expect(textColumns("鼓")).toEqual(textColumns(" "));
  });

  it("fits every kit ID left of the beat", () => {
    for (let bank = 0; bank < 26; bank++) {
      const letter = String.fromCodePoint(65 + bank);
      for (let number = 0; number < 100; number++) {
        const columns = kitIdColumns(`${letter}${number}`);
        expect(columns).toHaveLength(11);
        // Each character lights something
        expect(columns.filter(Boolean).length).toBeGreaterThan(4);
      }
    }
  });
});

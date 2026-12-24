import { describe, expect, it } from "vitest";

import { layOutStarterBeat, STARTER_BEATS } from "../starterBeats";

const house = STARTER_BEATS.find((b) => b.id === "four-on-the-floor")!;
const lit = (row: number[]) => row.flatMap((v, i) => (v > 0 ? [i] : []));
const KICK = [0, 4, 8, 12];
const SNARE = [4, 12];
const HAT = [2, 3, 6, 7, 10, 11, 14, 15];

describe("[UC-30] starter beats", () => {
  it.each(STARTER_BEATS)("$name has one bar per part", ({ parts }) => {
    for (const bar of Object.values(parts)) {
      expect(bar).toMatch(/^[.oxX]{16}$/);
    }
  });

  // On one of the parts every kit is likely to have, not percussion
  it.each(STARTER_BEATS)("$name has hits for swing to move", ({ parts }) => {
    const { hat = "", kick = "", snare = "" } = parts;
    expect([kick, snare, hat].some((bar) => /^(..)*.[oxX]/.test(bar))).toBe(
      true,
    );
  });

  it("gives unnamed voices kick, snare, hat and percussion in order", () => {
    const rows = layOutStarterBeat(house, {}, new Set());
    expect(rows.slice(0, 3).map(lit)).toEqual([KICK, SNARE, HAT]);
    expect(rows.every((row) => row.length === 16)).toBe(true);
  });

  it("follows the voices' names", () => {
    const rows = layOutStarterBeat(
      house,
      { 1: "Closed HH", 2: "Tom", 3: "Kick", 4: "Clap" },
      new Set(),
    );
    expect([lit(rows[0]), lit(rows[2]), lit(rows[3])]).toEqual([
      HAT,
      KICK,
      SNARE,
    ]);
  });

  it("leaves a stereo pair's second voice empty", () => {
    const rows = layOutStarterBeat(house, {}, new Set([2]));
    expect(lit(rows[1])).toEqual([]);
    expect(lit(rows[2])).toEqual(SNARE);
  });

  it("fills a voice whose part the beat doesn't have with nothing", () => {
    const rows = layOutStarterBeat(
      STARTER_BEATS.find((b) => b.id === "backbeat")!,
      {},
      new Set(),
    );
    expect(rows[3]).toEqual(new Array(16).fill(0));
  });
});

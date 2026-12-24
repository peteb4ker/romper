import { describe, expect, it } from "vitest";

import {
  nextStrength,
  slotForVelocity,
  STRENGTH_VELOCITY,
  strengthOf,
  swingDelay,
  velocityGain,
} from "../stepStrength";

describe("[UC-30] step strength and swing", () => {
  it("reads each strength back from its velocity", () => {
    expect(strengthOf(STRENGTH_VELOCITY.soft)).toBe("soft");
    expect(strengthOf(STRENGTH_VELOCITY.normal)).toBe("normal");
    expect(strengthOf(STRENGTH_VELOCITY.hard)).toBe("hard");
  });

  it("cycles normal, hard, soft", () => {
    expect(nextStrength(0)).toBe("normal");
    expect(nextStrength(84)).toBe("hard");
    expect(nextStrength(127)).toBe("soft");
    expect(nextStrength(40)).toBe("normal");
  });

  it("never plays louder than the voice's level", () => {
    expect(velocityGain(127)).toBe(1);
    expect(velocityGain(200)).toBe(1);
    expect(velocityGain(84)).toBeCloseTo(0.66, 2);
  });

  it.each([
    [1, [0, 0, 0]],
    [2, [0, 1, 1]],
    [3, [0, 1, 2]],
    [12, [3, 7, 11]],
  ])("[UC-32] spreads the strengths over %i layers", (slots, expected) => {
    expect([40, 84, 127].map((v) => slotForVelocity(v, slots))).toEqual(
      expected,
    );
  });

  it("swings only the second step of each pair", () => {
    expect(swingDelay(0, 66, 100)).toBe(0);
    expect(swingDelay(1, 50, 100)).toBe(0);
    expect(swingDelay(1, 75, 100)).toBe(50);
  });
});

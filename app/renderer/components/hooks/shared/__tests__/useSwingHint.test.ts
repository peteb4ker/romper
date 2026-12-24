import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SWING_NOT_HEARD, useSwingHint } from "../useSwingHint";

const beat = (...steps: number[]) =>
  Array.from({ length: 4 }, (_, v) =>
    Array.from({ length: 16 }, (__, s) =>
      v === 0 && steps.includes(s + 1) ? 84 : 0,
    ),
  );

describe("[UC-30] useSwingHint", () => {
  const onMessage = vi.fn();
  const setSwing = vi.fn();
  const show = (steps: number[], samples: Record<number, string[]>) =>
    renderHook(
      (props) => useSwingHint({ kitName: "A0", onMessage, setSwing, ...props }),
      { initialProps: { samples, stepPatterns: [beat(...steps)] } },
    );
  const kick = { 1: ["kick.wav"] };

  beforeEach(() => vi.clearAllMocks());

  it("says once that a beat of plain eighths won't change", () => {
    const { result } = show([1, 3, 5, 7], kick);
    result.current(51);
    result.current(52);
    expect(setSwing.mock.calls).toEqual([[51], [52]]);
    expect(onMessage.mock.calls).toEqual([[SWING_NOT_HEARD, "info"]]);
  });

  it("says nothing when an even step plays, or swing goes back to straight", () => {
    show([1, 4], kick).result.current(60);
    show([1, 3], kick).result.current(50);
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("doesn't count even steps on a voice with no samples", () => {
    show([2, 4], { 2: ["snare.wav"] }).result.current(60);
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it("counts even steps in any sequence that plays", () => {
    const view = show([1, 3], kick);
    view.rerender({ samples: kick, stepPatterns: [beat(1, 3), beat(2)] });
    view.result.current(60);
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("says it again once the beat has had even steps and lost them", () => {
    const view = show([1], kick);
    view.result.current(60);
    view.rerender({ samples: kick, stepPatterns: [beat(1, 2)] });
    view.result.current(61);
    view.rerender({ samples: kick, stepPatterns: [beat(1)] });
    view.result.current(62);
    expect(onMessage).toHaveBeenCalledTimes(2);
  });
});

import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { swingNotSaved, useSwing } from "../useSwing";

describe("[UC-30] useSwing", () => {
  beforeEach(() => {
    vi.mocked(globalThis.electronAPI.updateKitSwing).mockResolvedValue({
      success: true,
    });
  });

  it("is straight until the kit says otherwise", () => {
    const { result } = renderHook(() => useSwing({ kitName: "A1" }));
    expect(result.current.swing).toBe(50);
  });

  it("saves a new swing, kept between 50 and 75", async () => {
    const onSaved = vi.fn();
    const { result } = renderHook(() => useSwing({ kitName: "A1", onSaved }));
    await act(() => result.current.setSwing(62));
    expect(globalThis.electronAPI.updateKitSwing).toHaveBeenLastCalledWith(
      "A1",
      62,
    );
    expect(onSaved).toHaveBeenCalledWith("A1", 62);
    await act(() => result.current.setSwing(90));
    expect(result.current.swing).toBe(75);
    await act(() => result.current.setSwing(10));
    expect(result.current.swing).toBe(50);
  });

  it("goes back and says so when the save fails", async () => {
    vi.mocked(globalThis.electronAPI.updateKitSwing).mockResolvedValue({
      error: "disk full",
      success: false,
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onMessage = vi.fn();
    const { result } = renderHook(() =>
      useSwing({ initialSwing: 58, kitName: "A1", onMessage }),
    );
    await act(() => result.current.setSwing(66));
    expect(result.current.swing).toBe(58);
    expect(onMessage).toHaveBeenCalledWith(swingNotSaved(58), "error");
  });
});

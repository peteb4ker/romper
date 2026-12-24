import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setupElectronAPIMock } from "../../../../../../tests/mocks/electron/electronAPI";
import { useSequenceOrder } from "../useSequenceOrder";

describe("[UC-31] useSequenceOrder", () => {
  beforeEach(() => {
    setupElectronAPIMock();
  });

  const setup = (extra = {}) =>
    renderHook((props) => useSequenceOrder(props), {
      initialProps: { initialOrder: "ABAB", kitName: "A0", ...extra },
    });

  it("saves a new order and reports the kit main returned", async () => {
    const edited = { name: "A0" } as never;
    vi.mocked(globalThis.electronAPI.updateKitSequenceOrder).mockResolvedValue({
      data: edited,
      success: true,
    });
    const onSaved = vi.fn();
    const { result } = setup({ onSaved });
    await act(async () => {
      await result.current.setOrder("AAAB");
    });
    expect(globalThis.electronAPI.updateKitSequenceOrder).toHaveBeenCalledWith(
      "A0",
      "AAAB",
    );
    expect(result.current.order).toBe("AAAB");
    expect(onSaved).toHaveBeenCalledWith(edited);
  });

  it("[Q-02] goes back and says so when it isn't saved", async () => {
    vi.mocked(globalThis.electronAPI.updateKitSequenceOrder).mockResolvedValue({
      error: "locked",
      success: false,
    });
    const onMessage = vi.fn();
    const { result } = setup({ onMessage });
    await act(async () => {
      await result.current.setOrder("B");
    });
    expect(result.current.order).toBe("ABAB");
    expect(onMessage).toHaveBeenCalledWith(
      "Couldn't save the play order, so it's back to ABAB. Try again.",
      "error",
    );
  });

  it("shows each kit's own order, and A for one it doesn't know", () => {
    const { rerender, result } = setup();
    rerender({ initialOrder: "AABB", kitName: "A1" });
    expect(result.current.order).toBe("AABB");
    rerender({ initialOrder: "ABBA", kitName: "A2" });
    expect(result.current.order).toBe("A");
  });

  it("doesn't put a failed save's order on the next kit", async () => {
    let answer = (_: { error: string; success: false }) => {};
    vi.mocked(globalThis.electronAPI.updateKitSequenceOrder).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { rerender, result } = setup();
    act(() => void result.current.setOrder("B"));
    rerender({ initialOrder: "AABB", kitName: "A1" });
    await act(async () => answer({ error: "locked", success: false }));
    expect(result.current.order).toBe("AABB");
  });
});

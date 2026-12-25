import { act, fireEvent, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../../../tests/factories/kit.factory";
import { startKitPreview } from "../../../kitPreview";
import { useKitPreview } from "../useKitPreview";

vi.mock("../../../kitPreview", () => ({ startKitPreview: vi.fn() }));

const kits = ["A0", "A1"].map((name) => createMockKitWithRelations({ name }));

describe("[UC-30] useKitPreview", () => {
  // One stop function per preview, in the order they started
  let stops: ReturnType<typeof vi.fn<() => void>>[];
  const onMessage = vi.fn();

  const setup = () =>
    renderHook((props) => useKitPreview({ onMessage, ...props }), {
      initialProps: { kits, localStorePath: "/store" },
    });

  beforeEach(() => {
    vi.clearAllMocks();
    stops = [];
    vi.mocked(startKitPreview).mockImplementation(() => {
      const stop = vi.fn<() => void>();
      stops.push(stop);
      return stop;
    });
  });

  it("plays a kit, moves to another, and stops", () => {
    const { result } = setup();
    act(() => result.current.togglePreview("A0"));
    expect(result.current.previewingKit).toBe("A0");

    act(() => result.current.togglePreview("A1"));
    expect(result.current.previewingKit).toBe("A1");
    expect(stops[0]).toHaveBeenCalled();
    expect(stops[1]).not.toHaveBeenCalled();

    act(() => result.current.togglePreview("A1"));
    expect(result.current.previewingKit).toBeNull();
    expect(stops[1]).toHaveBeenCalled();
    expect(startKitPreview).toHaveBeenCalledTimes(2);
  });

  it("stops when the browser closes", () => {
    const { result, unmount } = setup();
    act(() => result.current.togglePreview("A0"));
    unmount();
    expect(stops[0]).toHaveBeenCalled();
  });

  it("stops when the kit leaves the list, and stays stopped when it's back", () => {
    const { rerender, result } = setup();
    act(() => result.current.togglePreview("A0"));
    rerender({ kits: [kits[1]], localStorePath: "/store" });
    expect(stops[0]).toHaveBeenCalled();
    rerender({ kits, localStorePath: "/store" });
    expect(result.current.previewingKit).toBeNull();
  });

  it("stops when the store changes", () => {
    const { rerender, result } = setup();
    act(() => result.current.togglePreview("A0"));
    rerender({ kits, localStorePath: "/other" });
    expect(stops[0]).toHaveBeenCalled();
    expect(result.current.previewingKit).toBeNull();
  });

  it("stops on Escape, except in a field", () => {
    const { result } = setup();
    act(() => result.current.togglePreview("A0"));
    const field = document.body.appendChild(document.createElement("input"));
    fireEvent.keyDown(field, { key: "Escape" });
    field.remove();
    expect(result.current.previewingKit).toBe("A0");
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(result.current.previewingKit).toBeNull();
    expect(stops[0]).toHaveBeenCalled();
  });

  it("says when none of the samples could be loaded", () => {
    const { result } = setup();
    act(() => result.current.togglePreview("A0"));
    act(() => vi.mocked(startKitPreview).mock.calls[0][1].onFailed());
    expect(result.current.previewingKit).toBeNull();
    expect(onMessage).toHaveBeenCalledWith(
      "Couldn't preview A0: its samples couldn't be loaded.",
      "error",
    );
  });
});

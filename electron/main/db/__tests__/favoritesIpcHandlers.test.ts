import { beforeEach, describe, expect, it, vi } from "vitest";

import { ipcHandler } from "../../../../tests/utils/ipcHandler.js";
import { registerFavoritesIpcHandlers } from "../favoritesIpcHandlers";
import { toggleKitFavorite } from "../romperDbCoreORM.js";

vi.mock("electron", () => ({ ipcMain: { handle: vi.fn() } }));

vi.mock("../romperDbCoreORM.js", () => ({
  toggleKitFavorite: vi.fn(),
}));

describe("toggle-kit-favorite", () => {
  beforeEach(() => {
    registerFavoritesIpcHandlers({ localStorePath: "/store" });
  });

  it("toggles the kit in the configured store", async () => {
    const toggled = { data: { isFavorite: true }, success: true };
    vi.mocked(toggleKitFavorite).mockReturnValue(toggled);

    expect(await ipcHandler("toggle-kit-favorite")("A0")).toEqual(toggled);
    expect(toggleKitFavorite).toHaveBeenCalledWith("/store/.romperdb", "A0");
  });
});

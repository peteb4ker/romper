import { describe, expect, it } from "vitest";

import { useTestStore } from "../../../../../tests/integration/support/testStore.js";
import { getKit } from "../kitCrudOperations.js";
import { toggleKitFavorite } from "../kitFavoritesOperations.js";

describe("[UC-10] toggleKitFavorite", () => {
  const store = useTestStore();

  it("turns a kit's favorite on, then off, and no other kit's", () => {
    store.addKit("A0");
    store.addKit("B0");

    for (const isFavorite of [true, false]) {
      expect(toggleKitFavorite(store.dbDir, "A0")).toEqual({
        data: { isFavorite },
        success: true,
      });
      expect(getKit(store.dbDir, "A0").data?.is_favorite).toBe(isFavorite);
      expect(getKit(store.dbDir, "B0").data?.is_favorite).toBe(false);
    }
  });

  it("fails for a kit that isn't there", () => {
    const result = toggleKitFavorite(store.dbDir, "Z9");

    expect(result.success).toBe(false);
    expect(result.error).toContain("not found");
  });
});

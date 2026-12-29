import { describe, expect, it } from "vitest";

import {
  markKitAsModified,
  markKitsAsSynced,
} from "../../../../../tests/integration/support/storeEdits.js";
import { useTestStore } from "../../../../../tests/integration/support/testStore.js";
import { getKits } from "../kitCrudOperations.js";

describe("[UC-34] the modified flag", () => {
  const store = useTestStore();
  const modified = () =>
    getKits(store.dbDir)
      .data!.filter((kit) => kit.modified_since_sync)
      .map((kit) => kit.name);

  it("is set and cleared only for the kits named", () => {
    for (const name of ["A0", "B0", "C0", "D0"]) store.addKit(name);
    expect(modified()).toEqual([]);

    for (const name of ["A0", "B0", "C0"]) {
      expect(markKitAsModified(store.dbDir, name).success).toBe(true);
    }
    expect(modified()).toEqual(["A0", "B0", "C0"]);

    expect(markKitsAsSynced(store.dbDir, ["A0", "C0"]).success).toBe(true);
    expect(modified()).toEqual(["B0"]);

    expect(markKitsAsSynced(store.dbDir, []).success).toBe(true);
    expect(modified()).toEqual(["B0"]);
  });
});

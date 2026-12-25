import { describe, expect, it } from "vitest";

import type { SyncFileOperation } from "../syncFileOperations.js";

import { cardFileRecipe } from "../cardFileRecords.js";

const copied: SyncFileOperation = {
  destinationPath: "/card/A0/1-01 kick.wav",
  filename: "kick.wav",
  gainDb: 0,
  kitName: "A0",
  operation: "copy",
  sourcePath: "/samples/kick.wav",
  voiceNumber: 1,
};
const converted: SyncFileOperation = { ...copied, operation: "convert" };

describe("[UC-34] cardFileRecipe", () => {
  it("differs whenever the card file would", () => {
    const recipes = [
      copied,
      { ...copied, gainDb: -6 },
      converted,
      { ...converted, gainDb: 3 },
      { ...converted, forceMonoConversion: true },
      { ...converted, forceMonoConversion: true, gainDb: 3 },
    ].map(cardFileRecipe);
    expect(new Set(recipes).size).toBe(recipes.length);
  });

  it("is the same for a missing gain and none", () => {
    expect(cardFileRecipe({ ...converted, gainDb: undefined })).toBe(
      cardFileRecipe(converted),
    );
  });
});

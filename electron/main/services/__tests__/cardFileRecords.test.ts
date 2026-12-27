import { NO_SAMPLE_EDIT } from "@romper/shared/sampleEdit.js";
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
      { ...copied, edit: { ...NO_SAMPLE_EDIT, tuneCents: 100 } },
      { ...copied, edit: { ...NO_SAMPLE_EDIT, tuneCents: -100 } },
      { ...copied, edit: { ...NO_SAMPLE_EDIT, trimStartFrames: 100 } },
      { ...copied, edit: { ...NO_SAMPLE_EDIT, trimEndFrames: 100 } },
    ].map(cardFileRecipe);
    expect(new Set(recipes).size).toBe(recipes.length);
  });

  it("doesn't change for a sample that isn't trimmed or tuned", () => {
    const edit = { ...NO_SAMPLE_EDIT, tuneKey: "C" as const };
    expect(cardFileRecipe({ ...copied, edit })).toBe(cardFileRecipe(copied));
    expect(cardFileRecipe({ ...converted, edit })).toBe(
      cardFileRecipe(converted),
    );
  });

  it("is the same for a missing gain and none", () => {
    expect(cardFileRecipe({ ...converted, gainDb: undefined })).toBe(
      cardFileRecipe(converted),
    );
  });
});

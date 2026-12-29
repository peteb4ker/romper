import { describe, expect, it } from "vitest";

import type { SyncPlanData } from "../../db/operations/kitSyncOperations.js";
import type { SyncFileOperation } from "../syncFileOperations.js";

import {
  annotateMonoConversion,
  buildVoiceStereoModeCache,
} from "../syncMonoAnnotation.js";

// The voice fields the plan loads; stereo_choice doesn't matter here
type PlanVoices = SyncPlanData["voices"];

describe("[UC-28] buildVoiceStereoModeCache", () => {
  it("keys each voice's stereo setting by kit and voice", () => {
    const cache = buildVoiceStereoModeCache([
      { kit_name: "myKit", stereo_mode: false, voice_number: 1 },
      { kit_name: "myKit", stereo_mode: true, voice_number: 2 },
      { kit_name: "other", stereo_mode: true, voice_number: 1 },
    ] as PlanVoices);
    expect(cache.get("myKit:1")).toBe(false);
    expect(cache.get("myKit:2")).toBe(true);
    expect(cache.get("other:1")).toBe(true);
  });

  it("has no entry for a voice the store doesn't have", () => {
    const cache = buildVoiceStereoModeCache([]);
    expect(cache.get("myKit:1")).toBeUndefined();
  });
});

const monoVoice = [
  { kit_name: "myKit", stereo_mode: false, voice_number: 1 },
] as PlanVoices;
const stereoVoice = [
  { kit_name: "myKit", stereo_mode: true, voice_number: 1 },
] as PlanVoices;
const mixdownReason =
  "Stereo sample on voice 1, a mono voice: mixed down to mono";

/** A stereo file on voice 1, planned as a copy, after annotation */
function annotated(
  voices: PlanVoices,
  overrides: Partial<SyncFileOperation> = {},
) {
  const file: SyncFileOperation = {
    channels: 2,
    destinationPath: "myKit/1-01 sample.wav",
    filename: "sample.wav",
    kitName: "myKit",
    operation: "copy",
    sourcePath: "/src/sample.wav",
    voiceNumber: 1,
    ...overrides,
  };
  annotateMonoConversion([file], voices);
  return file;
}

describe("[UC-28] annotateMonoConversion", () => {
  it("mixes a stereo file on a mono voice down to mono", () => {
    expect(annotated(monoVoice)).toMatchObject({
      forceMonoConversion: true,
      operation: "convert",
      reason: mixdownReason,
    });
  });

  it.each([
    ["a mono file on a mono voice", monoVoice, { channels: 1 }],
    ["a stereo file on a stereo voice", stereoVoice, {}],
    ["a file on a voice the store doesn't have", [], {}],
    [
      "a file whose channel count is unknown",
      monoVoice,
      { channels: undefined },
    ],
  ])("leaves %s alone", (_case, voices, overrides) => {
    const file = annotated(voices, overrides);

    expect(file.forceMonoConversion).toBeUndefined();
    expect(file.operation).toBe("copy");
  });
});

describe("[UC-34] [Q-08] annotateMonoConversion counts a mixdown as a format conversion (#576)", () => {
  it("turns a gain re-encode into a format conversion when the file is mixed down", () => {
    expect(
      annotated(monoVoice, {
        conversion: "gain",
        gainDb: -6,
        operation: "convert",
        reason: "Re-encoded to apply the sample's gain",
      }),
    ).toMatchObject({
      conversion: "format",
      forceMonoConversion: true,
      operation: "convert",
      reason: mixdownReason,
    });
  });

  it("keeps a format conversion's own reason", () => {
    const reason = "Sample rate 48000 Hz is not supported.";
    expect(
      annotated(monoVoice, {
        conversion: "format",
        operation: "convert",
        reason,
      }),
    ).toMatchObject({
      conversion: "format",
      forceMonoConversion: true,
      operation: "convert",
      reason,
    });
  });
});

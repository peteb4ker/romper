import { describe, expect, it, vi } from "vitest";

import { sampleCrudService } from "../crud/sampleCrudService.js";
import { sampleMetadataService } from "../metadata/sampleMetadataService.js";
import { SampleService } from "../sampleService.js";

vi.mock("../crud/sampleCrudService.js", () => ({
  sampleCrudService: {
    addSampleToSlot: vi.fn(),
    deleteSampleFromSlot: vi.fn(),
    moveSampleInKit: vi.fn(),
    restoreVoices: vi.fn(),
  },
}));
vi.mock("../metadata/sampleMetadataService.js", () => ({
  sampleMetadataService: { getSampleAudioBuffer: vi.fn() },
}));

const settings = { localStorePath: "/test/path" };

describe("SampleService", () => {
  it.each([
    [
      "addSampleToSlot",
      sampleCrudService,
      [settings, "A1", 1, 0, "/path/to/sample.wav"],
    ],
    ["deleteSampleFromSlot", sampleCrudService, [settings, "A1", 1, 0]],
    [
      "moveSampleInKit",
      sampleCrudService,
      [settings, "A1", 1, 0, 2, 1, "insert"],
    ],
    ["restoreVoices", sampleCrudService, [settings, "A1", []]],
    [
      "getSampleAudioBuffer",
      sampleMetadataService,
      [settings, "A1", 1, 0, "v0"],
    ],
  ] as const)("%s passes the call on", (method, target, args) => {
    const answer = { success: true };
    const passedOn = vi.mocked(
      (target as unknown as Record<string, (...args: unknown[]) => unknown>)[
        method
      ],
    );
    passedOn.mockReturnValue(answer);
    const service = new SampleService() as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;

    expect(service[method](...args)).toBe(answer);
    expect(passedOn).toHaveBeenCalledWith(...args);
  });
});

import { describe, expect, it, vi } from "vitest";

import { SampleValidationService } from "../sampleValidation.js";
import { sampleValidator } from "../validation/sampleValidator.js";

vi.mock("../../db/romperDbCoreORM.js");

describe("SampleValidationService", () => {
  const service = new SampleValidationService();

  it.each([
    ["validateVoiceAndSlot", [1, 5]],
    ["validateSampleFile", ["/path/to/sample.wav"]],
    ["validateVoiceNotLinkedPartner", ["/db/path", "A0", 2]],
  ] as const)("%s gives the validator's answer", (method, args) => {
    const answer = { error: "Refused", isValid: false };
    const validate = vi.spyOn(sampleValidator, method).mockReturnValue(answer);

    const result = (service[method] as (...args: unknown[]) => unknown)(
      ...args,
    );

    expect(result).toBe(answer);
    expect(validate).toHaveBeenCalledWith(...args);
    validate.mockRestore();
  });

  describe("[UC-21] validateSampleMovement", () => {
    it.each([
      [1, 2, 3, 4],
      [1, 0, 1, 3],
    ])("allows voice %d slot %d to voice %d slot %d", (...move) => {
      expect(service.validateSampleMovement(...move)).toEqual({
        success: true,
      });
    });

    it.each<[string, [number, number, number, number]]>([
      ["Source Voice number must be between 1 and 4", [0, 0, 2, 0]],
      ["Source Slot index must be between 0 and 11", [1, -1, 2, 0]],
      ["Destination Voice number must be between 1 and 4", [1, 0, 5, 0]],
      ["Destination Slot index must be between 0 and 11", [1, 0, 2, 12]],
      ["Cannot move sample to the same position", [1, 2, 1, 2]],
    ])("refuses: %s", (error, move) => {
      const result = service.validateSampleMovement(...move);

      expect(result.success).toBe(false);
      expect(result.error).toContain(error);
    });
  });
});

import type { FormatValidationResult } from "@romper/shared/audioTypes";

import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { defaultElectronFileAPIMock } from "../../../../../../tests/mocks/electron/electronFileAPI";
import { rejectionForIssues, useFileValidation } from "../useFileValidation";

/** The getDroppedFilePath mock vitest.setup.ts installs */
const getDroppedFilePath = vi.mocked(
  defaultElectronFileAPIMock.getDroppedFilePath,
);

/** A file dropped from the desktop, with the path Electron gives it */
const droppedFile = (name: string, path?: string) =>
  Object.assign(new File([], name), path === undefined ? {} : { path });

describe("useFileValidation", () => {
  const PATH = "/path/to/test.wav";
  const setup = () => renderHook(() => useFileValidation()).result.current;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("getFilePathFromDrop", () => {
    it("asks Electron for the file's path", async () => {
      const file = droppedFile("test.wav");
      getDroppedFilePath.mockResolvedValue(PATH);

      expect(await setup().getFilePathFromDrop(file)).toBe(PATH);
      expect(getDroppedFilePath).toHaveBeenCalledWith(file);
    });

    it.each([
      { api: undefined, file: droppedFile("test.wav", PATH), path: PATH },
      { api: {}, file: droppedFile("test.wav", PATH), path: PATH },
      { api: undefined, file: droppedFile("test.wav"), path: "test.wav" },
    ])(
      "takes $path from the file itself when Electron can't say ($api)",
      async ({ api, file, path }) => {
        vi.stubGlobal("electronFileAPI", api);

        expect(await setup().getFilePathFromDrop(file)).toBe(path);
      },
    );
  });

  describe("[UC-19] rejectionForIssues", () => {
    it("rejects a file of a kind Romper doesn't take", () => {
      expect(
        rejectionForIssues([
          { message: "Unsupported extension", type: "extension" },
          { message: "File access denied", type: "fileAccess" },
        ]),
      ).toBe("unsupported");
    });

    it("rejects a WAV that can't be read", () => {
      expect(
        rejectionForIssues([{ message: "Cannot read", type: "fileAccess" }]),
      ).toBe("unreadable");
      expect(
        rejectionForIssues([
          { message: "Invalid audio format", type: "invalidFormat" },
        ]),
      ).toBe("unreadable");
    });

    it("accepts issues that are converted at write time", () => {
      expect(
        rejectionForIssues([
          { message: "High bit depth", type: "bitDepth" },
          { message: "Unsupported sample rate", type: "sampleRate" },
        ]),
      ).toBeNull();
      expect(rejectionForIssues([])).toBeNull();
    });
  });

  describe("[UC-19] validateDroppedFile", () => {
    const validateSampleFormat = () =>
      vi.mocked(globalThis.electronAPI.validateSampleFormat);

    it.each([
      ["is ready for the card", []],
      [
        "is converted at write time",
        [{ message: "High bit depth", type: "bitDepth" }],
      ],
    ] as [string, FormatValidationResult["issues"]][])(
      "accepts a file that %s",
      async (_label, issues) => {
        const validation = {
          issues,
          isValid: issues.length === 0,
          metadata: { channels: 2, sampleRate: 44100 },
        };
        validateSampleFormat().mockResolvedValue({
          data: validation,
          success: true,
        });

        expect(await setup().validateDroppedFile(PATH)).toEqual({ validation });
        expect(validateSampleFormat()).toHaveBeenCalledWith(PATH);
      },
    );

    it("rejects a file of a kind Romper doesn't take", async () => {
      validateSampleFormat().mockResolvedValue({
        data: {
          issues: [{ message: "Unsupported extension", type: "extension" }],
          isValid: false,
        },
        success: true,
      });

      expect(await setup().validateDroppedFile(PATH)).toEqual({
        rejection: "unsupported",
      });
    });

    describe("when it can't check the file", () => {
      beforeEach(() => {
        vi.spyOn(console, "warn").mockImplementation(() => {});
      });

      afterEach(() => {
        vi.restoreAllMocks();
      });

      it.each([undefined, {}])("says so without main (%j)", async (api) => {
        vi.stubGlobal("electronAPI", api);

        expect(await setup().validateDroppedFile(PATH)).toEqual({
          rejection: "checkFailed",
        });
        expect(console.warn).toHaveBeenCalledWith(
          "[FileValidation] Format validation not available",
        );
      });

      it.each([
        { error: "Validation service unavailable", success: false },
        { success: true },
      ])("says so when main answers %j", async (answer) => {
        validateSampleFormat().mockResolvedValue(answer);

        expect(await setup().validateDroppedFile(PATH)).toEqual({
          rejection: "checkFailed",
        });
        expect(console.warn).toHaveBeenCalledWith(
          "[FileValidation] Format validation failed:",
          answer.error,
        );
      });
    });
  });
});

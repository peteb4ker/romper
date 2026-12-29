import type { SyncValidationError } from "@romper/shared/electronApi.js";

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { validateSampleFormatAsync } from "../../audioUtils.js";
import {
  CARD_NOT_RESPONDING_MESSAGE,
  CardNotRespondingError,
  CardRemovedError,
} from "../cardWatchdog";
import {
  type ErrorCategorizationResult,
  syncValidationService as service,
} from "../syncValidationService.js";

vi.mock("../../audioUtils.js", () => ({
  validateSampleFormatAsync: vi.fn(),
}));

describe("SyncValidationService", () => {
  describe("[UC-34] validateSyncSourceFile", () => {
    let dir: string;

    beforeEach(() => {
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "romper-sync-val-"));
    });

    afterEach(() => {
      fs.rmSync(dir, { force: true, recursive: true });
    });

    it.each([0, 1024])("accepts a file of %d bytes", async (size) => {
      const file = path.join(dir, "kick.wav");
      fs.writeFileSync(file, Buffer.alloc(size));
      const errors: SyncValidationError[] = [];

      expect(
        await service.validateSyncSourceFile("kick.wav", file, errors),
      ).toMatchObject({ isValid: true, stat: { size } });
      expect(errors).toEqual([]);
    });

    it("adds an error for each missing file", async () => {
      const names = ["gone.wav", "gone too.wav"];
      const errors: SyncValidationError[] = [];

      for (const name of names) {
        expect(
          await service.validateSyncSourceFile(
            name,
            path.join(dir, name),
            errors,
          ),
        ).toEqual({ isValid: false });
      }

      expect(errors).toEqual(
        names.map((filename) => {
          const sourcePath = path.join(dir, filename);
          return {
            error: `Source file not found: ${sourcePath}`,
            filename,
            sourcePath,
            type: "missing_file",
          };
        }),
      );
    });
  });

  it("[Q-01] validateSampleFormat reads the header asynchronously through audioUtils", async () => {
    const answer = { data: { issues: [], isValid: true }, success: true };
    vi.mocked(validateSampleFormatAsync).mockResolvedValue(answer);

    expect(await service.validateSampleFormat("/kick.wav")).toBe(answer);
    expect(validateSampleFormatAsync).toHaveBeenCalledWith("/kick.wav");
  });

  /** Messages, what they are categorized as, and the error they add */
  const CATEGORIES: {
    adds: SyncValidationError["type"];
    canRetry: boolean;
    messages: string[];
    says: string;
    type: ErrorCategorizationResult["type"];
  }[] = [
    {
      adds: "other",
      canRetry: true,
      messages: ["Network timeout occurred", "connection reset"],
      says: "Network error occurred while processing /kick.wav",
      type: "network",
    },
    {
      adds: "access_denied",
      canRetry: true,
      messages: [
        "Permission denied",
        "Access denied",
        "EACCES: open '/kick.wav'",
        "EPERM: operation not permitted",
      ],
      says: "Permission denied accessing /kick.wav",
      type: "permission",
    },
    {
      adds: "other",
      canRetry: false,
      messages: ["No space left on device", "Disk full", "ENOSPC: write"],
      says: "Insufficient disk space",
      type: "disk_space",
    },
    {
      adds: "missing_file",
      canRetry: false,
      messages: ["No such file or directory", "ENOENT: open", "File not found"],
      says: "File not found: /kick.wav",
      type: "file_access",
    },
    {
      adds: "invalid_format",
      canRetry: false,
      messages: [
        "Invalid format detected",
        "Unsupported format",
        "Unsupported codec in file",
      ],
      says: "Unsupported audio format in /kick.wav",
      type: "format_error",
    },
    {
      adds: "other",
      canRetry: true,
      messages: ["Something unexpected"],
      says: "An unexpected error occurred while processing /kick.wav: Something unexpected",
      type: "unknown",
    },
  ];

  const MESSAGES = CATEGORIES.flatMap(({ messages, ...category }) =>
    messages.map((message) => ({ message, ...category })),
  );

  it.each(MESSAGES)(
    "takes '$message' for a $type error",
    ({ adds, canRetry, message, says, type }) => {
      const result = service.categorizeError(new Error(message), "/kick.wav");
      expect(result).toMatchObject({ canRetry, type });
      expect(result.userMessage).toContain(says);

      // Without a path, the message doesn't mention one
      const { userMessage } = service.categorizeError(new Error(message));
      expect(userMessage).not.toMatch(/undefined|kick/);

      const errors: SyncValidationError[] = [];
      service.addValidationError(
        errors,
        "kick.wav",
        "/kick.wav",
        new Error(message),
      );
      expect(errors).toEqual([
        {
          error: result.userMessage,
          filename: "kick.wav",
          sourcePath: "/kick.wav",
          type: adds,
        },
      ]);
    },
  );

  it.each(["String error message", 42, null, undefined])(
    "categorizes %j, which isn't an Error, by its text",
    (error) => {
      const result = service.categorizeError(error);

      expect(result.type).toBe("unknown");
      expect(result.userMessage).toContain(String(error));
    },
  );

  it("[UC-34] passes on the card watchdog's messages as they are, with a retry (#653)", () => {
    expect(
      service.categorizeError(new CardNotRespondingError(), "/card/kick.wav"),
    ).toEqual({
      canRetry: true,
      type: "card_not_responding",
      userMessage: CARD_NOT_RESPONDING_MESSAGE,
    });

    const removed = new CardRemovedError();
    expect(service.categorizeError(removed, "/card/kick.wav")).toEqual({
      canRetry: true,
      type: "card_removed",
      userMessage: removed.message,
    });
  });
});

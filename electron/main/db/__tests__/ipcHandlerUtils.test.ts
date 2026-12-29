import { afterEach, describe, expect, it, vi } from "vitest";

import {
  checkSampleSourceAccess,
  rememberKitSampleSources,
} from "../../security/sampleSourceAccess.js";
import { sampleService } from "../../services/sampleService.js";
import {
  createDbHandler,
  createSampleOperationHandler,
  validateAndGetDbDir,
} from "../ipcHandlerUtils";

vi.mock("../../services/sampleService.js", () => ({
  sampleService: {
    addSampleToSlot: vi.fn(() => ({ data: { sampleId: 1 }, success: true })),
    deleteSampleFromSlot: vi.fn(() => ({ success: true })),
  },
}));

vi.mock("../../security/sampleSourceAccess.js", () => ({
  checkSampleSourceAccess: vi.fn(() => Promise.resolve({ ok: true })),
  rememberKitSampleSources: vi.fn(() => Promise.resolve()),
}));

const SETTINGS = { localStorePath: "/store" };
const DB_DIR = "/store/.romperdb";
const NO_STORE = { error: "No local store path configured", success: false };

describe("validateAndGetDbDir", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("finds the database in the saved store", () => {
    expect(validateAndGetDbDir(SETTINGS)).toEqual({
      dbDir: DB_DIR,
      success: true,
    });
  });

  it("prefers the ROMPER_LOCAL_PATH override", () => {
    vi.stubEnv("ROMPER_LOCAL_PATH", "/env/store");

    expect(validateAndGetDbDir(SETTINGS)).toMatchObject({
      dbDir: "/env/store/.romperdb",
    });
  });

  it("fails without a store", () => {
    expect(validateAndGetDbDir({ localStorePath: null })).toEqual(NO_STORE);
  });
});

describe("createDbHandler", () => {
  it.each(["a value", "a promise"])(
    "passes on what a handler answers with %s",
    async (kind) => {
      const answer = { data: "kit", success: true };
      const handler = vi.fn((..._args: unknown[]) =>
        kind === "a promise" ? Promise.resolve(answer) : answer,
      );

      expect(await createDbHandler(SETTINGS, handler)({}, "A0", 1)).toBe(
        answer,
      );
      expect(handler).toHaveBeenCalledWith(DB_DIR, "A0", 1);
    },
  );

  it("doesn't run the handler without a store", async () => {
    const handler = vi.fn();

    expect(await createDbHandler({}, handler)({})).toEqual(NO_STORE);
    expect(handler).not.toHaveBeenCalled();
  });

  it("lets a handler's error through", async () => {
    const handler = createDbHandler(SETTINGS, () => {
      throw new Error("Handler error");
    });

    await expect(handler({})).rejects.toThrow("Handler error");
  });
});

describe("createSampleOperationHandler", () => {
  const add = createSampleOperationHandler(SETTINGS, "add");
  const remove = createSampleOperationHandler(SETTINGS, "delete");

  it("adds a sample the user gave Romper", async () => {
    expect(await add({}, "A0", 1, 0, "/kick.wav")).toEqual({
      data: { sampleId: 1 },
      success: true,
    });
    expect(checkSampleSourceAccess).toHaveBeenCalledWith(SETTINGS, "/kick.wav");
    expect(sampleService.addSampleToSlot).toHaveBeenCalledWith(
      SETTINGS,
      "A0",
      1,
      0,
      "/kick.wav",
    );
    // Nothing is removed, so undo needs no sources
    expect(rememberKitSampleSources).not.toHaveBeenCalled();
  });

  it("refuses to add without a file", async () => {
    expect(await add({}, "A0", 1, 0)).toEqual({
      error: "File path required for add operation",
      success: false,
    });
    expect(sampleService.addSampleToSlot).not.toHaveBeenCalled();
  });

  it("refuses to add a file the user never gave Romper", async () => {
    vi.mocked(checkSampleSourceAccess).mockResolvedValue({
      error: "Access denied: outside",
      ok: false,
    });

    expect(await add({}, "A0", 1, 0, "/Users/me/.ssh/id_rsa")).toEqual({
      error: "Access denied: outside",
      success: false,
    });
    expect(sampleService.addSampleToSlot).not.toHaveBeenCalled();
  });

  it("deletes a sample once the kit's sources are remembered, so undo can re-add them", async () => {
    vi.mocked(sampleService.deleteSampleFromSlot).mockImplementation(() => {
      expect(rememberKitSampleSources).toHaveBeenCalledWith(SETTINGS, "A0");
      return { success: true };
    });

    expect(await remove({}, "A0", 1, 0)).toEqual({ success: true });
    expect(sampleService.deleteSampleFromSlot).toHaveBeenCalledWith(
      SETTINGS,
      "A0",
      1,
      0,
    );
    expect(checkSampleSourceAccess).not.toHaveBeenCalled();
  });

  it.each([
    ["add", new Error("Service error"), "Service error"],
    ["add", "String error", "String error"],
    ["add", null, "null"],
    ["delete", new Error("Delete failed"), "Delete failed"],
  ])(
    "answers an %s that throws %s with an error",
    async (type, thrown, says) => {
      const fail = () => {
        throw thrown;
      };
      vi.mocked(sampleService.addSampleToSlot).mockImplementation(fail);
      vi.mocked(sampleService.deleteSampleFromSlot).mockImplementation(fail);

      expect(
        await (type === "add"
          ? add({}, "A0", 1, 0, "/kick.wav")
          : remove({}, "A0", 1, 0)),
      ).toEqual({
        error: `Failed to perform sample operation: ${says}`,
        success: false,
      });
    },
  );

  it("answers an operation it doesn't know with an error", async () => {
    const handler = createSampleOperationHandler(SETTINGS, "other" as "add");

    expect(await handler({}, "A0", 1, 0)).toEqual({
      error: "Unknown operation type",
      success: false,
    });
  });
});

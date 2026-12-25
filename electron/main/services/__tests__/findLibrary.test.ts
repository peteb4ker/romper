import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { findLibrary, NO_LIBRARY_MESSAGE } from "../findLibrary.js";
import { writeSetupRecord } from "../setupRecord.js";

describe("[UC-04] [UC-05] findLibrary", () => {
  let docs: string;
  const makeLibrary = (name: string) => {
    const folder = path.join(docs, name);
    fs.mkdirSync(path.join(folder, ".romperdb"), { recursive: true });
    fs.mkdirSync(path.join(folder, "A0"));
    return folder;
  };

  beforeEach(() => {
    docs = fs.mkdtempSync(path.join(os.tmpdir(), "romper-find-library-"));
  });

  afterEach(() => {
    fs.rmSync(docs, { force: true, recursive: true });
  });

  it("takes the library's own folder", () => {
    const folder = makeLibrary("romper");
    expect(findLibrary(folder)).toEqual({ folder });
  });

  it.each([".romperdb", "A0"])("takes the library around its %s", (name) => {
    const folder = makeLibrary("romper");
    expect(findLibrary(path.join(folder, name))).toEqual({ folder });
  });

  it("takes the only library inside the folder", () => {
    fs.mkdirSync(path.join(docs, "photos"));
    fs.writeFileSync(path.join(docs, "notes.txt"), "");
    const folder = makeLibrary("romper");
    expect(findLibrary(docs)).toEqual({ folder });
  });

  it("takes a library setup never finished, so opening it can say so", () => {
    const folder = path.join(docs, "romper");
    writeSetupRecord(folder, ["A0"]);
    expect(findLibrary(folder)).toEqual({ folder });
  });

  it("asks which when the folder holds several", () => {
    makeLibrary("romper");
    makeLibrary("romper old");
    expect(findLibrary(docs)).toEqual({
      error:
        'There\'s more than one Romper library in this folder: "romper", "romper old". Choose the one to open.',
    });
  });

  it("looks no deeper than that", () => {
    makeLibrary(path.join("music", "romper"));
    expect(findLibrary(docs)).toEqual({ error: NO_LIBRARY_MESSAGE });
  });

  it("finds nothing in a folder that isn't there", () => {
    expect(findLibrary(path.join(docs, "gone", "romper"))).toEqual({
      error: NO_LIBRARY_MESSAGE,
    });
  });
});

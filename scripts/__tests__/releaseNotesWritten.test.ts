// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  generateReleaseData,
  readWrittenNotes,
  renderReleaseNotes,
} from "../release/generate-notes.js";

describe("readWrittenNotes [Q-05]", () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "romper-notes-"));
    fs.writeFileSync(path.join(dir, "1.5.0.md"), "What's new\n");
  });

  afterEach(() => {
    fs.rmSync(dir, { force: true, recursive: true });
  });

  it("reads the version's file, and a release candidate reads its final version's", () => {
    expect(readWrittenNotes("1.5.0", dir)).toBe("What's new");
    expect(readWrittenNotes("1.5.0-rc.1", dir)).toBe("What's new");
  });

  it("returns null when there is no file, or it's empty", () => {
    fs.writeFileSync(path.join(dir, "1.5.1.md"), "\n");

    expect(readWrittenNotes("1.6.0", dir)).toBeNull();
    expect(readWrittenNotes("1.5.1", dir)).toBeNull();
  });
});

describe("hand-written release notes [Q-05]", () => {
  const BASE = {
    commitCount: 2,
    contributors: ["Someone"],
    date: "2026-12-25",
    features: ["**kits**: a new feature"],
    other: ["tidy a script"],
    previous_version: "v1.4.0",
    version: "1.5.0",
  };

  it("replace the generated lists and keep the downloads", () => {
    const notes = renderReleaseNotes({
      ...BASE,
      notes: "## New look\n\n- It's `restyled` & quick",
    });

    expect(notes).toContain("## New look\n\n- It's `restyled` & quick\n");
    expect(notes).not.toContain("a new feature");
    expect(notes).not.toContain("tidy a script");
    expect(notes).not.toContain("No known issues");
    expect(notes).not.toContain("@Someone");
    expect(notes).toContain("`Romper-1.5.0.Setup.exe`");
    expect(notes).toContain("compare/v1.4.0...v1.5.0");
  });

  it("don't ask GitHub for the fixed issues", () => {
    const getFixedIssues = vi.fn();

    const data = generateReleaseData(
      "1.5.0",
      { notes: "Written" },
      { getFixedIssues },
    );

    expect(getFixedIssues).not.toHaveBeenCalled();
    expect(data.notes).toBe("Written");
    expect(data.fixed_issues).toBeNull();
  });
});

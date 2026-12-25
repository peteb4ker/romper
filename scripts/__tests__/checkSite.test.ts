import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkSite } from "../check-site.mjs";

describe("checkSite", () => {
  let root: string;
  const page = (file: string, html: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), html);
  };

  beforeEach(() => {
    root = mkdtempSync(path.join(os.tmpdir(), "romper-site-"));
    page("index.html", '<a href="/romper/faq/#why">FAQ</a>');
    page("faq/index.html", '<h2 id="why">Why</h2>');
  });
  afterEach(() => rmSync(root, { force: true, recursive: true }));

  it("passes a site whose links all lead somewhere", () => {
    page("logo.png", "");
    page(
      "manual/index.html",
      '<a href="../faq">FAQ</a><img src="/romper/logo.png"><a href="https://squarp.net/x">Squarp</a>',
    );

    expect(checkSite(root)).toEqual([]);
  });

  it("finds missing pages, files and headings", () => {
    page(
      "manual/index.html",
      '<a href="faq">FAQ</a><img src="/romper/gone.png"><a href="/romper/faq/#how">How</a>',
    );

    expect(checkSite(root)).toEqual([
      '/romper/manual/: "faq" isn\'t there',
      '/romper/manual/: "/romper/gone.png" isn\'t there',
      '/romper/manual/: "/romper/faq/#how" has no such heading',
    ]);
  });

  it("finds Markdown that wasn't rendered, but not in code", () => {
    page("a/index.html", "<div>\n# Questions\n</div>");
    page("b/index.html", "<p>Never **ever** do</p>");
    page("c/index.html", "<pre># comment\n**x**</pre>");

    expect(checkSite(root)).toEqual([
      '/romper/a/: raw Markdown, "# Questions"',
      '/romper/b/: raw Markdown, "**ever**"',
    ]);
  });
});

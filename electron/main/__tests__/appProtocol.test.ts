import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("electron", () => ({
  net: { fetch: vi.fn(async () => new Response("file contents")) },
  protocol: { handle: vi.fn(), registerSchemesAsPrivileged: vi.fn() },
}));

import { net, protocol } from "electron";

import {
  APP_INDEX_URL,
  registerAppProtocol,
  registerAppSchemePrivileges,
  resolveAppFile,
  serveAppRequest,
} from "../appProtocol";

// GHSA-378q-8jmr-34x8: the built renderer is served from app://romper, and
// only the files in its own folder are reachable there
describe("[Q-03] app:// scheme", () => {
  let base: string;
  let root: string;

  beforeEach(() => {
    vi.clearAllMocks();
    // realpath: macOS's temp folder is behind a /var -> /private/var link
    base = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "romper-app-scheme-")),
    );
    root = path.join(base, "renderer");
    fs.mkdirSync(path.join(root, "assets", "fonts"), { recursive: true });
    fs.writeFileSync(path.join(root, "index.html"), "<!doctype html>");
    fs.writeFileSync(path.join(root, "assets", "index-abc.js"), "export {}");
    fs.writeFileSync(path.join(root, "assets", "fonts", "Inter.woff2"), "");
    fs.writeFileSync(path.join(root, "assets", "a b.css"), "");
    // Beside the folder, not in it
    fs.writeFileSync(path.join(base, "secret.txt"), "secret");
    fs.writeFileSync(path.join(base, "renderer-other.txt"), "secret");
  });

  afterEach(() => {
    fs.rmSync(base, { force: true, recursive: true });
  });

  describe("resolveAppFile", () => {
    it("serves the index page and the built assets", async () => {
      expect(await resolveAppFile(APP_INDEX_URL, root)).toBe(
        path.join(root, "index.html"),
      );
      expect(
        await resolveAppFile("app://romper/assets/index-abc.js", root),
      ).toBe(path.join(root, "assets", "index-abc.js"));
      expect(
        await resolveAppFile("app://romper/assets/fonts/Inter.woff2", root),
      ).toBe(path.join(root, "assets", "fonts", "Inter.woff2"));
      expect(await resolveAppFile("app://romper/assets/a%20b.css", root)).toBe(
        path.join(root, "assets", "a b.css"),
      );
    });

    it("ignores the query and hash", async () => {
      expect(await resolveAppFile(`${APP_INDEX_URL}?v=1#/kits/A0`, root)).toBe(
        path.join(root, "index.html"),
      );
    });

    it("refuses ../ and its encoded forms", async () => {
      for (const url of [
        "app://romper/../secret.txt",
        "app://romper/assets/../../secret.txt",
        "app://romper/%2e%2e/secret.txt",
        "app://romper/%2E%2E/%2e%2e/secret.txt",
        "app://romper/.%2e/secret.txt",
        "app://romper/..%2fsecret.txt",
        "app://romper/..%2Fsecret.txt",
        "app://romper/assets%2F..%2F..%2Fsecret.txt",
        "app://romper/..%5csecret.txt",
        "app://romper/..\\secret.txt",
        "app://romper/assets/..%5C..%5Csecret.txt",
      ]) {
        expect(await resolveAppFile(url, root), url).toBeNull();
      }
    });

    it("refuses absolute paths, drive letters and NUL", async () => {
      for (const url of [
        `app://romper/${encodeURIComponent(path.join(base, "secret.txt"))}`,
        "app://romper/%2Fetc%2Fhosts",
        "app://romper/C:%5CWindows%5Cwin.ini",
        "app://romper/C:/Windows/win.ini",
        "app://romper/index.html%00.js",
      ]) {
        expect(await resolveAppFile(url, root), url).toBeNull();
      }
      // An empty segment is skipped, so this stays inside the folder
      expect(await resolveAppFile("app://romper//etc/hosts", root)).toBeNull();
    });

    it("refuses other hosts, schemes, ports and credentials", async () => {
      for (const url of [
        "app://evil/index.html",
        "app://romper.evil/index.html",
        "app://romper:1234/index.html",
        "app://user@romper/index.html",
        "app:index.html",
        "file:///index.html",
        pathToFileURL(path.join(root, "index.html")).href,
        "https://romper/index.html",
        "not a url",
      ]) {
        expect(await resolveAppFile(url, root), url).toBeNull();
      }
    });

    it("refuses folders, the folder itself and missing files", async () => {
      for (const url of [
        "app://romper/",
        "app://romper",
        "app://romper/assets",
        "app://romper/assets/",
        "app://romper/missing.js",
      ]) {
        expect(await resolveAppFile(url, root), url).toBeNull();
      }
    });

    it("refuses a link that points out of the folder", async () => {
      fs.symlinkSync(
        path.join(base, "secret.txt"),
        path.join(root, "assets", "linked.txt"),
      );
      fs.symlinkSync(base, path.join(root, "up"), "dir");

      expect(
        await resolveAppFile("app://romper/assets/linked.txt", root),
      ).toBeNull();
      expect(
        await resolveAppFile("app://romper/up/secret.txt", root),
      ).toBeNull();
    });

    it("follows a link that stays inside the folder", async () => {
      fs.symlinkSync(
        path.join(root, "index.html"),
        path.join(root, "assets", "home.html"),
      );
      expect(await resolveAppFile("app://romper/assets/home.html", root)).toBe(
        path.join(root, "index.html"),
      );
    });

    it("serves from a folder that is itself behind a link", async () => {
      const linkedRoot = path.join(base, "linked-renderer");
      fs.symlinkSync(root, linkedRoot, "dir");
      expect(await resolveAppFile(APP_INDEX_URL, linkedRoot)).toBe(
        path.join(root, "index.html"),
      );
    });

    it("serves nothing when the folder is missing", async () => {
      expect(
        await resolveAppFile(APP_INDEX_URL, path.join(base, "missing")),
      ).toBeNull();
    });
  });

  describe("serveAppRequest", () => {
    it("fetches the file through its file: URL", async () => {
      const response = await serveAppRequest(
        { method: "GET", url: "app://romper/assets/index-abc.js" },
        root,
      );

      expect(await response.text()).toBe("file contents");
      expect(net.fetch).toHaveBeenCalledWith(
        pathToFileURL(path.join(root, "assets", "index-abc.js")).href,
      );
    });

    it("answers 404 for anything outside the folder, without reading it", async () => {
      const response = await serveAppRequest(
        { method: "GET", url: "app://romper/%2e%2e/secret.txt" },
        root,
      );

      expect(response.status).toBe(404);
      expect(net.fetch).not.toHaveBeenCalled();
    });

    it("answers 405 to anything but GET and HEAD", async () => {
      const response = await serveAppRequest(
        { method: "POST", url: APP_INDEX_URL },
        root,
      );

      expect(response.status).toBe(405);
      expect(net.fetch).not.toHaveBeenCalled();
    });
  });

  describe("registration", () => {
    it("registers app: as a standard, secure scheme that supports fetch", () => {
      registerAppSchemePrivileges();

      expect(protocol.registerSchemesAsPrivileged).toHaveBeenCalledWith([
        {
          privileges: { secure: true, standard: true, supportFetchAPI: true },
          scheme: "app",
        },
      ]);
    });

    it("serves the scheme from the given folder", async () => {
      registerAppProtocol(root);

      expect(protocol.handle).toHaveBeenCalledWith("app", expect.any(Function));
      const handler = vi.mocked(protocol.handle).mock.calls[0][1];
      const response = await handler(new Request(APP_INDEX_URL));
      expect(await response.text()).toBe("file contents");
      expect(net.fetch).toHaveBeenCalledWith(
        pathToFileURL(path.join(root, "index.html")).href,
      );
    });
  });
});

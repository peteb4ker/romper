import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

import {
  type AppNavigationTarget,
  EXTERNAL_LINK_ALLOWLIST,
  isAllowedAppNavigation,
  isAllowedExternalUrl,
  isDevelopmentMode,
  resolveAppTarget,
} from "../navigationPolicy";

const INDEX_URL = "app://romper/index.html";
const appTarget: AppNavigationTarget = { indexUrl: INDEX_URL, kind: "app" };
const devTarget: AppNavigationTarget = {
  devServerOrigin: "http://localhost:5173",
  kind: "dev",
};
// Where the built page used to load from, before it had its own scheme
const BUILT_INDEX_FILE = pathToFileURL(
  "/Applications/Romper.app/Contents/Resources/app/dist/renderer/index.html",
).href;

describe("isAllowedAppNavigation (RE-02)", () => {
  describe("built app (app: target)", () => {
    it("allows the app's own index.html", () => {
      expect(isAllowedAppNavigation(INDEX_URL, appTarget)).toBe(true);
    });

    it("allows index.html with a hash route or query string", () => {
      for (const url of [
        `${INDEX_URL}#/kits`,
        `${INDEX_URL}#/about`,
        `${INDEX_URL}?reload=1#/`,
      ]) {
        expect(isAllowedAppNavigation(url, appTarget), url).toBe(true);
      }
    });

    it("[Q-03] trusts no file: page, not even the built index.html (GHSA-378q-8jmr-34x8)", () => {
      for (const url of [
        BUILT_INDEX_FILE,
        `${BUILT_INDEX_FILE}#/kits`,
        "file:///tmp/evil.html",
        "file:///index.html",
        "file://romper/index.html",
      ]) {
        expect(isAllowedAppNavigation(url, appTarget), url).toBe(false);
      }
    });

    it("blocks the app's other files and paths", () => {
      for (const url of [
        "app://romper/",
        "app://romper",
        "app://romper/assets/index.js",
        "app://romper/other.html",
        "app://romper/index.html/",
        "app://romper/index.html.html",
        "app://romper/INDEX.html",
        "app://romper/sub/index.html",
        "app://romper//index.html",
      ]) {
        expect(isAllowedAppNavigation(url, appTarget), url).toBe(false);
      }
    });

    it("compares the normalized path, so ../ that lands back on index.html is the same page", () => {
      // WHATWG URL parsing collapses dot segments before we see the path
      expect(
        isAllowedAppNavigation("app://romper/assets/../index.html", appTarget),
      ).toBe(true);
      expect(
        isAllowedAppNavigation("app://romper/x/%2e%2e/index.html", appTarget),
      ).toBe(true);
    });

    it("blocks other hosts, ports, credentials and schemes", () => {
      for (const url of [
        "app://evil/index.html",
        "app://romper.evil/index.html",
        "app://ROMPER/index.html",
        "app://romper:8080/index.html",
        "app://user@romper/index.html",
        "app://user:pass@romper/index.html",
        "app:romper/index.html",
        "app:/index.html",
        "apps://romper/index.html",
        "romper://romper/index.html",
        "https://romper/index.html",
        "http://romper/index.html",
      ]) {
        expect(isAllowedAppNavigation(url, appTarget), url).toBe(false);
      }
    });

    it("blocks encoded path separators", () => {
      expect(
        isAllowedAppNavigation("app://romper/x%2F..%2Findex.html", appTarget),
      ).toBe(false);
      expect(
        isAllowedAppNavigation("app://romper/%2Findex.html", appTarget),
      ).toBe(false);
    });

    it("blocks data:, javascript:, blob:, about: and other schemes", () => {
      for (const url of [
        "data:text/html,<script>alert(1)</script>",
        "data:text/html;base64,PGgxPmhpPC9oMT4=",
        "javascript:alert(1)",
        "blob:app://romper/1234-5678",
        "about:blank",
        "chrome://settings",
        "devtools://devtools/bundled/inspector.html",
        "ftp://example.com/index.html",
      ]) {
        expect(isAllowedAppNavigation(url, appTarget), url).toBe(false);
      }
    });

    it("blocks http(s) URLs, including the dev server", () => {
      expect(isAllowedAppNavigation("https://example.com/", appTarget)).toBe(
        false,
      );
      expect(isAllowedAppNavigation("http://localhost:5173/", appTarget)).toBe(
        false,
      );
    });

    it("blocks empty and unparseable URLs, and everything when the index URL is malformed", () => {
      expect(isAllowedAppNavigation("", appTarget)).toBe(false);
      expect(isAllowedAppNavigation("not a url", appTarget)).toBe(false);
      expect(isAllowedAppNavigation("/index.html", appTarget)).toBe(false);
      expect(
        isAllowedAppNavigation(INDEX_URL, { indexUrl: "nope", kind: "app" }),
      ).toBe(false);
    });

    it("never trusts a file: index URL, even if one were configured", () => {
      expect(
        isAllowedAppNavigation(BUILT_INDEX_FILE, {
          indexUrl: BUILT_INDEX_FILE,
          kind: "app",
        }),
      ).toBe(false);
    });
  });

  describe("development (dev-server target)", () => {
    it("allows the dev-server origin, with any path, query or hash", () => {
      expect(isAllowedAppNavigation("http://localhost:5173", devTarget)).toBe(
        true,
      );
      expect(isAllowedAppNavigation("http://localhost:5173/", devTarget)).toBe(
        true,
      );
      expect(
        isAllowedAppNavigation("http://localhost:5173/#/kits", devTarget),
      ).toBe(true);
      expect(
        isAllowedAppNavigation(
          "http://localhost:5173/index.html?x=1",
          devTarget,
        ),
      ).toBe(true);
    });

    it("blocks other ports, hosts and schemes on the same host", () => {
      for (const url of [
        "http://localhost:5174/",
        "http://localhost/",
        "https://localhost:5173/",
        "http://127.0.0.1:5173/",
        "http://localhost.evil.example:5173/",
        "http://evil.example/",
        "https://example.com/",
        "ws://localhost:5173/",
      ]) {
        expect(isAllowedAppNavigation(url, devTarget), url).toBe(false);
      }
    });

    it("blocks userinfo tricks that point at another host", () => {
      expect(
        isAllowedAppNavigation(
          "http://localhost:5173@evil.example/",
          devTarget,
        ),
      ).toBe(false);
    });

    it("blocks file:, data: and javascript: URLs in dev too", () => {
      expect(isAllowedAppNavigation(INDEX_URL, devTarget)).toBe(false);
      expect(isAllowedAppNavigation(BUILT_INDEX_FILE, devTarget)).toBe(false);
      expect(isAllowedAppNavigation("file:///tmp/evil.html", devTarget)).toBe(
        false,
      );
      expect(isAllowedAppNavigation("data:text/html,hi", devTarget)).toBe(
        false,
      );
      expect(isAllowedAppNavigation("javascript:alert(1)", devTarget)).toBe(
        false,
      );
    });

    it("honours a non-default dev-server port", () => {
      const target: AppNavigationTarget = {
        devServerOrigin: "http://localhost:5199",
        kind: "dev",
      };
      expect(isAllowedAppNavigation("http://localhost:5199/#/", target)).toBe(
        true,
      );
      expect(isAllowedAppNavigation("http://localhost:5173/#/", target)).toBe(
        false,
      );
    });

    it("blocks everything when the configured dev origin is malformed or not http", () => {
      expect(
        isAllowedAppNavigation("http://localhost:5173/", {
          devServerOrigin: "not a url",
          kind: "dev",
        }),
      ).toBe(false);
      expect(
        isAllowedAppNavigation("file:///tmp/x.html", {
          devServerOrigin: "file:///tmp/x.html",
          kind: "dev",
        }),
      ).toBe(false);
    });
  });
});

describe("[Q-03] isAllowedExternalUrl (GHSA-378q-8jmr-34x8)", () => {
  it("allows the links Romper makes", () => {
    for (const url of [
      "https://github.com/peteb4ker/romper",
      "https://github.com/peteb4ker/romper/",
      "https://github.com/peteb4ker/romper/issues",
      "https://peteb4ker.github.io/romper/manual/",
      "https://squarp.net/rample/manual/",
      "https://opensource.org/licenses/MIT",
      "https://GitHub.com/peteb4ker/romper/issues#top",
      "https://github.com:443/peteb4ker/romper",
    ]) {
      expect(isAllowedExternalUrl(url), url).toBe(true);
    }
  });

  it("refuses other sites, and other paths on Romper's sites", () => {
    for (const url of [
      "https://example.com/?data=1",
      "https://github.com/",
      "https://github.com/peteb4ker",
      "https://github.com/peteb4ker/romper-evil",
      "https://github.com/someone-else/romper",
      "https://github.com/peteb4ker/romper/../../evil/repo",
      "https://github.com/peteb4ker/romper%2F..%2F..%2Fevil",
      "https://gist.github.com/peteb4ker/romper",
      "https://evil.github.io/romper/",
      "https://peteb4ker.github.io/other/",
      "https://squarp.net/",
      "https://data.squarp.net/rample/x",
      "https://opensource.org/",
      "https://github.com.evil.example/peteb4ker/romper",
      "https://evil.example/github.com/peteb4ker/romper",
    ]) {
      expect(isAllowedExternalUrl(url), url).toBe(false);
    }
  });

  it("refuses http, other ports, credentials and other schemes", () => {
    for (const url of [
      "http://github.com/peteb4ker/romper",
      "https://github.com:8443/peteb4ker/romper",
      "https://user@github.com/peteb4ker/romper",
      "https://user:pass@github.com/peteb4ker/romper",
      "file:///tmp/evil.html",
      "data:text/html,hi",
      "javascript:alert(1)",
      "mailto:someone@example.com",
      "smb://server/share",
      "app://romper/index.html",
      "",
      "not a url",
    ]) {
      expect(isAllowedExternalUrl(url), url).toBe(false);
    }
  });

  it("names each host once, by hostname, with an absolute path prefix", () => {
    const hosts = EXTERNAL_LINK_ALLOWLIST.map(({ host }) => host);
    expect(new Set(hosts).size).toBe(hosts.length);
    for (const { host, pathPrefix } of EXTERNAL_LINK_ALLOWLIST) {
      expect(host).toBe(host.toLowerCase());
      expect(host).not.toMatch(/[:/]/);
      expect(pathPrefix).toMatch(/^\/[^/]/);
      expect(pathPrefix.endsWith("/")).toBe(false);
    }
  });
});

// A link that isn't on the allowlist does nothing when clicked, so every
// link in the app's source must be on it
describe("[Q-03] every link Romper makes is on the allowlist", () => {
  const ROOT = path.resolve(__dirname, "../../..");
  const SOURCES = ["app/renderer", "electron/main"];

  function sourceFiles(dir: string): string[] {
    return fs
      .readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter(
        (entry) =>
          entry.isFile() &&
          /\.tsx?$/.test(entry.name) &&
          !entry.parentPath.includes("__tests__"),
      )
      .map((entry) => path.join(entry.parentPath, entry.name));
  }

  it("finds the links and allows each one", () => {
    const links = new Set<string>();
    for (const dir of SOURCES) {
      for (const file of sourceFiles(path.join(ROOT, dir))) {
        const code = fs.readFileSync(file, "utf8");
        for (const match of code.matchAll(
          /(?:href=|openExternal\(\s*)"(https?:\/\/[^"]+)"/g,
        )) {
          links.add(match[1]);
        }
      }
    }

    // About, the status bar and the Help menu link to all four sites
    expect(links.size).toBeGreaterThanOrEqual(EXTERNAL_LINK_ALLOWLIST.length);
    for (const link of links) {
      expect(isAllowedExternalUrl(link), link).toBe(true);
    }
  });
});

describe("[Q-03] isDevelopmentMode", () => {
  it("is false for a packaged build, whatever NODE_ENV says", () => {
    expect(isDevelopmentMode(true, "development")).toBe(false);
    expect(isDevelopmentMode(true, "production")).toBe(false);
    expect(isDevelopmentMode(true, undefined)).toBe(false);
  });

  it("is true only for an unpackaged build with NODE_ENV=development", () => {
    expect(isDevelopmentMode(false, "development")).toBe(true);
    expect(isDevelopmentMode(false, "production")).toBe(false);
    expect(isDevelopmentMode(false, "test")).toBe(false);
    expect(isDevelopmentMode(false, undefined)).toBe(false);
  });
});

describe("[Q-03] resolveAppTarget", () => {
  const base = { indexUrl: INDEX_URL, vitePort: "5199" };

  it("trusts only its own page when packaged, ignoring NODE_ENV and the dev port", () => {
    const target = resolveAppTarget({
      ...base,
      isPackaged: true,
      nodeEnv: "development",
    });
    expect(target).toEqual({ indexUrl: INDEX_URL, kind: "app" });
    expect(isAllowedAppNavigation("http://localhost:5199/", target)).toBe(
      false,
    );
    expect(isAllowedAppNavigation(INDEX_URL, target)).toBe(true);
  });

  it("uses the dev server (default port 5173) when unpackaged in development", () => {
    expect(
      resolveAppTarget({
        ...base,
        isPackaged: false,
        nodeEnv: "development",
      }),
    ).toEqual({ devServerOrigin: "http://localhost:5199", kind: "dev" });
    expect(
      resolveAppTarget({
        indexUrl: INDEX_URL,
        isPackaged: false,
        nodeEnv: "development",
        vitePort: undefined,
      }),
    ).toEqual({ devServerOrigin: "http://localhost:5173", kind: "dev" });
  });

  it("uses its own page when unpackaged outside development", () => {
    expect(
      resolveAppTarget({ ...base, isPackaged: false, nodeEnv: "production" }),
    ).toEqual({ indexUrl: INDEX_URL, kind: "app" });
  });
});

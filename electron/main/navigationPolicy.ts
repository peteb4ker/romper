/**
 * Where the app's own renderer page lives, which decides which navigations
 * the main window may make (RE-02) and which page IPC is accepted from.
 *
 * - `dev`: the renderer is served by the Vite dev server, so any URL on that
 *   exact origin (scheme + host + port) is the app.
 * - `app`: the built renderer is served from its own scheme (`appProtocol.ts`),
 *   and only its index page, `indexUrl`, is the app. A `file:` page never is
 *   (GHSA-378q-8jmr-34x8).
 */
export type AppNavigationTarget =
  | { devServerOrigin: string; kind: "dev" }
  | { indexUrl: string; kind: "app" };

/**
 * A link Romper hands to the user's browser: https on the default port,
 * no credentials, on one of these hosts at or under the path prefix
 * (GHSA-378q-8jmr-34x8). Anything else is refused, so script in the
 * renderer can't send data out by opening a URL of its own.
 *
 * These are every site Romper links to; a new link needs an entry here.
 */
export const EXTERNAL_LINK_ALLOWLIST: readonly {
  host: string;
  pathPrefix: string;
}[] = [
  // The project's repository and issues (About)
  { host: "github.com", pathPrefix: "/peteb4ker/romper" },
  // Romper's manual (status bar, Help menu)
  { host: "peteb4ker.github.io", pathPrefix: "/romper" },
  // The Rample manual (status bar, Help menu)
  { host: "squarp.net", pathPrefix: "/rample" },
  // The MIT license (About)
  { host: "opensource.org", pathPrefix: "/licenses" },
];

/**
 * Decide whether the main window may navigate to `targetUrl`.
 *
 * Allowed:
 * - `app` target: a URL with the same scheme, host and port as `indexUrl`
 *   and exactly its path. Query strings and hash fragments are ignored, so
 *   hash-router changes and reloads still work.
 * - `dev` target: an `http:` URL whose origin equals `devServerOrigin`.
 *
 * Everything else (`file:` URLs, the app's other files, other origins,
 * `data:`, `javascript:`, `blob:`, unparseable URLs) is refused.
 */
export function isAllowedAppNavigation(
  targetUrl: string,
  target: AppNavigationTarget,
): boolean {
  const url = parseUrl(targetUrl);
  if (!url) return false;

  if (target.kind === "dev") {
    const devOrigin = parseUrl(target.devServerOrigin);
    return (
      devOrigin !== null &&
      url.protocol === "http:" &&
      devOrigin.protocol === "http:" &&
      url.origin === devOrigin.origin
    );
  }

  const index = parseUrl(target.indexUrl);
  return (
    index !== null &&
    url.protocol !== "file:" &&
    originOf(url) === originOf(index) &&
    url.username === "" &&
    url.password === "" &&
    url.pathname === index.pathname
  );
}

/** True for a link Romper may open in the user's browser (see the allowlist) */
export function isAllowedExternalUrl(targetUrl: string): boolean {
  const url = parseUrl(targetUrl);
  if (
    !url ||
    url.protocol !== "https:" ||
    url.port !== "" ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return false;
  }
  return EXTERNAL_LINK_ALLOWLIST.some(
    ({ host, pathPrefix }) =>
      url.hostname === host &&
      (url.pathname === pathPrefix ||
        url.pathname.startsWith(`${pathPrefix}/`)),
  );
}

/**
 * The one definition of development mode: an unpackaged build started with
 * `NODE_ENV=development`. An installed (packaged) build is never in
 * development mode, whatever the environment says, so it can't be pointed at
 * a dev server by a stray `NODE_ENV` or `VITE_DEV_SERVER_PORT`.
 */
export function isDevelopmentMode(
  isPackaged: boolean,
  nodeEnv: string | undefined,
): boolean {
  return !isPackaged && nodeEnv === "development";
}

/**
 * Pick the page the app loads and trusts. Only an unpackaged development run
 * uses the Vite dev server (and only then is `vitePort` read); every other
 * run loads its own page, `indexUrl`, from the app's scheme.
 */
export function resolveAppTarget(options: {
  indexUrl: string;
  isPackaged: boolean;
  nodeEnv: string | undefined;
  vitePort: string | undefined;
}): AppNavigationTarget {
  if (isDevelopmentMode(options.isPackaged, options.nodeEnv)) {
    return {
      devServerOrigin: `http://localhost:${options.vitePort || "5173"}`,
      kind: "dev",
    };
  }
  return { indexUrl: options.indexUrl, kind: "app" };
}

/**
 * Scheme, host and port. `URL.origin` is the opaque `"null"` for a custom
 * scheme in Node, though Chromium gives a registered standard scheme a real
 * origin, so the parts are compared instead.
 */
function originOf(url: URL): string {
  return `${url.protocol}//${url.host}`;
}

function parseUrl(value: string): null | URL {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

import { net, protocol } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * The scheme the built renderer is served from (GHSA-378q-8jmr-34x8).
 *
 * A page loaded from `file://` can read any local file the user can: with
 * `fetch`, XHR, images, iframes, workers and `import()`. The renderer is
 * untrusted, so it is served from `app://romper/` instead, and only the
 * files in the built renderer folder are reachable there. Chromium treats
 * `app://romper` as an ordinary secure origin: the page's
 * Content-Security-Policy `'self'` means that origin, and `file:` URLs are
 * other origins it can't read. The `GrantFileProtocolExtraPrivileges` fuse
 * is off in packaged builds (forge.config.cjs), so a `file://` page, if one
 * were ever opened, would get no extra access either.
 *
 * The Vite dev server is unchanged; development never uses this scheme.
 */
export const APP_SCHEME = "app";
export const APP_HOST = "romper";
/** The page the window loads */
export const APP_INDEX_URL = `${APP_SCHEME}://${APP_HOST}/index.html`;

/**
 * Serve `app://romper/<path>` from `rootDir`, the built renderer folder.
 * Call once the app is ready, before the window loads.
 */
export function registerAppProtocol(rootDir: string): void {
  protocol.handle(APP_SCHEME, (request) => serveAppRequest(request, rootDir));
}

/**
 * Register the scheme's privileges. Must run before the app is ready, so
 * call it when the main module loads.
 *
 * - `standard`: URLs have an origin and resolve relative paths, so the
 *   page's relative `./assets/...` URLs and its module scripts work.
 * - `secure`: a secure context, like https.
 * - `supportFetchAPI`: the page can `fetch` its own files.
 */
export function registerAppSchemePrivileges(): void {
  // Electron answers each request on the scheme with Node's Request and
  // Response (undici), which Node loads the first time one is used. Load it
  // now, while the main module loads, rather than inside the first request:
  // there, on CI, it once found the global `performance` missing ("Cannot
  // read properties of undefined (reading 'markResourceTiming')") and the
  // window never loaded.
  if (typeof Response !== "function") {
    throw new TypeError("Node's fetch implementation is missing");
  }
  protocol.registerSchemesAsPrivileged([
    {
      privileges: { secure: true, standard: true, supportFetchAPI: true },
      scheme: APP_SCHEME,
    },
  ]);
}

/**
 * The file in `rootDir` that `requestUrl` names, or null when it names
 * nothing there: another host, an encoded or backslash separator, a path
 * that resolves (or links) outside `rootDir`, or anything that isn't a
 * regular file.
 */
export async function resolveAppFile(
  requestUrl: string,
  rootDir: string,
): Promise<null | string> {
  const segments = appPathSegments(requestUrl);
  if (!segments) return null;

  let root: string;
  try {
    root = await fs.realpath(rootDir);
  } catch {
    return null;
  }
  const candidate = path.resolve(root, ...segments);
  if (!isInside(root, candidate)) return null;

  try {
    // Follow links, then check again: a link can't point out of the folder
    const real = await fs.realpath(candidate);
    if (!isInside(root, real)) return null;
    const stat = await fs.stat(real);
    return stat.isFile() ? real : null;
  } catch {
    return null;
  }
}

/** Answer one request on the app scheme: the file, or 404 */
export async function serveAppRequest(
  request: Pick<Request, "method" | "url">,
  rootDir: string,
): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, { status: 405 });
  }
  const file = await resolveAppFile(request.url, rootDir);
  if (!file) return new Response(null, { status: 404 });
  return net.fetch(pathToFileURL(file).href);
}

/**
 * The decoded path segments of an `app://romper/...` URL, or null when the
 * URL isn't one or a segment could step out of the folder. Query and hash
 * are ignored.
 */
function appPathSegments(requestUrl: string): null | string[] {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (
    url.protocol !== `${APP_SCHEME}:` ||
    url.host !== APP_HOST ||
    url.username !== "" ||
    url.password !== ""
  ) {
    return null;
  }

  const segments: string[] = [];
  for (const raw of url.pathname.split("/")) {
    if (raw === "") continue;
    let segment: string;
    try {
      segment = decodeURIComponent(raw);
    } catch {
      return null;
    }
    // URL parsing already removed "." and ".." (and their %2e forms); one
    // that's left, or a separator, drive colon or NUL that was
    // percent-encoded, isn't a file name
    if (
      segment === "." ||
      segment === ".." ||
      /[/\\:\0]/.test(segment) ||
      path.isAbsolute(segment)
    ) {
      return null;
    }
    segments.push(segment);
  }
  return segments;
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

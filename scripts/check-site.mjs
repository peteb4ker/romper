// Checks the built website before it's published (.github/workflows/pages.yml):
// every link between its pages leads somewhere, images are there, and no page
// shows raw Markdown, as the FAQ once did.
//
// Usage: node scripts/check-site.mjs <built site folder>
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const BASE = "/romper/";
const ORIGIN = "https://peteb4ker.github.io";

/**
 * The problems on the site in `root`, a line each
 *
 * @param {string} root
 * @returns {string[]}
 */
export function checkSite(root) {
  const pages = new Map(
    readdirSync(root, { recursive: true })
      .map(String)
      .filter((file) => file.endsWith(".html"))
      .map((file) => [
        BASE +
          file.replaceAll(path.sep, "/").replace(/(^|\/)index\.html$/, "$1"),
        readFileSync(path.join(root, file), "utf8"),
      ]),
  );
  return [...pages].flatMap(([url, html]) => [
    ...checkLinks(root, pages, url, html),
    ...checkMarkdown(url, html),
  ]);
}

/**
 * @param {string} root
 * @param {Map<string, string>} pages
 * @param {string} url
 * @param {string} html
 */
function checkLinks(root, pages, url, html) {
  const links = [...html.matchAll(/\s(?:href|src|srcset)="([^"]*)"/g)];
  return links.flatMap(([, link]) => {
    const target = new URL(link.replaceAll("&amp;", "&"), ORIGIN + url);
    if (target.origin !== ORIGIN) return [];
    const pathname = decodeURIComponent(target.pathname);
    const page = pages.get(pathname) ?? pages.get(`${pathname}/`);
    if (page === undefined) {
      return isFile(root, pathname) ? [] : [`${url}: "${link}" isn't there`];
    }
    const id = decodeURIComponent(target.hash.slice(1));
    return !id || page.includes(`id="${id}"`)
      ? []
      : [`${url}: "${link}" has no such heading`];
  });
}

/**
 * @param {string} url
 * @param {string} html
 */
function checkMarkdown(url, html) {
  const text = html
    .replaceAll(/<(script|style|pre|code)\b[\s\S]*?<\/\1>/g, "")
    .replaceAll(/<[^>]*>/g, "");
  const raw = /^#{1,6} \S.*|\*\*\S[^*\n]*\*\*|\]\([^)\n]*\)/m.exec(text);
  return raw ? [`${url}: raw Markdown, "${raw[0].slice(0, 60)}"`] : [];
}

/**
 * @param {string} root
 * @param {string} pathname
 */
function isFile(root, pathname) {
  if (!pathname.startsWith(BASE)) return false;
  const file = path.join(root, pathname.slice(BASE.length));
  return existsSync(file) && statSync(file).isFile();
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const problems = checkSite(process.argv[2]);
  for (const problem of problems) console.error(`::error::${problem}`);
  if (problems.length > 0) process.exit(1);
  console.log("Every page renders and every link leads somewhere.");
}

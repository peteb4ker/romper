/**
 * Screenshot Capture Script for Romper Documentation
 *
 * Launches the built app on a real local store (with actual kits) and
 * captures screenshots of specified views/elements for use in the website
 * and manual.
 *
 * The app runs with its own temporary settings folder, never the installed
 * app's: the store is written into a fresh romper-settings.json there, and
 * the folder is deleted afterwards. The store comes from --store, or else
 * from the installed app's settings, which are only read.
 *
 * Usage:
 *   npm run screenshots -- [--target <name>] [--all] [--list] [--store <path>]
 *
 * Targets are defined in SCREENSHOT_TARGETS below. New targets can be added
 * by appending to that array -- each target specifies a name, the navigation
 * steps to reach the view, an optional element selector to crop to, and the
 * output path under docs/images/.
 *
 * Targets marked `store: "broken-kits"` are captured from a generated store
 * with deliberately broken kits (tests/utils/broken-kit-store.ts), not the
 * user's.
 *
 * Targets marked `store: "library-check"` are captured from a generated store
 * the background store check finds problems in (a deleted file, a dropped
 * WAV): the badge, the status bar item and the "Library check" dialog (#824).
 *
 * Targets marked `store: "moved-samples"` are captured from a generated store
 * whose kits lost samples to a reorganized folder.
 *
 * Targets marked `store: "beats"` are captured from a generated store with
 * beats in it (tests/utils/beat-store.ts).
 *
 * Targets marked `store: "showcase"` use a made-up library
 * (tests/utils/showcase-store.ts). The website's are captured in light and
 * dark at twice the size.
 *
 * Targets marked `store: "slicer"` slice a generated drum loop, or a long
 * sample on this machine given with --slicer-sample <wav>: it's copied into
 * a temporary store (tests/utils/slicer-store.ts), never committed.
 *
 * Examples:
 *   npm run screenshots -- --all          # capture everything
 *   npm run screenshots -- --target kit-browser
 *   npm run screenshots -- --target kit-editor
 *   npm run screenshots -- --list          # print available targets
 *   npm run screenshots -- --target manual-slicer --slicer-sample <wav>
 */

import type { ElectronApplication, Page } from "playwright";

import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { _electron as electron } from "playwright";
import sharp from "sharp";

import {
  BEAT_KITS,
  breakLoop,
  createBeatStore,
  removeBeatStore,
} from "../tests/utils/beat-store";
import {
  createBrokenKitStore,
  createLibraryCheckStore,
  createMovedSamplesStore,
  MISSING_FILE_KIT,
  removeBrokenKitStore,
  UNREADABLE_FILE_KIT,
} from "../tests/utils/broken-kit-store";
import {
  createShowcaseStore,
  removeShowcaseStore,
} from "../tests/utils/showcase-store";
import {
  createSlicerStore,
  removeSlicerStore,
  SLICE_ROW,
  SLICER_KIT,
} from "../tests/utils/slicer-store";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DOCS_IMAGES = path.join(ROOT, "docs", "images");

// ---------------------------------------------------------------------------
// Screenshot Target Definitions
//
// To add a new screenshot:
//   1. Add an entry to this array
//   2. Define the navigate() function to get the app into the right state
//   3. Optionally set `selector` to crop to a specific element
//   4. Set `output` to the filename under docs/images/
//
// The navigate() function receives the Playwright Page (window) object.
// The app starts on the Kit Browser view with fixtures loaded.
// ---------------------------------------------------------------------------

/** What a target's navigate() may need beyond the window */
/** The folder the "moved-samples" store's files were moved to */
const movedSamples = { folder: "" };

interface CaptureContext {
  app: ElectronApplication;
  /** A folder of its own, removed after the capture */
  scratch: string;
  store: string;
}

interface PngHeader {
  channels: number;
  height: number;
  width: number;
}

/** Drop the keyboard focus, and with it the focus ring */
async function blurAll(window: Page) {
  await window.evaluate(() => (document.activeElement as HTMLElement)?.blur());
}

/**
 * Capture the window for the website: twice the size, for sharp text, and as
 * WebP. `capture()` adds the theme to the file name.
 */
async function captureForSite(window: Page, outputPath: string) {
  // The generated store is in a temporary folder; show a plausible one
  await window.evaluate(() => {
    const walker = document.createTreeWalker(document.body, 4);
    while (walker.nextNode()) {
      const text = walker.currentNode;
      if (/romper-e2e-local/.test(text.nodeValue ?? "")) {
        text.nodeValue = "~/Music/romper";
      }
    }
  });
  const cdp = await window.context().newCDPSession(window);
  const size = { height: 800, width: 1280 };
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    ...size,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await window.waitForTimeout(700);
  const { data } = await cdp.send("Page.captureScreenshot", { format: "png" });
  mkdirSync(path.dirname(outputPath), { recursive: true });
  await sharp(Buffer.from(data, "base64"))
    .webp({ effort: 6, quality: 88 })
    .toFile(outputPath);
  await cdp.detach();
}

/** Right-click a pad and capture its options */
function captureStepOptions(pad: string) {
  return async (window: Page, outputPath: string) => {
    await window.locator(`[data-testid="${pad}"]`).click({ button: "right" });
    const options = window.locator('[data-testid="step-options"]');
    await options.waitFor({ state: "visible", timeout: 3000 });
    await window.waitForTimeout(300);
    await options.screenshot({ path: outputPath });
  };
}

/**
 * Capture a kit editor notice and the top of the voice panels below it,
 * where the affected slot's label shows.
 */
async function clipFromNotice(
  window: Page,
  testId: string,
  outputPath: string,
) {
  const notice = await window
    .locator(`[data-testid="${testId}"]`)
    .boundingBox();
  const row = await window
    .locator('[data-testid="voice-panels-row"]')
    .boundingBox();
  if (!notice || !row) throw new Error(`${testId} not visible`);
  const top = Math.max(0, notice.y - 8);
  await window.screenshot({
    clip: { height: row.y + 86 - top, width: 1280, x: 0, y: top },
    path: outputPath,
  });
}

/**
 * Decode an 8-bit, non-interlaced grey/RGB/RGBA PNG to RGBA pixels,
 * ignoring colour-profile chunks. Returns null for other formats.
 */
function decodePng(
  png: Buffer,
): { height: number; pixels: Uint8Array; width: number } | null {
  const chunks = readPngChunks(png);
  if (!chunks) return null;
  const { header } = chunks;
  const samples = unfilter(inflateSync(chunks.data), header);
  const { channels, height, width } = header;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const src = samples.subarray(i * channels, (i + 1) * channels);
    const colour = channels >= 3;
    const hasAlpha = channels === 2 || channels === 4;
    pixels.set(
      [
        src[0],
        colour ? src[1] : src[0],
        colour ? src[2] : src[0],
        hasAlpha ? src[channels - 1] : 255,
      ],
      i * 4,
    );
  }
  return { height, pixels, width };
}

/** Dismiss the toast stack, so it isn't in the shot */
async function dismissMessages(window: Page) {
  const dismiss = window.getByRole("button", { name: "Dismiss message" });
  while (
    await dismiss
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    await dismiss.first().click();
  }
}

/** Open the beat store's first kit with its sequencer showing. */
async function openBeatKit(window: Page) {
  await window.locator(`[data-testid="kit-item-${BEAT_KITS[0]}"]`).click();
  await window.waitForSelector('[data-testid="kit-editor"]', {
    timeout: 10000,
  });
  await showSequencer(window);
  // Let the rows' waveforms decode and draw
  await window.waitForTimeout(1500);
}

/** Open a kit in the broken-kit store and wait for its file check. */
async function openBrokenKit(window: Page, kit: string) {
  await window.waitForSelector('[data-testid="kit-grid"]', { timeout: 10000 });
  await window.locator(`[data-testid="kit-item-${kit}"]`).click();
  await window.waitForSelector('[data-testid="kit-editor"]', {
    timeout: 10000,
  });
  await window.locator('[data-testid^="sample-file-label-"]').first().waitFor();
  await window.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await window.waitForTimeout(300);
}

/** Open the store's first kit, and let its waveforms decode and draw. */
async function openFirstKit(window: Page) {
  await window.waitForSelector('[data-testid="kit-grid"]', { timeout: 10000 });
  const firstKit = window.locator('[data-testid^="kit-item-"]').first();
  await firstKit.waitFor({ state: "visible", timeout: 5000 });
  await firstKit.click();
  await window.waitForSelector('[data-testid="kit-editor"]', {
    timeout: 10000,
  });
  await window.waitForTimeout(2000);
}

/**
 * Open the slicer kit with its sequencer and slice strip showing, and wait
 * for the strip's waveform to draw.
 */
async function openSlicerKit(window: Page) {
  await window.waitForSelector('[data-testid="kit-grid"]', { timeout: 10000 });
  await window.locator(`[data-testid="kit-item-${SLICER_KIT}"]`).click();
  await window.waitForSelector('[data-testid="kit-editor"]', {
    timeout: 10000,
  });
  await showSequencer(window);
  await window.locator(`[data-testid="slice-toggle-${SLICE_ROW}"]`).click();
  await window.locator('[data-testid="slice-strip"]').waitFor();
  await window.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  // Let the long sample decode and draw
  await window.waitForTimeout(2000);
}

/** Open the showcase kit whose voice 4 is a set of samples with clear notes. */
async function openTunableKit(window: Page) {
  await window.waitForSelector('[data-testid="kit-grid"]', { timeout: 10000 });
  await window.keyboard.press("b");
  await window.locator('[data-testid="kit-item-B3"]').click();
  await window.locator('[data-testid="trim-and-tune-4-0"]').waitFor();
  await window.waitForTimeout(1500);
}

function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  if (pa <= pb && pa <= pc) return left;
  return pb <= pc ? up : upLeft;
}

/** Header and image data of an 8-bit, non-interlaced grey/RGB/RGBA PNG. */
function readPngChunks(
  png: Buffer,
): { data: Buffer; header: PngHeader } | null {
  const channelsByType: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 };
  let header: null | PngHeader = null;
  const idat: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const type = png.toString("ascii", at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") {
      const channels = channelsByType[data[9]] ?? 0;
      if (data[8] !== 8 || !channels || data[12] !== 0) return null;
      header = {
        channels,
        height: data.readUInt32BE(4),
        width: data.readUInt32BE(0),
      };
    } else if (type === "IDAT") {
      idat.push(data);
    }
    at += 12 + length;
  }
  return header ? { data: Buffer.concat(idat), header } : null;
}

/**
 * If a freshly captured image has the same pixels as the committed one,
 * put the committed bytes back: encoders and colour-profile chunks differ,
 * so equal pixels can still show up as a modified file. Returns true when
 * the image is unchanged.
 */
function restoreIfUnchanged(output: string): boolean {
  const file = path.join(DOCS_IMAGES, output);
  let committed: Buffer;
  try {
    committed = execFileSync("git", ["show", `HEAD:docs/images/${output}`], {
      cwd: ROOT,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return false; // a new image
  }
  const before = decodePng(committed);
  const after = decodePng(readFileSync(file));
  const same =
    !!before &&
    !!after &&
    before.width === after.width &&
    before.height === after.height &&
    before.pixels.every((v, i) => v === after.pixels[i]);
  if (same) writeFileSync(file, committed);
  return same;
}

/** Select a step on the sliced row, without a focus ring. */
async function selectSliceStep(window: Page, step: number) {
  await window.locator(`[data-testid="seq-step-${SLICE_ROW}-${step}"]`).click();
  await window.evaluate(() => (document.activeElement as HTMLElement)?.blur());
}

/** Open the sequencer drawer and drop the grid's keyboard focus ring. */
async function showSequencer(window: Page) {
  const showBtn = window.locator('[data-testid="kit-step-sequencer-handle"]');
  if (await showBtn.isVisible()) {
    await showBtn.click();
    await window.waitForTimeout(500);
  }
  await window.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  // Keep the mouse off the pads, or one looks hovered
  await window.mouse.move(640, 2);
}

/** Undo PNG row filters, giving the raw samples row by row. */
function unfilter(raw: Buffer, header: PngHeader): Uint8Array {
  const { channels, height, width } = header;
  const stride = width * channels;
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1);
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? rows[y * stride + x - channels] : 0;
      const up = y > 0 ? rows[(y - 1) * stride + x] : 0;
      const upLeft =
        y > 0 && x >= channels ? rows[(y - 1) * stride + x - channels] : 0;
      const predictors = [
        0,
        left,
        up,
        (left + up) >> 1,
        paeth(left, up, upLeft),
      ];
      rows[y * stride + x] = (line[x] + (predictors[filter] ?? 0)) & 0xff;
    }
  }
  return rows;
}

/**
 * Wait for the background store check to badge a kit, which it does a few
 * seconds after the grid loads (#824)
 */
async function waitForStoreCheck(window: Page, kit: string) {
  await window
    .locator(
      `[data-testid="kit-item-${kit}"] [data-testid="store-check-badge"]`,
    )
    .waitFor({ timeout: 40000 });
  await window.locator('[data-testid="store-check-status"]').waitFor();
  await window.evaluate(() => (document.activeElement as HTMLElement)?.blur());
  await window.waitForTimeout(300);
}

const SCREENSHOT_TARGETS = [
  // -- Website front page screenshots, each in light and dark --
  {
    captureOverride: captureForSite,
    description: "Kit Editor with the sequencer open (website hero)",
    name: "site-kit-editor",
    navigate: async (window) => {
      await window.locator('[data-testid="kit-item-A0"]').click();
      await window.waitForSelector('[data-testid="kit-editor"]', {
        timeout: 10000,
      });
      await showSequencer(window);
      // The waveforms draw as their files are read
      await window.waitForTimeout(1500);
    },
    output: "site/kit-editor.webp",
    store: "showcase",
  },
  {
    captureOverride: captureForSite,
    description: "Kit Browser (website)",
    name: "site-kit-browser",
    navigate: async (window) => {
      await window.waitForSelector('[data-testid="kit-grid"]', {
        timeout: 10000,
      });
      await blurAll(window);
      await window.waitForTimeout(500);
    },
    output: "site/kit-browser.webp",
    store: "showcase",
  },

  // -- Manual inline screenshots --
  {
    description: "Kit Browser header bar with search, filters, and actions",
    name: "manual-kit-browser-header",
    navigate: async (window) => {
      await window.waitForSelector('[data-testid="kit-grid"]', {
        timeout: 10000,
      });
      await window.waitForTimeout(300);
    },
    output: "manual/kit-browser-header.png",
    selector: '[data-testid="kit-browser-header"]',
  },
  {
    description: "Single kit card showing voice counts, name, and status",
    name: "manual-kit-card",
    navigate: async (window) => {
      await window.waitForSelector('[data-testid="kit-grid"]', {
        timeout: 10000,
      });
      await window.waitForTimeout(300);
    },
    output: "manual/kit-card.png",
    selector: '[data-testid^="kit-item-"]:first-of-type',
  },
  {
    // The header's matrix, and the top left of the grid with the kit playing
    captureOverride: async (window, outputPath) => {
      const card = await window
        .locator(`[data-testid="kit-item-${BEAT_KITS[0]}"]`)
        .boundingBox();
      if (!card) throw new Error("The playing kit's card isn't visible");
      await window.screenshot({
        clip: {
          height: card.y + card.height + 12,
          width: card.x + card.width + 12,
          x: 0,
          y: 0,
        },
        path: outputPath,
      });
    },
    description: "A kit's beat playing from its card, and on the LED matrix",
    name: "manual-kit-preview",
    navigate: async (window) => {
      await window
        .locator(
          `[data-testid="kit-item-${BEAT_KITS[0]}"] [data-testid="preview-kit-button"]`,
        )
        .click({ timeout: 10000 });
      await window.waitForTimeout(1000);
      await blurAll(window);
    },
    output: "manual/kit-preview.png",
    store: "beats",
  },
  {
    captureOverride: async (window, outputPath) => {
      const nav = window.locator('[data-testid="bank-nav"]');
      const navBox = await nav.boundingBox();
      if (!navBox) throw new Error("bank-nav not visible");
      // Trigger fisheye by dispatching a mousemove event on the nav element
      // positioned at the D button (index 3). Playwright mouse events don't
      // always trigger React synthetic events in Electron, so we dispatch directly.
      await window.evaluate(() => {
        const nav = document.querySelector('[data-testid="bank-nav"]');
        if (!nav) return;
        const rect = nav.getBoundingClientRect();
        const d = nav.querySelectorAll("button")[3].getBoundingClientRect();
        const targetY = d.top + d.height / 2;
        const targetX = rect.left + rect.width / 2;
        nav.dispatchEvent(
          new MouseEvent("mousemove", {
            bubbles: true,
            clientX: targetX,
            clientY: targetY,
          }),
        );
      });
      await window.waitForTimeout(300);
      // Get G button position (may have shifted due to fisheye)
      const bankG = window.locator(
        '[data-testid="bank-nav"] button:nth-child(7)',
      );
      const gBox = await bankG.boundingBox();
      if (!gBox) throw new Error("bank G button not visible");
      // Clip from top of nav to bottom of G button, 20% wider to show fisheye
      const clipWidth = navBox.width * 1.2 + 8;
      await window.screenshot({
        clip: {
          height: gBox.y + gBox.height - navBox.y + 4,
          width: clipWidth,
          x: navBox.x,
          y: navBox.y,
        },
        path: outputPath,
      });
    },
    description: "Bank navigation bar (A-G) with fisheye hover on D",
    name: "manual-bank-nav",
    // Custom capture: hover D to trigger fisheye, then clip to A-G only
    navigate: async (window) => {
      await window.waitForSelector('[data-testid="kit-grid"]', {
        timeout: 10000,
      });
      await window.waitForTimeout(300);
    },
    output: "manual/bank-nav.png",
  },
  {
    description: "Kit Editor header with navigation, name, lock, favorite",
    name: "manual-kit-editor-header",
    navigate: async (window) => {
      await window.waitForSelector('[data-testid="kit-grid"]', {
        timeout: 10000,
      });
      const firstKit = window.locator('[data-testid^="kit-item-"]').first();
      await firstKit.waitFor({ state: "visible", timeout: 5000 });
      await firstKit.click();
      await window.waitForSelector('[data-testid="kit-editor"]', {
        timeout: 10000,
      });
      await window.waitForTimeout(300);
    },
    output: "manual/kit-editor-header.png",
    selector: '[data-testid="kit-header"]',
  },
  {
    description: "Single voice panel showing sample slots and waveforms",
    name: "manual-voice-panel",
    navigate: async (window) => {
      await openFirstKit(window);
    },
    output: "manual/voice-panel.png",
    selector: '[data-testid="voice-panel-1"]',
    store: "showcase",
  },
  {
    captureOverride: async (window, outputPath) => {
      const row = await window
        .locator('[data-testid="voice-panels-row"]')
        .boundingBox();
      const panel = await window
        .locator('[data-testid="sample-panel"]')
        .boundingBox();
      if (!row || !panel) throw new Error("The sample panel isn't open");
      await window.screenshot({
        clip: {
          height: panel.y + panel.height + 24 - row.y,
          width: 640,
          x: 640,
          y: row.y,
        },
        path: outputPath,
      });
    },
    description: "A sample's trim and tune panel, tuned to C and trimmed",
    name: "manual-trim-and-tune",
    navigate: async (window) => {
      await openTunableKit(window);
      await window.locator('[data-testid="trim-and-tune-4-1"]').click();
      await window.locator('[data-testid="tune-sample"]').click();
      const end = window.locator('[data-testid="trim-end"]');
      await end.focus();
      for (let i = 0; i < 25; i++) await end.press("ArrowLeft");
      // The samples play as they change: wait for the last to end
      await window.waitForTimeout(1500);
      await blurAll(window);
    },
    output: "manual/trim-and-tune.png",
    store: "showcase",
  },
  {
    captureOverride: async (window, outputPath) => {
      const voice = await window
        .locator('[data-testid="voice-panel-4"]')
        .boundingBox();
      if (!voice) throw new Error("Voice 4 not visible");
      await window.screenshot({
        clip: { ...voice, height: Math.min(voice.height, 300) },
        path: outputPath,
      });
    },
    description: "A voice tuned to C from its header",
    name: "manual-tune-voice",
    navigate: async (window) => {
      await openTunableKit(window);
      await window.locator('[data-testid="trim-and-tune-4-0"]').hover();
      await window.locator('[data-testid="tune-voice-4"]').click();
      await window
        .locator('[data-testid="tune-voice-4"][aria-pressed="true"]')
        .waitFor();
      await dismissMessages(window);
      await window.locator('[data-testid="voice-name-4"]').hover();
      await window.waitForTimeout(500);
    },
    output: "manual/tune-voice.png",
    store: "showcase",
  },
  {
    description: "Step sequencer: sequences, transport and the grid",
    name: "manual-step-sequencer",
    navigate: openBeatKit,
    output: "manual/step-sequencer.png",
    selector: '[data-testid="kit-step-sequencer"]',
    store: "beats",
  },
  {
    description: "Step sequencer example: sequence B of the walkthrough's beat",
    name: "manual-step-sequencer-example",
    navigate: async (window) => {
      await openBeatKit(window);
      await window.locator('[data-testid="show-sequence-B"]').click();
      // Let the pads finish fading from A's steps to B's
      await window.waitForTimeout(500);
      await blurAll(window);
    },
    output: "manual/step-sequencer-example.png",
    selector: '[data-testid="kit-step-sequencer"]',
    store: "beats",
  },
  {
    description: "Sequences A and B, the play order and Follow",
    name: "manual-sequences",
    navigate: openBeatKit,
    output: "manual/sequences.png",
    selector: '[data-testid="sequence-bar"]',
    store: "beats",
  },
  {
    captureOverride: async (window, outputPath) => {
      // The names, sounds and buttons to the left of the pads, while the
      // first voice tries another sample
      await window.locator('[data-testid="try-next-0"]').click();
      await window.waitForTimeout(600);
      await blurAll(window);
      const first = await window
        .locator('[data-testid="seq-voice-label-0"]')
        .boundingBox();
      const solo = await window
        .locator('[data-testid="voice-solo-3"]')
        .boundingBox();
      if (!first || !solo) throw new Error("Rows not visible");
      const pad = 6;
      await window.screenshot({
        clip: {
          height: solo.y + solo.height - first.y + pad * 2,
          width: solo.x + solo.width - first.x + pad * 2,
          x: first.x - pad,
          y: first.y - pad,
        },
        path: outputPath,
      });
    },
    description: "Row names, waveforms, next sample, mute and solo",
    name: "manual-sequencer-rows",
    navigate: openBeatKit,
    output: "manual/sequencer-rows.png",
    store: "beats",
  },
  {
    captureOverride: captureStepOptions("seq-step-0-6"),
    description: "Right-click menu of a step: its strength",
    name: "manual-step-options",
    navigate: openBeatKit,
    output: "manual/step-options.png",
    store: "beats",
  },
  {
    captureOverride: async (window, outputPath) => {
      // Capture voice row 0's settings (Slice, Sample, Level with its value)
      // with their column titles above
      const slice = window.locator('[data-testid="slice-toggle-0"]');
      const level = window.locator('[data-testid="voice-volume-0"]');
      const ruler = window.locator('[data-testid="seq-step-ruler"]');
      await slice.waitFor({ state: "visible", timeout: 3000 });
      await level.waitFor({ state: "visible", timeout: 3000 });

      const sliceBox = await slice.boundingBox();
      // The level's label holds the slider and its value
      const levelBox = await level.locator("xpath=..").boundingBox();
      const rulerBox = await ruler.boundingBox();
      if (!sliceBox || !levelBox || !rulerBox) {
        throw new Error("Controls not visible");
      }

      const pad = 6;
      const x = sliceBox.x - pad;
      const y = rulerBox.y - pad;
      const width = levelBox.x + levelBox.width - sliceBox.x + pad * 2;
      const height = sliceBox.y + sliceBox.height - rulerBox.y + pad * 2;

      await window.screenshot({
        clip: { height, width, x, y },
        path: outputPath,
      });
    },
    description: "Voice settings: slicer, sample mode, level",
    name: "manual-voice-controls",
    navigate: openBeatKit,
    output: "manual/voice-controls.png",
    store: "beats",
  },
  {
    captureOverride: async (window, outputPath) => {
      // Capture the transport line (play, BPM, swing, Beat, shortcuts)
      const controls = window.locator(
        '[data-testid="kit-step-sequencer-controls"]',
      );
      await controls.waitFor({ state: "visible", timeout: 3000 });
      await controls.screenshot({ path: outputPath });
    },
    description:
      "Sequencer transport controls: play/stop, BPM, swing, Beat, shortcuts",
    name: "manual-transport-controls",
    navigate: openBeatKit,
    output: "manual/transport-controls.png",
    store: "beats",
  },
  {
    captureOverride: async (window, outputPath) => {
      await window.locator('[data-testid="beat-menu-button"]').click();
      const menu = window.locator('[data-testid="beat-menu"]');
      await menu.waitFor({ state: "visible", timeout: 3000 });
      await window.waitForTimeout(300);
      await menu.screenshot({ path: outputPath });
    },
    description: "The Beat menu: starter beats, clear, and Keep this beat",
    name: "manual-beat-menu",
    navigate: openBeatKit,
    output: "manual/beat-menu.png",
    store: "beats",
  },
  {
    description: "Status bar at bottom of window",
    name: "manual-status-bar",
    navigate: async (window) => {
      await window.waitForSelector('[data-testid="kit-grid"]', {
        timeout: 10000,
      });
      await window.waitForTimeout(300);
    },
    output: "manual/status-bar.png",
    selector: '[data-testid="status-bar"]',
  },

  // -- Broken kits (#537), from a generated store (tests/utils/broken-kit-store.ts) --
  {
    description: "Kit card of a quarantined kit, with the quarantine icon",
    name: "manual-kit-card-quarantined",
    navigate: async (window) => {
      // The kit's files are checked when it opens
      await openBrokenKit(window, UNREADABLE_FILE_KIT);
      await window
        .locator('[data-testid="kit-header"]')
        .getByTitle("Back")
        .click();
      await window
        .locator(
          `[data-testid="kit-item-${UNREADABLE_FILE_KIT}"] [data-testid="quarantine-indicator"]`,
        )
        .waitFor();
      await window.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await window.waitForTimeout(300);
    },
    output: "manual/kit-card-quarantined.png",
    selector: `[data-testid="kit-item-${UNREADABLE_FILE_KIT}"]`,
    store: "broken-kits",
  },
  {
    description: "Kit Editor header of a quarantined kit",
    name: "manual-kit-editor-header-quarantined",
    navigate: async (window) => {
      await openBrokenKit(window, UNREADABLE_FILE_KIT);
    },
    output: "manual/kit-editor-header-quarantined.png",
    selector: '[data-testid="kit-header"]',
    store: "broken-kits",
  },
  {
    captureOverride: async (window, outputPath) => {
      await clipFromNotice(window, "kit-quarantine-notice", outputPath);
    },
    description:
      "Kit Editor: a file Romper can't read, its label and the quarantine notice",
    name: "manual-unreadable-file",
    navigate: async (window) => {
      await openBrokenKit(window, UNREADABLE_FILE_KIT);
    },
    output: "manual/unreadable-file.png",
    store: "broken-kits",
  },
  {
    captureOverride: async (window, outputPath) => {
      await clipFromNotice(window, "kit-missing-files-notice", outputPath);
    },
    description:
      "Kit Editor: a missing file, its label and the missing-files notice",
    name: "manual-missing-file",
    navigate: async (window) => {
      await openBrokenKit(window, MISSING_FILE_KIT);
      await window.locator('[data-testid="sample-file-label-2-0"]').waitFor();
    },
    output: "manual/missing-file.png",
    store: "broken-kits",
  },
  {
    description:
      "Kit Editor: the On the Rample section, open, with a kit's saved settings (#800)",
    name: "manual-kit-rample-save",
    navigate: async (window) => {
      await openBrokenKit(window, MISSING_FILE_KIT);
      await window.locator('[data-testid="rample-save-toggle"]').click();
      await window.locator('[data-testid="rample-save-found"]').waitFor();
      await window
        .locator('[data-testid="rample-save-panel"]')
        .scrollIntoViewIfNeeded();
      await window.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await window.waitForTimeout(300);
    },
    output: "manual/kit-rample-save.png",
    selector: '[data-testid="rample-save-panel"]',
    store: "broken-kits",
  },

  // -- Store check (#824), from a generated store (createLibraryCheckStore) --
  {
    description:
      "Kit card of a kit the store check found a sample file missing from, with its badge",
    name: "manual-kit-card-store-check",
    navigate: async (window) => {
      await waitForStoreCheck(window, MISSING_FILE_KIT);
    },
    output: "manual/kit-card-store-check.png",
    selector: `[data-testid="kit-item-${MISSING_FILE_KIT}"]`,
    store: "library-check",
  },
  {
    description:
      "Kit card of a read-only kit with a file in its folder that the kit doesn't hold, with its badge",
    name: "manual-kit-card-store-check-folder",
    navigate: async (window) => {
      await waitForStoreCheck(window, UNREADABLE_FILE_KIT);
    },
    output: "manual/kit-card-store-check-folder.png",
    selector: `[data-testid="kit-item-${UNREADABLE_FILE_KIT}"]`,
    store: "library-check",
  },
  {
    // Just the item: the rest of the bar shows the generated store's
    // temporary folder
    captureOverride: async (window, outputPath) => {
      const box = await window
        .locator('[data-testid="store-check-status"]')
        .boundingBox();
      if (!box) throw new Error("The store check item isn't visible");
      const pad = 12;
      await window.screenshot({
        clip: {
          height: box.height + pad * 2,
          width: box.width + pad * 2,
          x: box.x - pad,
          y: box.y - pad,
        },
        path: outputPath,
      });
    },
    description: "The store check's status bar item: kits need attention",
    name: "manual-status-bar-store-check",
    navigate: async (window) => {
      await waitForStoreCheck(window, MISSING_FILE_KIT);
      await dismissMessages(window);
    },
    output: "manual/status-bar-store-check.png",
    store: "library-check",
  },
  {
    description: "The Library check dialog, listing the kits to look at",
    name: "manual-library-check-dialog",
    navigate: async (window) => {
      await waitForStoreCheck(window, MISSING_FILE_KIT);
      await dismissMessages(window);
      await window.locator('[data-testid="store-check-status"]').click();
      await window.locator('[data-testid="library-check-dialog"]').waitFor();
      await window.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await window.waitForTimeout(300);
    },
    output: "manual/library-check-dialog.png",
    selector: '[data-testid="library-check-dialog"]',
    store: "library-check",
  },
  {
    description:
      "The Library check asking before it removes a kit's missing samples (#822)",
    name: "manual-library-check-remove",
    navigate: async (window) => {
      await waitForStoreCheck(window, MISSING_FILE_KIT);
      await dismissMessages(window);
      // The dialog's own target may have left it open
      const dialog = window.locator('[data-testid="library-check-dialog"]');
      if (!(await dialog.isVisible())) {
        await window.locator('[data-testid="store-check-status"]').click();
        await dialog.waitFor();
      }
      await window
        .locator(`[data-testid="library-check-remove-${MISSING_FILE_KIT}"]`)
        .click();
      await window
        .locator(
          `[data-testid="library-check-remove-${MISSING_FILE_KIT}-confirm"]`,
        )
        .waitFor();
      await window.waitForTimeout(300);
    },
    output: "manual/library-check-remove.png",
    selector: '[data-testid="library-check-dialog"]',
    store: "library-check",
  },

  {
    description:
      "The Library check listing the files Find missing files found for a kit (#823)",
    name: "manual-library-check-find",
    navigate: async (window: Page, context?: CaptureContext) => {
      if (!context) throw new Error("This target needs the app and the store");
      await waitForStoreCheck(window, MISSING_FILE_KIT);
      await dismissMessages(window);
      // A copy of the missing snare in a folder outside the store, and the
      // folder dialog (which Playwright can't click) answering with it
      const samples = path.join(context.scratch, "Samples");
      mkdirSync(path.join(samples, "Drums"), { recursive: true });
      copyFileSync(
        path.join(context.store, UNREADABLE_FILE_KIT, "2_snare.wav"),
        path.join(samples, "Drums", "2_snare.wav"),
      );
      await context.app.evaluate(({ dialog }, chosen) => {
        dialog.showOpenDialog = (async () => ({
          canceled: false,
          filePaths: [chosen],
        })) as unknown as typeof dialog.showOpenDialog;
      }, samples);
      const dialog = window.locator('[data-testid="library-check-dialog"]');
      if (!(await dialog.isVisible())) {
        await window.locator('[data-testid="store-check-status"]').click();
        await dialog.waitFor();
      }
      await window
        .locator(`[data-testid="library-check-find-${MISSING_FILE_KIT}"]`)
        .click();
      await window
        .locator(
          `[data-testid="library-check-find-${MISSING_FILE_KIT}-results"] li`,
        )
        .first()
        .waitFor();
      await window.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await window.waitForTimeout(300);
    },
    output: "manual/library-check-find.png",
    selector: '[data-testid="library-check-dialog"]',
    store: "library-check",
  },

  // -- Find all missing files, from a generated store (createMovedSamplesStore) --
  {
    description:
      "The Library check after Find all missing files: what it fixed, and what is left to choose",
    name: "manual-library-check-find-all",
    navigate: async (window: Page, context?: CaptureContext) => {
      if (!context) throw new Error("This target needs the app and the store");
      await waitForStoreCheck(window, UNREADABLE_FILE_KIT);
      await dismissMessages(window);
      await context.app.evaluate(({ dialog }, chosen) => {
        dialog.showOpenDialog = (async () => ({
          canceled: false,
          filePaths: [chosen],
        })) as unknown as typeof dialog.showOpenDialog;
      }, movedSamples.folder);
      await window.locator('[data-testid="store-check-status"]').click();
      await window.locator('[data-testid="library-check-find-all"]').click();
      await window
        .locator('[data-testid="library-check-find-all-status"]', {
          hasText: "Fixed",
        })
        .waitFor();
      // Off the button that moved under it
      await window.mouse.move(0, 0);
      await window.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await window.waitForTimeout(300);
    },
    output: "manual/library-check-find-all.png",
    selector: '[data-testid="library-check-dialog"]',
    store: "moved-samples",
  },

  // -- Slicer (#723), from a generated drum loop or --slicer-sample (tests/utils/slicer-store.ts) --
  {
    description:
      "Sequencer with a sliced voice: the slice strip above the grid",
    name: "manual-slicer",
    navigate: openSlicerKit,
    output: "manual/slicer.png",
    selector: '[data-testid="kit-step-sequencer"]',
    store: "slicer",
  },
  {
    captureOverride: async (window, outputPath) => {
      // Hover another step: its slice shows dashed beside the selection.
      // React's onMouseEnter listens for mouseover.
      await window.evaluate((testId) => {
        document
          .querySelector(`[data-testid="${testId}"]`)
          ?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
      }, `seq-step-${SLICE_ROW}-14`);
      await window.waitForTimeout(300);
      await window
        .locator('[data-testid="slice-strip"]')
        .screenshot({ path: outputPath });
    },
    description:
      "Slice strip: waveform, slices, division, a selected step's slices and a hovered step's",
    name: "manual-slice-strip",
    navigate: async (window) => {
      await openSlicerKit(window);
      await selectSliceStep(window, 6);
    },
    output: "manual/slice-strip.png",
    store: "slicer",
  },
  {
    captureOverride: captureStepOptions(`seq-step-${SLICE_ROW}-6`),
    description: "Right-click menu of a slice step: slice and strength",
    name: "manual-slice-step-options",
    navigate: openSlicerKit,
    output: "manual/slice-step-options.png",
    store: "slicer",
  },
  {
    captureOverride: async (window, outputPath) => {
      await window.locator('[data-testid="slice-roll-options"]').click();
      const menu = window.locator('[data-testid="slice-roll-options-menu"]');
      await menu.waitFor({ state: "visible", timeout: 3000 });
      await window.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await window.waitForTimeout(300);
      // From the division menu to the close button, down to the menu's foot
      const division = await window
        .locator('[data-testid="slice-division"]')
        .boundingBox();
      const close = await window
        .locator('[data-testid="slice-close"]')
        .boundingBox();
      const menuBox = await menu.boundingBox();
      if (!division || !close || !menuBox) {
        throw new Error("Slicer controls not visible");
      }
      const pad = 8;
      // The "Slices" label sits left of the menu
      const x = division.x - 48 - pad;
      const y = division.y - pad;
      await window.screenshot({
        clip: {
          height: menuBox.y + menuBox.height - y + pad,
          width: close.x + close.width + pad - x,
          x,
          y,
        },
        path: outputPath,
      });
    },
    description: "Slice strip controls: division, Roll and its options menu",
    name: "manual-slice-roll-options",
    navigate: openSlicerKit,
    output: "manual/slice-roll-options.png",
    store: "slicer",
  },
];

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);

if (args.includes("--list")) {
  console.log("\nAvailable screenshot targets:\n");
  for (const t of SCREENSHOT_TARGETS) {
    console.log(`  ${t.name.padEnd(30)} ${t.description}`);
    console.log(`  ${"".padEnd(30)} -> docs/images/${t.output}`);
  }
  console.log(`\n  Total: ${SCREENSHOT_TARGETS.length} targets\n`);
  process.exit(0);
}

// --target takes one name or a comma-separated list (one build for all)
const targetArg = args.includes("--target")
  ? args[args.indexOf("--target") + 1]
  : null;
const targetNames = targetArg ? targetArg.split(",").map((n) => n.trim()) : [];
const captureAll = args.includes("--all") || targetNames.length === 0;

const targets = captureAll
  ? SCREENSHOT_TARGETS
  : SCREENSHOT_TARGETS.filter((t) => targetNames.includes(t.name));
const unknown = targetNames.filter(
  (n) => !SCREENSHOT_TARGETS.some((t) => t.name === n),
);

if (targets.length === 0 || unknown.length > 0) {
  console.error(`Unknown target: ${unknown.join(", ") || targetArg}`);
  console.error(`Run with --list to see available targets.`);
  process.exit(1);
}

const storeArg = args.includes("--store")
  ? args[args.indexOf("--store") + 1]
  : null;

/** The installed app's settings file, which this script only reads */
function installedSettingsFile(): string {
  const appData =
    process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Application Support")
      : process.platform === "win32"
        ? (process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"))
        : (process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"));
  return path.join(appData, "Romper", "romper-settings.json");
}

/** The local store to capture: --store, else the installed app's */
function resolveStore(): string {
  if (storeArg) return path.resolve(storeArg);
  const file = installedSettingsFile();
  let store: unknown;
  try {
    store = JSON.parse(readFileSync(file, "utf8")).localStorePath;
  } catch {
    store = undefined;
  }
  if (typeof store !== "string" || !store) {
    console.error(`No local store in ${file}. Pass one with --store <path>.`);
    process.exit(1);
  }
  return store;
}

// Targets marked `store: "broken-kits"` use a generated store with broken
// kits (#537), `store: "library-check"` one the store check finds problems
// in (#824), `store: "beats"` one with beats, `store: "showcase"` a made-up
// library for the website, and `store: "slicer"` one built around a drum loop
// or --slicer-sample (#723);
// the rest use --store or the installed app's
const storeOf = (t: (typeof SCREENSHOT_TARGETS)[number]) =>
  "store" in t ? t.store : null;
const userTargets = targets.filter((t) => storeOf(t) === null);
const brokenKitTargets = targets.filter((t) => storeOf(t) === "broken-kits");
const libraryCheckTargets = targets.filter(
  (t) => storeOf(t) === "library-check",
);
const movedSamplesTargets = targets.filter(
  (t) => storeOf(t) === "moved-samples",
);
const beatTargets = targets.filter((t) => storeOf(t) === "beats");
const showcaseTargets = targets.filter((t) => storeOf(t) === "showcase");
const slicerTargets = targets.filter((t) => storeOf(t) === "slicer");

const slicerSampleArg = args.includes("--slicer-sample")
  ? args[args.indexOf("--slicer-sample") + 1]
  : null;
const store = userTargets.length > 0 ? resolveStore() : null;
if (store && !existsSync(path.join(store, ".romperdb"))) {
  console.error(`Not a Romper local store (no .romperdb): ${store}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/** Launch the app on one store and capture its targets */
async function capture(
  store: string,
  targets: (typeof SCREENSHOT_TARGETS)[number][],
  theme?: "dark" | "light",
) {
  // Settings of its own, so the installed app's are never read or written
  // by the app. Saved settings rather than ROMPER_LOCAL_PATH, so there's no
  // Test Mode banner in the screenshots.
  const userData = mkdtempSync(path.join(os.tmpdir(), "romper-screenshots-"));
  writeFileSync(
    path.join(userData, "romper-settings.json"),
    JSON.stringify({ localStorePath: store, themeMode: theme }, null, 2),
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ROMPER_USER_DATA_DIR: userData,
  };
  delete env.ROMPER_LOCAL_PATH;

  let electronApp;
  try {
    console.log(`Launching Electron with local store ${store} ...`);
    electronApp = await electron.launch({
      args: [
        path.join(ROOT, "dist/electron/main/index.js"),
        `--user-data-dir=${userData}`,
      ],
      env,
      timeout: 30000,
    });

    const window = await electronApp.firstWindow();
    await window.waitForLoadState("domcontentloaded");
    await window.waitForSelector('[data-testid="kits-view"]', {
      timeout: 15000,
    });

    // Set a consistent viewport size for reproducible screenshots
    await window.setViewportSize({ height: 800, width: 1280 });
    // The LED matrix shows a kit at once, instead of scrolling its name
    await window.emulateMedia({ reducedMotion: "reduce" });
    await window.waitForTimeout(500);

    for (const target of targets) {
      try {
        console.log(`  Capturing: ${target.name} ...`);

        // Navigate to the right state
        await target.navigate(window, {
          app: electronApp,
          scratch: userData,
          store,
        });

        const output = theme
          ? target.output.replace(/\.\w+$/, `-${theme}$&`)
          : target.output;
        const outputPath = path.join(DOCS_IMAGES, output);

        if (target.captureOverride) {
          // Custom capture logic (e.g. clip regions, hover effects)
          await target.captureOverride(window, outputPath);
        } else if (target.selector) {
          // Crop to specific element
          const element = window.locator(target.selector).first();
          if (await element.isVisible({ timeout: 5000 })) {
            await element.screenshot({ path: outputPath });
          } else {
            console.warn(`    SKIP: selector "${target.selector}" not visible`);
            continue;
          }
        } else {
          // Full window screenshot
          await window.screenshot({ path: outputPath });
        }

        // Keep the committed file when the pixels haven't changed, so a
        // docs PR only carries images that actually look different
        if (restoreIfUnchanged(output)) {
          console.log(`    == docs/images/${output} (unchanged)`);
        } else {
          console.log(`    -> docs/images/${output}`);
        }

        // Navigate back to kit browser for the next target
        // (reset state between captures)
        try {
          const isOnDetails = await window
            .locator('[data-testid="kit-editor"]')
            .isVisible({ timeout: 500 })
            .catch(() => false);
          if (isOnDetails) {
            // Click the back button (contains "Back" text with ArrowLeft icon)
            const backBtn = window.locator('button:has-text("Back")').first();
            if (await backBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
              await backBtn.click();
            }
          }
          // Wait for kit grid to be visible regardless of how we got here
          await window.waitForSelector('[data-testid="kit-grid"]', {
            timeout: 10000,
          });
          await window.waitForTimeout(300);
        } catch {
          // If we can't get back to kit browser, try reloading
          console.warn("    Resetting page state...");
          await window.reload();
          await window.waitForSelector('[data-testid="kits-view"]', {
            timeout: 15000,
          });
          await window.waitForTimeout(500);
        }
      } catch (err) {
        console.error(`    FAIL: ${target.name} - ${err.message}`);
      }
    }
  } finally {
    if (electronApp) await electronApp.close();
    rmSync(userData, { force: true, recursive: true });
  }
}

/** Capture the slicer targets from --slicer-sample or a generated loop */
async function captureMovedSamples() {
  const scratch = mkdtempSync(path.join(os.tmpdir(), "romper-moved-"));
  movedSamples.folder = path.join(scratch, "Samples");
  const moved = await createMovedSamplesStore(movedSamples.folder);
  try {
    await capture(moved.localStorePath, movedSamplesTargets);
  } finally {
    await removeBrokenKitStore(moved);
    rmSync(scratch, { force: true, recursive: true });
  }
}

async function captureSlicer() {
  const scratch = mkdtempSync(path.join(os.tmpdir(), "romper-slicer-"));
  let sample = slicerSampleArg && path.resolve(slicerSampleArg);
  if (!sample) {
    sample = path.join(scratch, "Dusty break loop.wav");
    writeFileSync(sample, breakLoop());
  }
  const slicer = await createSlicerStore(sample);
  try {
    await capture(slicer.localStorePath, slicerTargets);
  } finally {
    await removeSlicerStore(slicer);
    rmSync(scratch, { force: true, recursive: true });
  }
}

async function main() {
  console.log(`\nCapturing ${targets.length} screenshot(s)...\n`);

  // Ensure manual images directory exists
  mkdirSync(path.join(DOCS_IMAGES, "manual"), { recursive: true });

  // Build the app first
  console.log("Building app...");
  const { execSync } = await import("node:child_process");
  execSync("npm run build", { cwd: ROOT, stdio: "inherit" });

  if (store && userTargets.length > 0) await capture(store, userTargets);
  if (brokenKitTargets.length > 0) {
    const brokenKits = await createBrokenKitStore();
    try {
      await capture(brokenKits.localStorePath, brokenKitTargets);
    } finally {
      await removeBrokenKitStore(brokenKits);
    }
  }
  if (libraryCheckTargets.length > 0) {
    const libraryCheck = await createLibraryCheckStore();
    try {
      await capture(libraryCheck.localStorePath, libraryCheckTargets);
    } finally {
      await removeBrokenKitStore(libraryCheck);
    }
  }
  if (movedSamplesTargets.length > 0) await captureMovedSamples();
  if (beatTargets.length > 0) {
    const beats = await createBeatStore();
    try {
      await capture(beats.localStorePath, beatTargets);
    } finally {
      await removeBeatStore(beats);
    }
  }
  if (showcaseTargets.length > 0) {
    const showcase = await createShowcaseStore();
    try {
      // Only the website shows both themes
      const site = showcaseTargets.filter((t) => t.output.startsWith("site/"));
      const manual = showcaseTargets.filter((t) => !site.includes(t));
      if (manual.length > 0) await capture(showcase.localStorePath, manual);
      if (site.length > 0) {
        await capture(showcase.localStorePath, site, "light");
        await capture(showcase.localStorePath, site, "dark");
      }
    } finally {
      await removeShowcaseStore(showcase);
    }
  }
  if (slicerTargets.length > 0) await captureSlicer();
  console.log("\nDone.\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

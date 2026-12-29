---
description: Capture app screenshots for the website and manual. Required after any UI change that shows in a captured view.
argument-hint: "[--all | --target <name>[,<name>...] | --list] [--store <path>]  Optionally specify which screenshots to capture"
allowed-tools: Bash, Read, Write, Edit, Glob, Grep, Agent
---

Capture screenshots for the website (`docs/images/`) and the manual
(`docs/images/manual/`). With no argument, capture the targets your change
affects.

1. `npm run screenshots -- --list`. If a changed view has no target, add one
   to `SCREENSHOT_TARGETS` in `scripts/capture-screenshots.ts`.
2. Capture, passing `$ARGUMENTS` if given. `--target` takes a comma-separated
   list, `--all` captures everything:

   ```
   ROMPER_HEADLESS=true npm run screenshots -- --target manual-step-sequencer,manual-transport-controls
   ```

   Hidden windows don't draw waveforms, so leave out `ROMPER_HEADLESS` for
   `manual-voice-panel` and other views with waveforms.

3. Read every changed image. Unchanged ones keep the committed file.
4. Update the text in `docs/manual/` and check that each new image is
   referenced: `![Description]({{ site.baseurl }}/images/manual/filename.png)`.
   The website's shots (`site-*`) are captured in light and dark; `docs/index.html`
   shows the one that matches the visitor's theme.
5. Commit both in the UI change's PR. If it already merged, open a `docs/` PR.

## Stores

- The script uses the installed app's store, or `--store <path>`, with
  temporary settings. Targets only navigate; they must not edit kits.
- Targets marked `broken-kits`, `library-check`, `moved-samples`, `beats`,
  `slicer` or `showcase` generate their own store. `--slicer-sample <wav>` slices a sample of yours instead of
  the generated loop; never commit it.

## Writing targets

- Select by `data-testid`, adding one to the component if it's missing. For
  sequencer step pads use `[role="gridcell"]`.
- For hover states, dispatch events with `window.evaluate()` in
  `captureOverride`; Playwright's `mouse.move()` doesn't reliably reach React.
- The kit list renders only what's in view at 1280x800: press a bank's letter
  to reach a later kit.
- Blur the sequencer grid before capturing (`showSequencer()`).
- `manual-bank-nav` shows only A to G, with the mouse over D.

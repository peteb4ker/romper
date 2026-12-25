<!--
title: Full-pipeline validation and traceability - Specification
status: implemented
updated: 2026-12-25
context_size: medium
-->

# Full-pipeline validation and traceability

Two things this page specifies:

1. **The full-pipeline validation** proves the main promise from end to end.
   It starts from nothing: downloads Squarp's factory samples, creates a
   library, adds a kit, writes the library to a folder, and compares every WAV
   written with what it should be, byte for byte. It drives the real built app
   through its UI.
2. **Traceability** ties what Romper supports to the code, tests and issues
   for it.

How to run the tests, and the conventions for writing them, are in the
[coding guide](coding-guide.md).

## 1. The full-pipeline validation

The validation is too heavy for the e2e suite: it needs the whole factory
archive and writes every file in it twice. It runs locally with one command,
in CI from a manual workflow, and before every release.

### What it does

Each step runs against the built app (`dist/`) with Playwright's Electron
support, as a user would do it. The scenario is
`tests/validation/full-pipeline.validation.ts`.

1. **Start clean.** The library, the "SD card" and Electron's user data are
   fresh temp folders, so a run never touches a real library or settings.
2. **Set up from the factory archive** in the setup wizard, and check that it
   names the samples it left out (two factory voices hold more than 12).
3. **Check the import against the archive itself**: every kit folder is a
   kit, every voice has the first 12 files in order, and the bank names match
   the bank files.
4. **Create a kit** in bank A and link voices 1 and 2 as a stereo pair.
5. **Drop real WAV files** on the voices, through the same path as a drop
   from Finder. The harness makes the files. They cover copied and converted
   samples, a stereo file on a linked and on an unlinked voice, and a sample
   with gain.
6. **Write to the card**, checking the summary first.
7. **Compare the card with the library** (below).
8. **Write again**, and check that nothing changes.
9. **Delete a sample and write**, and check that the card follows.

`cancel-setup.validation.ts` cancels a factory setup while the archive is
being extracted, checks that nothing is left behind, and sets up the same
folder again. `performance.validation.ts` is the performance profile; see
[Measuring again](architecture-review.md#measuring-again).

### Byte-for-byte rules

The expected card contents come from the library's database after setup, with
file names from `shared/rampleCardLayout.ts`:

- **Copied files** (PCM, 8 or 16-bit, 44.1 kHz, no gain, not mixed to mono)
  must be **byte-identical** to the source, including any `JUNK` or `LIST`
  chunks.
- **Converted files** must be plain PCM WAVs with a 44-byte header, 16-bit,
  44.1 kHz, with the expected channel count. Their audio is checked
  **independently**: the harness has its own WAV reader and reference
  conversion, and compares sample by sample, allowing a difference of 1 in
  the last bit. It doesn't use `wavCodec` or `formatConverter`, so a bug
  there can't hide itself.
- **Bank name files**: each named bank has `<L> - <name>.rtf` at the card
  root. Only the names are compared.
- **Nothing else**: no extra files, temp files or subfolders, and a `_save/`
  folder put there beforehand survives.

A check that fails because of a known bug can name its issue
(`knownBug: "#NNN"`). The run then reports it without failing, and fails once
the bug is fixed and the marker is stale.

### Capturing every error and warning

One collector (`support/collector.ts`), active for the whole run, records:

- renderer `console` messages at `warning` and `error` level, and uncaught
  exceptions;
- the main process's warnings and errors;
- every toast, through a `MutationObserver` installed at startup, since
  toasts disappear by themselves;
- the errors the wizard, the write panel and the error boundary show.

The scenario declares the messages it expects, each with a reason. **Any
other message fails the run** and appears in the report. The e2e suite has
the same guard (`tests/utils/e2e-error-guard.ts`).

### The archive copy

The harness keeps its own copy of the archive, so runs don't download it from
Squarp each time.

- The archive's URL, size and SHA-256 are recorded in
  `tests/validation/factory-archive.json`.
- Locally the copy lives in `~/.cache/romper`. The harness points
  `ROMPER_SQUARP_ARCHIVE_URL` at it, so the wizard's download path still
  runs.
- In CI the copy is a cache entry keyed by the SHA-256. Only
  `factory-archive-cache.yml` saves it, from `main` (when the record changes,
  and weekly so GitHub doesn't evict it unread). `validate-full.yml` and the
  release only restore it, because a cache saved from a branch or tag is
  invisible to every other ref. One entry serves all three platforms.
- `--fresh` (and the workflow's `fresh` input) downloads from Squarp through
  the app, then checks the checksum. A mismatch fails and gives the new
  checksum, so updating the record is a deliberate edit.
- The archive is Squarp's content, so it's never committed or published, as a
  release asset or an artifact.

### Running it

`npm run validate:full` builds the app and runs the scenarios with their own
Playwright config (`playwright.validation.config.ts`). Files are named
`*.validation.ts` so the normal suites never pick them up. The options are in
the [coding guide](coding-guide.md).

`validate-full.yml` runs it on macOS, Windows and Linux and uploads the
report. It doesn't run on pull requests. The release workflow calls it, and
doesn't publish unless it passes.

The report is `validation-report/`: `report.md` (steps, timings, comparison
results, every captured message, known failures), `report.json`, screenshots,
and a trace when a run fails.

## 2. Use cases and traceability

### The register

[`use-cases.md`](use-cases.md) gives every use case (`UC-NN`, what you can
do) and quality (`Q-NN`, how Romper behaves while you do it) an ID, written
from the user's side. The IDs are fixed: tests, issue labels and docs cite
them, so an ID is never reused or renumbered.

Each entry has a description with a link to the manual, the code it starts
from (renderer, IPC channels, main), and `**Status:** not built` when no user
can do it yet.

An entry's open issues are the GitHub issues labelled with its ID, and they
set its status, which is generated and never written in the register:
supported when none are open, partial when at least one is. Only "not built"
is set by hand; open issues on a not-built entry don't change it. A fix never
edits a status: closing the issue is enough.

A promise the code doesn't keep is built, removed from the docs, or listed
as not built.

### Linking tests to use cases

- **Tag tests with their IDs** in the `describe` or `test` title, for example
  `describe("[UC-34] write to card: mirroring", ...)`.
- **`scripts/traceability.mjs`** scans test titles in the unit, integration,
  e2e and validation tests. `npm run trace` prints each entry's status and
  writes `docs/developer/traceability.md` (gitignored), a matrix of use cases
  by test layer; CI shows both in the Lint job summary. `npm run trace:check`
  fails if:
  - a test names an unknown ID;
  - a declared test gap (a `**Test gap:**` line) has been closed, so the line
    should go;
  - the register sets a status other than "not built".
- **It also reads the open issues** and checks what a release can't ship
  with: an issue with a `UC-NN` or `Q-NN` label the register doesn't have, an
  entry with no label, and a supported use case with no test above unit level
  whose entry doesn't declare the gap. On a pull request these are warnings,
  since anyone can open or close an issue. The release preflight runs
  `npm run trace:check -- --strict-issues`, which fails on them, and when it
  can't read the issues. Issues that need triage are listed, don't count
  towards a status, and never fail.
- **The website's testing page** gets its statuses from the release's testing
  summary (`scripts/testing-summary.mjs`), so it shows what the release
  shipped with.

The matrix and the statuses are never committed, so they can't go stale or
conflict between pull requests. The register is edited by hand and reviewed.

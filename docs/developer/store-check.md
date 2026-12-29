<!--
title: Store check - Specification
priority: medium
status: specification
updated: 2026-11-06
context_size: medium
implementation_status: stages 1 (#812, PR #828), 2 (#820), 3 (#824), 4 (#821), 5 (#822) and 6 (#823) built
-->

# Store check: keeping the library's files and database in agreement

Tracks [#769](https://github.com/peteb4ker/romper/issues/769)
([UC-05](use-cases.md#uc-05-recover-from-an-invalid-or-missing-store),
[Q-01](use-cases.md#q-01-romper-stays-responsive-as-your-library-grows)).
The `_save` roadmap ([`rample-save-integration.md`](rample-save-integration.md))
is a separate plan: this check never reads the card or `_save`, and skips
the copies of `_save` the store keeps in `.romperdb`.

## Problem

Nothing tells you when the library's files and its database stop
agreeing. A sample file deleted or moved in Finder, a file replaced by one
Romper can't read, or new files dropped into a kit folder show up only
when you open that kit (the kit-open check, #537), when you scan it, or
when a write skips them. With hundreds of kits, a problem in a kit you
haven't opened stays hidden until the write.

## Decisions already made

Decided on 2026-10-09 (recorded on #769). This spec doesn't reopen them.

- **When:** automatically, in the background.
- **What:** it checks that the store's folder matches the database
  (sample files on disk against sample rows).
- **Reporting:** silent when everything is fine; when something is wrong,
  badges on the affected kits and a notice.
- **Fixes offered:** rescan the kit, remove the missing samples, or search
  on disk for the missing files and copy them back into place.
- **Wording:** agreed on #824 (2026-10-30). Later changes need no sign-off.

## What exists today

Confirmed by reading `main` at `ce90f1ba`:

- **Per-sample status.** `samples.source_status` (`readable`,
  `unreadable`, `missing`, or null when never checked) and
  `source_size` / `source_mtime_ms` (migration 0017, #793) in
  `shared/db/schema.ts`. Written by add, scan (`mergeKitScanTx`), the
  kit-open check and a completed write (`completeWrite`).
- **The kit-open check.** `ScanService.checkKitSampleFiles` and
  `checkSampleFile` (`electron/main/services/scanService.ts`), reached
  through `check-kit-sample-files` from `KitVoicePanels`
  (`checkSampleFilesOnce`), once per kit per session. One async `stat` per
  sample; the header is read only when the file isn't known to be
  readable or its size or modification time changed (#810). It runs every
  sample at once (`Promise.all`) and records changes in one transaction
  (`updateSampleSourceStatusTx`, which matches on the row's `id` only).
- **Labels and notices.** `SAMPLE_FILE_LABELS` ("File not found", "Can't
  be read") and `describeMissingSampleFile` in `shared/stereoLinkRules.ts`,
  shown in the kit editor's slots and its missing-files notice
  (`kit-missing-files-notice` in `KitVoicePanels.tsx`). An unreadable
  file quarantines the kit (`isKitQuarantined`, computed in main), which
  shows the `WarningOctagon` icon on its kit card (`KitGridItem.tsx`,
  `QUARANTINE_ICON_LABEL`). A missing file never quarantines, and the
  kit card shows nothing for it.
- **Scan.** `rescan-kit` → `ScanService.rescanKit` → `mergeKitScan`. It
  adds unreferenced voice-prefixed WAVs to read-only kits only (editable
  kits skip them as `kit_editable`), never deletes a row, and reports
  missing files. It fails with "Kit directory not found" when the folder
  is gone. It reads the folder with `readdirSync` and each header with
  `statSync` and a synchronous read, on the main thread.
- **The old whole-store validator (removed, #862).**
  `validateLocalStoreAgainstDb`, behind `validate-local-store`, did
  `existsSync` per sample and `readdirSync` per kit folder, synchronously,
  on the main thread, for every kit. `ValidationResultsDialog` and
  `useValidationResults` displayed it. Stage 3 removed the dialog and
  hook; #862 removed the channel and the validator.
- **Store and database checks.** `validateLocalStoreAndDb` (folder, `.romperdb`,
  schema) and, while running, `checkOpenDatabaseFiles`
  (`electron/main/db/utils/dbUtilities.ts`, #773 for #535): one async
  `stat` per open store every second, pushing
  `local-store-database-missing`, which shows the "Can't open your library"
  dialog. #773 tried `fs.watch` first and dropped it: on macOS it loses
  events, can't see the store folder itself move, and network drives may
  not report changes.
- **What the store holds.** Setup copies the card's or factory archive's
  kit folders into the store; their rows point at those copies. Samples
  you add are referenced where they are, never copied
  ([`romper-db.md`](romper-db.md), "Reference-only storage";
  [`domain-model.md`](domain-model.md#local-store-library)). Creating,
  duplicating and deleting a kit change only the database
  (`kitService.deleteKit`: "DB-only operation - no filesystem changes"),
  so a kit made in Romper has no folder, and a deleted imported kit's
  folder stays in the store.
- **Path rules (Q-03).** `pathAccess` (`electron/main/security/pathAccess.ts`)
  allows writes to the store, the card, and folders the user picked in a
  native dialog shown by main this session; reads also to dropped files
  and sources the store references (`sampleSourceAccess.ts`).
- **Edits on read-only kits.** `requireEditableKitTx` (#572) refuses
  sample adds, moves and deletes on a kit that isn't editable.

### Found while writing this spec

- **Choosing a store in the Invalid Local Store dialog ran the old
  validator (fixed, #813).** `InvalidLocalStoreDialog` (`validatePath`,
  `handleTryAgain`) called `validateLocalStore`, which runs
  `validateLocalStoreAgainstDb`. So one missing sample file, or one extra
  WAV in a kit folder (including a macOS `._` AppleDouble file copied
  from a card, which its `.wav` filter counts), made a good store read as
  invalid, with no `error` text. It also held the main thread for the
  whole store. The dialog now asks `validate-local-store-opens`, which
  checks only that the store opens and says why when it doesn't.
- **A stale check result can land on a changed row.** Both the kit-open
  check and a background check stat a path, then update the row by `id`.
  If an edit changes the row's `source_path` in between, the old file's
  status lands on the new file. Inferred from the code; not reproduced.
  Stage 1 makes the update compare the path.
- **The kit card's accessible name leaves out the quarantine icon.**
  `KitGridItem` sets the gridcell's `aria-label` to the kit name and
  sample count, which replaces the names of everything inside it.
  Confirmed by reading; filed as #814.

## Measurements

Run on 2026-10-09 against the factory archive the validation profile uses
(`~/.cache/romper/RampleSamplesV1-2.zip`, extracted to a scratch folder;
never a user's store), with Node 22 on a Mac, file cache warm. The
figures are in the PR that added this file and on #769, not here, because
they go stale. In short: listing every kit folder and `stat`-ing every
sample file of the factory library took tens of milliseconds, with no
measurable event-loop delay when done asynchronously one kit at a time;
reading every header took about ten times as long; reading one kit's
sample rows from SQLite took well under a millisecond, even with a
2,600-kit synthetic table. Not measured: a cold cache, a USB or network
drive, antivirus scanning on Windows, and iCloud files that are only in
the cloud. These are the cases the design guards against.

## What "matches" means

The check compares two things: each sample row with the file it points
at, and each kit folder in the store with the kit rows. Files are matched
the way `rescanKit` matches them: voice-prefixed `.wav` files
(`voiceOfCardFile`), so names starting with `.` (AppleDouble `._` files,
`.DS_Store`) and non-WAV files never count.

| Finding                          | Rule                                                                                                         | Stored in                                                           | Shown                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Row with no file** (missing)   | `stat(source_path)` fails with ENOENT or ENOTDIR, inside or outside the store                                | `source_status = "missing"` (exists)                                | Badge (new), the editor's "File not found" (exists)                      |
| **Drive not connected**          | Missing, and the path's volume isn't mounted (macOS `/Volumes/<name>`, a Windows drive letter or share root) | `source_status = "missing"`, plus an in-memory flag                 | Its own line in the notice; never offered for removal (D6)               |
| **Unreadable file**              | The header read fails                                                                                        | `source_status = "unreadable"` (exists)                             | Quarantine icon (exists)                                                 |
| **Changed file**                 | Size or modification time differs from `source_size` / `source_mtime_ms`                                     | Header re-read; `wav_*` and the stat columns updated (as #810 does) | Nothing, unless it's now unreadable (D9)                                 |
| **File with no row** (untracked) | A voice-prefixed WAV in a **read-only** kit's folder that no row of that kit points at (D4)                  | In memory                                                           | Badge (new); fixed by Scan                                               |
| **Read-only kit with no folder** | A read-only kit whose folder `<store>/<kit>` is gone                                                         | In memory                                                           | Reported as its samples missing, with a kit-level line (D4)              |
| **Kit folder with no kit**       | A folder whose name passes `isValidKit` and has no kit row                                                   | In memory                                                           | Not reported by default (D4): deleting an imported kit leaves its folder |

Not checks: editable kits' folders (their sample list is the database's,
and deleting a sample leaves its file), kits made in Romper having no
folder, `.romperdb` and everything in it (including `rample-save/`), the
bank name files, and the card.

## When it runs

Approved (D7, on #769 on 2026-10-10):

- **At startup**, once the store's status is valid (`isLocalStoreReady`)
  and the kit grid has loaded, after a few seconds with no IPC call in
  flight. Not before the grid, so none of its work lands in cold start.
- **After a store change**: the running pass is cancelled at once (before
  `closeAllDbConnections`), and a new one starts on the new store as at
  startup.
- **When the window regains focus**, if the last complete pass finished
  more than ten minutes ago. Coming back to Romper after working in Finder
  is the usual way files change.
- **Not periodically** while Romper sits in the background, and **not
  after a write or Scan All**: both record what they found themselves.
- **No file watching**, for the reasons #773 gave.

A pass that was cancelled resumes from the next unchecked kit rather than
starting over, unless the store changed.

## How it's scheduled

The check runs in main, as a `StoreCheckService` beside `ScanService`.
Main owns the database and the files; the renderer only shows results.

- **One kit per step.** Each step reads one kit's rows (one indexed
  query), `stat`s them, reads only the headers the rules above require,
  and records changes in one short transaction. Between steps it yields
  (`setImmediate`), then waits until no IPC call has been in flight for a
  short quiet period, so a user action always goes first. The folder side
  is one async `readdir` of the store root per pass and one per read-only
  kit folder, in the same steps.
- **One file operation at a time.** Every `stat`, `readdir` and header
  read is `fs.promises`, one in flight, never `Promise.all`. libuv's
  thread pool has four threads by default, shared with the write's file
  copies, audio loads and archive extraction. A check that filled it with
  `stat`s on a hung network drive would stall them, and the write's card
  watchdog would blame the card (#724, #748).
- **A time limit per operation.** Each operation has a limit like the
  card watchdog's (`withCardWatchdog`). A timeout marks that volume as not
  responding for the rest of the pass, skips its remaining files without
  touching their rows, and the notice says so. No sync fs call, ever (the
  `syncFsCalls: 0` budgets).
- **Pauses.** The check doesn't run while a write (`startKitSync`), setup,
  Scan All or a rescan is in progress, and skips the kit open in the
  editor (its own kit-open check covers it). A pass that paused for a
  write re-reads each kit's rows after it resumes.
- **Cancellation.** One `AbortController` per pass, aborted by a store
  change, quit, or a newer pass. An aborted pass records nothing more.
- **Safe recording.** The update matches the row's `id` and the
  `source_path` that was checked, so an edit in between wins. The
  kit-open check gets the same guard.

## Where results live

- **Row findings** go in the columns that exist (`source_status`,
  `source_size`, `source_mtime_ms`, `wav_*`). No migration. The renderer
  already gets them in `kits[i].samples`, and `quarantined` already
  follows `source_status`.
- **Folder findings** (untracked files, a missing read-only kit folder,
  drives not connected, and folders with no kit if D4 wants them) stay in
  main's memory, keyed by kit, and are rebuilt on every pass. They are
  cheap to recompute, would go stale in a table between sessions, and a
  table would need a migration for no gain. Recommended: no new table.
- **Pass state** (running, paused, last completed time, the resume point)
  is in memory too.

## IPC contract

Through the typed channel map (`shared/ipcChannels.ts`, #472), with the
types in `shared/electronApi.ts`:

```ts
interface StoreCheckKitFinding {
  kitName: string;
  missing: number; // rows whose file is missing
  unreadable: number; // rows whose file can't be read
  quarantined: boolean; // isKitQuarantined after this pass
  untracked: string[]; // read-only kits only
  folderMissing: boolean; // read-only kit whose folder is gone
  unavailableVolumes: string[]; // volumes not connected or not responding
}

interface StoreCheckStatus {
  state: "idle" | "paused" | "running";
  lastCompletedAt: null | number;
  kits: StoreCheckKitFinding[]; // only kits with a finding
  orphanFolders: string[]; // only if D4 reports them
}
```

- **Invoke** `get-store-check-status` → `DbResult<StoreCheckStatus>`.
  The renderer calls it once when the kit grid mounts (and after a
  renderer reload), so it doesn't depend on catching a push.
- **Push** `store-check-updated` (`IpcEvents`) with the kits whose
  finding changed in a step, a kit that's now clean included with zero
  counts, and the state. A step that changes nothing sends nothing. The
  first pass over an older library sets many statuses from null to
  readable, which changes no finding, so it sends nothing for them.
- The renderer patches `kits[i].quarantined` for each kit in the push
  (one object per changed kit, so only those cards redraw, #462) and keeps
  the rest of the finding in its own map. No `get-kit` and no
  `get-all-kits` on a push; opening a kit reads its rows as today.
- **Fix channels**, each added with its stage: `rescan-kit` (exists),
  `remove-missing-samples`, `pick-search-folder`, `find-missing-files`,
  `restore-missing-file`. Each validates its arguments in main, checks
  paths with `pathAccess`, and returns `DbResult`.

## Badges and the notice

All wording here is in [Wording](#wording), approved on #824
(2026-10-30).

- **Kit card badge.** A kit with missing files or untracked files gets
  one icon beside the quarantine icon's place, in `--accent-warning`, a
  different shape from the quarantine octagon (D11), with `role="img"`,
  an accessible name and a tooltip saying what's wrong and how many. An
  unreadable file keeps showing the quarantine icon only: it's already
  shown, and it's the more serious state. Both can show.
- **Kit editor.** The existing slot labels and missing-files notice stay.
  The notice gains the fix buttons for that kit (stages 4–6).
- **The notice** (D8, recommended): a status bar item, shown only while
  problems exist, that says how many kits need attention and opens the
  details dialog. When a pass finds a problem that wasn't there before,
  one message also appears through the existing message system, once;
  known problems don't repeat it. Silent otherwise, and silent while a
  pass runs.
- **Details dialog.** Lists affected kits, grouped by finding, with each
  kit's fixes, and a line per drive not connected. Reuses the
  `ValidationResultsDialog` slot in `KitBrowser` (rewritten to the new
  types); `useValidationResults` and the old validator go.

## Fix actions

Each fix re-checks the files it acts on just before acting, in main, and
does nothing to a sample whose state changed since the pass.

### Rescan the kit

- Calls `rescan-kit`, unchanged: adds untracked files to a read-only kit,
  fills empty metadata, reports missing files. It never deletes a row.
- Offered for every kit the Library check lists and in the editor's
  missing-files notice (see "As built (#821)" for editable kits).
- Safety: as today (one transaction, a locked kit untouched).
- Q-01: `rescanKit` used to be synchronous on main (`readdirSync`,
  `statSync`, header reads); stage 4 moved its file reads to
  `fs.promises` before the notice could offer it on many kits at once.

### Remove the missing samples

- Deletes the rows of a kit whose `source_status` is `missing` and whose
  file is still missing when re-checked, reindexes each voice, and marks
  the kit modified, in one transaction. Never touches a file.
- Not offered for samples on a drive that isn't connected (D6).
- Read-only kits: `requireEditableKitTx` refuses this today. D5 decides
  between a named exception for this fix and offering to make the kit
  editable first.
- Undo: one undo entry restoring the affected voices' rows
  (`VoiceSnapshot`, `restoreVoicesTx`), like a sample delete (UC-26).
- Confirmation: a popover that names the kit and the count.

### Search on disk and copy back

- **Where it looks (D1).** Recommended: the store's own kit folders
  (a file moved between kits), and one folder you pick in a native dialog
  shown by main, which grants it through `pathAccess` (Q-03). The dialog
  opens at the nearest folder above the missing file's old location that
  still exists. Not your whole home folder: on macOS, reading Desktop,
  Documents or Downloads asks for permission, reading an iCloud file
  that's only in the cloud downloads it, and a full walk is slow.
- **The walk.** Async `readdir`, one at a time, with the per-operation
  limit; skips hidden folders, `.romperdb`, packages and links (never
  followed); stops at a depth and a file count limit and says so;
  cancellable from the dialog.
- **Matching (D3).** Recommended: a _match_ has the same file name (case
  ignored), the same size as `source_size` when it's known, and the same
  header (channels, sample rate, bit depth, format tag). A file with the
  same name that differs in size or header is a _possible match_. No
  content hash: Romper doesn't store one, and hashing would read every
  candidate in full.
- **Several matches.** Never picks one itself. One match is offered with
  its path; several, or only possible matches, are listed for you to
  choose, with path, size and modified date.
- **Putting it back (D2).**
  - A sample whose old place is in the store (an imported kit's file):
    copy the chosen file to its old path. The copy is written to a
    temporary name in the same folder, then put in place with a call that
    fails if a file is already there (`link` then `unlink`, or
    `copyFile` with `COPYFILE_EXCL` where links aren't supported). Never
    overwrites. Then the file is checked as any other.
  - A sample whose old place is outside the store: copying there writes
    outside the store, which Q-03 doesn't allow today. Recommended:
    point the sample at the file found, without copying
    (`updateSampleMetadata` already sets `source_path`). D2 decides.
- **Undo.** Pointing a sample elsewhere is undone by pointing it back.
  A copy is undone by deleting the copied file, only if its size and
  modification time are still what Romper wrote; otherwise undo says the
  file has changed and leaves it.
- **Never:** delete or move the found file, write outside the store or a
  granted folder, or follow a link out of the searched folder.

## Accessibility (Q-06)

- The badge has `role="img"` and an accessible name with the count, and
  its tooltip says the same; color is never the only signal.
- The kit card's accessible name includes the badge's text. Today the
  card's `aria-label` ("Kit A0 - 12 samples", in `KitGridItem`) replaces
  its content's names, so a screen reader doesn't hear the quarantine
  icon either; stage 3 adds both to the label.
- The status bar item is a button, reachable by keyboard, named with
  what it says. The one-time message uses the message system's polite
  announcement, never `role="alert"`; a pass that finds nothing new
  announces nothing.
- The details dialog follows the existing accessible dialog pattern
  (focus trapped and returned, Escape closes); each fix is a button whose
  name includes the kit; results are announced politely.
- The folder dialog is the operating system's own.

## Test strategy

Tag tests `[UC-05]` and `[Q-01]` (and `[Q-06]`, `[Q-03]` where they apply).

- **Unit:** the classifier (each row in [What "matches"
  means](#what-matches-means), including `._` files, editable kits, and a
  volume not connected); the scheduler with fake timers (yield, quiet
  period, pause during a write, cancel on store change, resume point,
  focus throttle); the compare-on-path update; the matcher (match,
  possible match, several); the no-overwrite copy; the renderer's patch
  of one kit card and the status bar item; the dialog's keyboard paths.
- **Integration** (Electron as Node, real IPC handlers): a generated
  store with a missing file, an unreadable file, a changed file, an
  untracked file and a deleted kit folder gets the right statuses and
  findings; a `stat` that never resolves times out without stalling the
  event loop or other fs work, and no sync fs call is made (like
  `setup-hung-card.integration.test.ts`); a write started mid-pass pauses
  it; remove and restore re-check before acting, never overwrite, and
  undo.
- **e2e:** a store with a sample deleted on disk shows the badge and the
  notice without opening the kit; the fix flows; the cold-start budget
  gains only `get-store-check-status`.
- **Screenshots and manual text** for the badge, notice and dialog, in
  the stages that add them.

## Performance budgets

In `tests/perf/budgets.ts`, by stage:

- **e2e** "cold start to the kit grid": `get-store-check-status` at most
  1. No `get-kit` or `get-all-kits` from a push.
- **integration**: "store check: one kit" with `connections: 0`, a small
  `statements` max, and `syncFsCalls: 0`; "store check: full pass" on
  the generated store with `syncFsCalls: 0`.
- **validation** (factory profile): "idle on the kit grid, 10 s" must
  hold with a pass running in it (it measures `mainBusyMs` and bytes); a
  new "store check: full pass" with `mainBusyMs: STALL`.

## Plan

Each stage is one PR. Stages 2 to 6 wait for the decisions named.

### Stage 1: check sample files in the background, no new UI ([#812](https://github.com/peteb4ker/romper/issues/812))

- `StoreCheckService` in main with the scheduler, triggers, pauses,
  cancellation and resume above; the row side only (missing,
  unreadable, changed), through the shared `checkSampleFile`.
- `updateSampleSourceStatusTx` matches on `source_path` too, for the
  kit-open check as well.
- `get-store-check-status` and `store-check-updated`; the renderer
  patches `quarantined` on changed kits. So a file that became unreadable
  shows the existing quarantine icon on its card without opening the
  kit. No new wording.
- **Acceptance:** with no kit opened, a sample file made unreadable on
  disk turns its kit's card quarantined within one pass; a deleted file's
  row reads `missing`; a hung `stat` times out without stalling main or
  other fs work; no sync fs call; a write pauses the pass; a store change
  cancels it; the budgets above hold; the "idle on the kit grid"
  validation budget holds.
- **Affects:** UC-05, Q-01. **Decisions:** D7 (approved on #769, 2026-10-10).
- **As built (#812):**
  - Triggers: the first `get-store-check-status` after the kit grid has
    loaded starts the pass (after a 2 s quiet startup); a store change
    cancels it and the new store's grid load starts another; a window
    gaining focus (`browser-window-focus`) calls
    `StoreCheckService.refreshIfStale`, which starts another pass over the
    same store if the last _completed_ pass ended over ten minutes ago. It
    does nothing while a pass runs or a write, setup or rescan is in
    flight, and the refresh skips the startup wait. No timer, no watcher.
  - The pass yields to every IPC call (`ipcActivity`), pauses during a
    write, setup or rescan, and checks a kit again if one began while it
    was checked. A fs operation that takes over 10 s skips the rest of
    that volume for the pass. It uses no sync fs call.
  - A paused pass doesn't resume "from the next unchecked kit" after a
    cancel: a cancel (store change, quit) discards the pass and a new one
    starts over. A pass that can't read the database ends without a
    completion time, and the next grid load starts it again; focus only
    refreshes a store whose pass completed.
  - The kit open in the editor is left to its own kit-open check. Main
    learns of it from `check-kit-sample-files` and isn't told when the
    editor closes, so the pass skips the last kit opened for the rest of
    the session (until a store change). That's an approximation.
  - The renderer (`useStoreCheck`) patches `quarantined` on the kits whose
    finding changed (`applyQuarantine`); the status also carries the
    missing and unreadable counts for stage 3.

### Stage 2: check kit folders ([#820](https://github.com/peteb4ker/romper/issues/820))

- Untracked files in read-only kits, read-only kits with no folder,
  drives not connected (D6), and folders with no kit if D4 wants them.
  In memory; in the status and the push.
- **Acceptance:** a WAV added to a read-only kit's folder is listed; one
  added to an editable kit's folder isn't; `._` files never are; a
  deleted kit's folder is handled as D4 says.
- **Affects:** UC-05, Q-01. **Decisions:** D4 and D6 (approved on #769,
  2026-10-10).
- **As built (#820):**
  - The folder side is part of stage 1's step, after the kit's files: a
    read-only kit's folder is listed once with an async `readdir` under
    the same 10 s limit, and a volume that times out joins the pass's
    skipped volumes. Editable kits' folders are never listed.
  - A name is untracked when it is a voice-prefixed `.wav`
    (`voiceOfCardFile`, extension case ignored, as `rescanKit` picks them)
    and no row of the kit points at `<store>/<kit>/<name>`. `._` files,
    `.DS_Store` and other hidden or non-WAV files never count. (The old
    validator's `findExtraFiles` counts them: #826.)
  - A folder whose listing fails with ENOENT or ENOTDIR is `folderMissing`,
    unless its volume (`volumeOf`) is gone too (its `stat` fails the same
    way): then the volume is listed in `unavailableVolumes` and
    `folderMissing` stays false (D6). A volume that timed out is listed
    there too. Any other failure (permissions, I/O) leaves the kit's
    previous folder finding as it was.
  - Folders with no kit (D4) are never looked for, so the store root is
    not listed: the pass reads only the folders of read-only kits it
    already knows. This leaves out the spec's "one `readdir` of the store
    root per pass".
  - `StoreCheckKitFinding` gains `untracked`, `folderMissing` and
    `unavailableVolumes`; they are in memory and ride the status and the
    push. A push now also goes out when only the folder side changed. The
    renderer ignores the new fields until stage 3. A kit's folder side
    survives until the next pass changes it; a cancelled pass forgets it.
  - Sample rows on a drive that isn't connected are still recorded
    `missing`, as in stage 1: reporting them as the drive (D6) belongs to
    stage 3 (#824) and stage 5.
  - `KitRowsToCheck` carries `editable`, read with the rows (one more
    statement per read); `checkKit` takes the store path, not the database
    folder.
  - Budgets: a `folderListings` metric (async `readdir` calls) in
    `tests/perf/budgets.ts` for the one-kit step and the full pass;
    `syncFsCalls` stays 0.

### Stage 3: badges and the notice

- The kit card badge, the status bar item, the one-time message and the
  details dialog (replacing `ValidationResultsDialog` and
  `useValidationResults`). Screenshots and manual text: the manual's
  "Validating Your Store" section is rewritten for the automatic check.
- **Acceptance:** silent with no problems; badge and notice with one;
  the message appears once per new problem; keyboard and screen reader
  paths work.
- **As built (#824):**
  - `StoreCheckKitFinding` gains `notConnected` (rows whose file is
    missing on a drive that isn't connected, by drive) and `notResponding`
    (drives that didn't respond while the kit was checked). A missing file
    on a drive whose mount point is gone (`stat` of its volume fails with
    ENOENT or ENOTDIR, asked once per drive per pass) is counted in
    `notConnected`, never in `missing` (D6); its row still reads `missing`,
    as stage 1 records it. A file on a drive that didn't respond is counted
    in neither. This is what the drive lines of the dialog and the
    "weren't checked" wording need. `unavailableVolumes` stays as it was
    (the folder side, read-only kits).
  - A pass that completes pushes `{ kits: [], state: "idle" }` once, so the
    renderer can say what it found once the pass is over. A step that
    changes nothing still sends nothing.
  - A step pushes when the kit's finding differs from the one main last held
    (none, at the start of a session), or its quarantine differs from what
    the loaded kit list shows. Before, it compared with the rows as the
    database held them, so a file recorded missing in an earlier session
    never reached the renderer, which asked for the status before the pass
    got to the kit.
  - `storeCheckStore` (renderer, outside React state, a listener set per
    kit) holds the findings; `useStoreCheck` feeds it from the status and
    the pushes. The card's badge (`KitGridItem`, `describeKitBadge`), the
    status bar item (`StatusBar`) and `LibraryCheckDialog` read it, so only
    a changed kit's card redraws. The dialog is mounted in `main.tsx`, not in
    `KitBrowser`, because the status bar item is reachable from the kit
    editor too. `ValidationResultsDialog`, `useValidationResults` and
    `useKitDialogs` are gone; the `validate-local-store` channel and
    `validateLocalStoreAgainstDb` went in #862, a PR of their own because it
    changes the IPC contract.
  - The strings are in `shared/storeCheckWording.ts`, as approved, with
    the follow-ups approved on #824 on 2026-10-31 (singular forms, dialog
    headings and empty line, the drive-only status bar item).
  - The badge shows for missing files, untracked files and a missing
    folder; an unreadable file keeps the quarantine icon only. "N kits need
    attention" counts the kits with a badge; the dialog groups them under
    "Sample files not found" (a kit with a missing folder is there too) and
    "Files not in the kit", a kit in both appearing under each. When no kit
    needs attention but a drive wasn't connected or didn't respond, the
    status bar item reads "Drive not connected" or "Drive not responding"
    and opens the same dialog. The
    one-time message counts kits with more missing files than were known
    (it says "missing sample files", so untracked files and a missing
    folder alone don't bring it). A badge or the item goes at the next
    pass: nothing refreshes it when you fix a kit, except a rescan (stage 4).
  - Not built: the dialog's fix buttons (stage 4 added Scan kit; stages
    5-6 remain), a "Check again"
    button (D10 allows it, but no channel starts a pass on demand).

### Stage 4: rescan from the notice (after stage 3)

- The rescan fix in the dialog and the editor's notice. `rescanKit`'s
  file reads move to `fs.promises`.
- **Acceptance:** rescan from the dialog clears the untracked finding;
  `rescan-kit` makes no sync fs call.

- **As built (#821):**
  - `rescanKit` is `async`. It lists the folder with `fs.promises.readdir`
    and makes no sync fs call. The merge itself stays synchronous (it runs
    inside one database transaction), so `mergeKitScanReadingAsync`
    (`kitScanReads.ts`) reads what the merge will ask for first: it plans
    the merge with a recording `io`, reads each file asked about (a stat,
    then a header where `planKitScanMerge` would read one) one at a time
    with `fs.promises`, and plans again until nothing new is asked, then
    runs the transaction on those answers. If the kit's rows changed in
    between and the merge asks for a file it wasn't given, it rolls back
    and tries again, up to three times. The rows are read twice (the
    budget "rescan a kit" in `tests/perf/budgets.ts`). Setup's
    `importSetupKit` still uses the sync `readWavMetadata` and
    `statFileSync`: it isn't `rescan-kit`.
  - The re-check is in main, not a new channel: the `rescan-kit` handler
    calls `StoreCheckService.recheckKit(kitName)` after a scan that
    succeeded. It waits for the rescan's own call to end (a rescan counts as
    exclusive, so the check would otherwise drop its findings), then checks
    the kit the way a pass does (files and, for a read-only kit, its folder)
    and pushes it if its finding changed, so the badge, the status bar count
    and the dialog entry update at once. It doesn't wait for a quiet moment,
    checks the kit open in the editor too, asks again if a write, setup or
    rescan begins meanwhile, and does nothing before the store's pass has
    started. It runs for every rescan, so Scan All and the editor's Scan Kit
    clear badges too.
  - The "Library check" dialog has a "Scan kit" button (approved wording) on
    each kit's entry, named "Scan kit A3" to a screen reader. One scan runs
    at a time: while it does, the buttons are `aria-disabled` (still
    focusable), the pressed one is `aria-busy`, and the cursor reads busy.
    A failed scan shows main's own error text through the message system.
    When the scanned kit's entry goes, focus moves to the dialog's title.
  - The editor's missing-files notice has the same button, which calls the
    editor's `handleScanKit` (a rescan) for read-only and editable kits
    alike, with the editor's own "Rescanning..." line and result. Its
    header's Scan Kit button still only names voices in an editable kit.
    Editable kits are offered it in both places, unlike the spec's
    original note: `rescan-kit` on an editable kit refreshes its rows'
    statuses and names voices, and never adds folder files, which is what a
    put-back file needs.
  - No new string: the label is "Scan kit", the busy state has no text, and
    a failure shows main's error as the editor already does.

### Stage 5: remove missing samples

- `remove-missing-samples`, its popover, and undo.
- **Acceptance:** removes only rows still missing at the time; never
  those on a drive not connected; one undo restores them.
- **As built (#822):**
  - `remove-missing-samples` (`removeMissingSamples(kitName, undo?)`)
    returns `{ samples, voicesBefore }`. Main reads the kit's rows recorded
    `missing`, `stat`s each file again (one at a time, under the check's
    10 s limit, no sync fs call), and for a file still gone `stat`s its
    drive (`volumeOf`) once: a drive that is gone or doesn't answer keeps
    its rows (D6), as does a file that is back or can't be told. Then, in
    one transaction (`removeMissingSamplesTx`), it deletes the rows that
    still point at the checked file and still read `missing`, reindexes
    their voices and flags the kit modified. The channel is exclusive in
    `ipcActivity`, so a pass step that overlaps it is checked again, and the
    handler calls `StoreCheckService.recheckKit` after it, as `rescan-kit`
    does.
  - D5: the two transactions call `requireKitForMissingSampleRemovalTx`
    (`kitEditableGuard.ts`), which checks only that the kit exists, instead
    of `requireEditableKitTx`. No other edit calls it; `restore-kit-voices`
    still refuses a read-only kit.
  - Undo is a `REMOVE_MISSING_SAMPLES` entry on the kit view's one undo
    stack, carrying its kit and main's `voicesBefore`. It goes through the
    same channel with `undo`: `putBackMissingSamplesTx` puts the voices back
    with `restoreVoicesTx` only if each voice holds exactly the snapshot's
    other rows (same order, file, name and gain) and every row it adds
    reads `missing`; otherwise it refuses and changes nothing. Restored rows
    get new ids; voice, slot, file, gain, WAV details and status are as
    before. Redo removes again (re-checked) and keeps the new snapshot.
  - The entry names its kit, so Edit > Undo and Cmd+Z undo it with any kit
    open or none, and in a read-only kit (`carriesItsKit`), but not while
    a modal dialog, the Library check included, is open: close it first
    (#890). The stack is still cleared when another kit opens. The Library check, mounted
    beside the kit view, adds the entry with a `romper:add-undo-action`
    event; the kit is read again with `romper:refresh-samples`, now also
    for a kit that isn't open.
  - Offered in the Library check for a kit under "Sample files not found"
    with `missing > 0` (which excludes drives not connected), and in the
    editor's missing-files notice, counting the notice's rows not on a drive
    the check lists as not connected. The popover is inline, not portalled,
    so it stays inside the modal; it honors "Confirm destructive actions".
    One fix runs at a time in the dialog.

### Stage 6: find missing files and put them back

- `pick-search-folder`, `find-missing-files`, `restore-missing-file`,
  the results list and undo.
- **Acceptance:** finds a file moved to another folder; never overwrites;
  lists several matches for a choice; undo deletes only an unchanged copy
  or points the sample back.
- **As built (#823):**
  - Four channels, not three: `pick-search-folder`, `find-missing-files`,
    `cancel-find-missing-files` (a search runs in one call, so stopping it
    needs a call of its own, as `cancel-setup` does) and
    `restore-missing-file` (`restoreMissingFile(kitName, request)`, where
    the request is a restore or the undo of one, as `remove-missing-samples`
    carries its undo).
  - The rows searched for are the kit's rows recorded `missing` whose file
    `stillMissing` (stage 5's re-check) confirms is gone on a connected
    drive (D6). `pick-search-folder` shows the dialog with the first file's
    name ("Choose a folder to search for kick.wav") at the nearest folder
    above its old place that exists, grants the folder read-only
    (`pathAccess.grantRead`) and remembers it; `find-missing-files` searches
    only a folder remembered that way (Q-03), plus every store folder whose
    name is a kit name (`isValidKit`). The store root and `.romperdb` are
    never walked.
  - `MissingFileSearchService` (`missingFileSearch.ts`) walks with
    `fs.promises.readdir`, one operation at a time, each under the check's
    time limit; a drive that times out is skipped for the rest of the
    search and the result says `notResponding`. It skips names starting
    with `.`, links (never followed), and folders with a macOS package
    extension; it stops at a depth and an entry count
    (`missingFileSearchSettings`) and says `limit`. The store's kit
    folders don't count toward the entry count, because a full library
    alone would use it up. A cancel (or a newer search) aborts the operation in
    flight too, so a hung drive doesn't hold it up. A file whose name
    matches (case ignored) is `lstat`-ed; its header is read only when its
    size matches `source_size` (or that is unknown). A match also needs
    every `wav_*` field the row knows (channels, rate, depth, format tag)
    to be equal (D3). The files kept per sample are capped, matches first.
  - Results name a picked folder's files from its name ("Samples/Drums")
    and a store kit folder's from the kit ("B1/…"). One match is offered
    alone even when files with only the name were found; otherwise all are
    listed with folder, size and date.
  - `restore-missing-file` puts back only a file the search offered for
    that sample this session, and only while the row reads `missing` and
    `stillMissing` agrees. A sample whose old place is in the store
    (`isInStore`, resolved as `pathAccess` resolves paths; never
    `.romperdb`) gets a copy: `copyFile` with `COPYFILE_EXCL` to a hidden
    temporary name in the same folder, then `link` into place (fails if a
    file is there), then the temporary file is removed; where links aren't
    supported, `copyFile` with `COPYFILE_EXCL` straight to the old place. A
    missing kit folder is created, and undo removes it again if empty. The
    row is unchanged apart from its file check, so this works on a
    read-only kit and doesn't flag the kit modified. A sample outside the
    store is pointed at the found file (`repointSampleTx`), which flags the
    kit modified and, as any sample edit, is refused on a read-only kit:
    D5's exception is for removal only. The search result carries
    `kitEditable`, and a read-only kit isn't offered "Use this file"
    (decided on #823, 2026-11-07). Either way the file is checked and
    recorded at once, and the handler calls `recheckKit`.
  - Main keeps each copy it made (size, mtime, inode) in memory. Undo
    deletes a copy only if it is one of those and still the same; a copy
    that changed is left, and the renderer shows the approved message.
    Undo of a re-point points the sample back while it still points at the
    found file. The undo entry is `RESTORE_MISSING_FILE`, carrying its kit
    (`carriesItsKit`), added from the Library check like stage 5's; redo
    puts the same found file back again.
  - `restore-missing-file` is exclusive in `ipcActivity`;
    `find-missing-files` isn't (it only reads), but as any call in flight
    it holds the background pass.

### After stage 6: every kit's missing files in one search

Asked for on 2026-12-29: after moving a whole sample folder, repairing one
kit at a time and confirming each file is too many clicks.

- **Where:** "Find all missing files…" beside the Library check's "Sample
  files not found" heading, only when more than one kit has missing files.
- **Search:** `pick-search-folder` with a null kit asks for one folder, and
  `find-all-missing-files` runs stage 6's search once over every kit's
  missing rows (same roots, limits, cancel and Q-03 rule).
- **Clear matches:** main names at most one file per sample
  (`clearMatches` in `missingFileSearch.ts`). It is stricter than D3's
  match because nobody confirms it: the row's size must be known, the file
  must not be another sample's already, it must be the only match or the
  only one whose parent folders are most like the old ones, and two samples
  from different old places must not get the same file. Everything else is
  listed under its kit, as after that kit's own search.
- **Fix:** the renderer sends each clear match through
  `restore-missing-file`, so main checks every one again, and adds one undo
  entry (`RESTORE_MISSING_FILES`). An undo that fails partway keeps the
  files it couldn't undo, for another try.
- **Read-only kits** keep the 2026-11-07 decision: copying back works,
  pointing a sample elsewhere doesn't. Those files are listed with a line
  that says to switch the kit to Editable, in both searches.

### Separately: the Invalid Local Store dialog

[#813](https://github.com/peteb4ker/romper/issues/813) moved the dialog to
`validate-local-store-opens` (`validateLocalStoreAndDb`), so it no longer
checks samples. Once stage 3 replaced `ValidationResultsDialog`,
`validateLocalStoreAgainstDb` had no caller, and #862 deleted it.

## Decisions for the maintainer

| #   | Question                                                             | Recommendation                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Where does "search on disk" look?                                    | **Approved 2026-10-10:** The store's kit folders, plus one folder you pick each time, opened at the nearest existing folder above the file's old place. Never the whole home folder.                           |
| D2  | "Copy back into place" for a sample whose file was outside the store | **Approved 2026-10-10:** Point the sample at the file found, without copying. Copy only when the old place is inside the store. (Copying outside the store changes Q-03.)                                      |
| D3  | What counts as a match?                                              | **Approved 2026-10-10:** Same name (case ignored) + same size + same header is a match; same name only is a possible match you confirm. No content hash. Several matches: you choose.                          |
| D4  | Which folder findings are reported?                                  | **Approved 2026-10-10:** Untracked WAVs in read-only kits only; a read-only kit with no folder; not folders with no kit (deleting an imported kit leaves its folder), or only as a line in the details dialog. |
| D5  | Remove missing samples from a read-only kit?                         | **Approved 2026-10-10:** Allow it as a named exception for this fix only (re-checked, undoable). Alternative: offer "make editable" first.                                                                     |
| D6  | A file on a drive that isn't connected                               | **Approved 2026-10-10:** Report it as "drive not connected", not as missing; never offer to remove it.                                                                                                         |
| D7  | Triggers and throttle                                                | **Approved 2026-10-10:** Startup after the grid loads; store change; focus if the last pass ended over ten minutes ago. No timer, no watcher.                                                                  |
| D8  | What is "the notice"?                                                | **Approved 2026-10-10:** A status bar item while problems exist, opening a details dialog, plus one message when a pass finds something new.                                                                   |
| D9  | Changed files                                                        | **Approved 2026-10-10:** Refresh their details silently, as #810 does; show nothing unless one becomes unreadable.                                                                                             |
| D10 | The promised "Validate Store" button (UC-05)                         | **Approved 2026-10-10:** Don't build an on-demand button; the automatic check replaces it. Optionally a "Check again" in the details dialog.                                                                   |
| D11 | The badge's look                                                     | **Approved 2026-10-10:** A warning-colored icon distinct from the quarantine octagon (for example Phosphor's `FileX`), one per card.                                                                           |

## Wording

**Approved on #824 (2026-10-30), as written.**

- Badge, missing files: "2 sample files not found"
- Badge, untracked files: "3 files in this kit's folder aren't in the kit. Scan the kit to add them."
- Badge, both: "2 sample files not found; 3 files in the folder aren't in the kit"
- Kit with no folder: "A3's folder is missing from your library."
- Drive not connected: "The drive "Samples SSD" isn't connected, so 14 samples in 3 kits weren't checked."
- Drive not responding: "The drive "Samples SSD" didn't respond, so some samples weren't checked."
- Status bar item: "3 kits need attention"
- One-time message: "Romper found missing sample files in 3 kits. Open the list from the status bar."
- Details dialog title: "Library check"
- Fix buttons: "Scan kit", "Remove missing samples", "Find missing files…"
- Remove popover: "Remove 2 missing samples from A3? You can undo this." (extended on #822, below)
- Search: "Choose a folder to search for kick.wav"; results "Found kick.wav in Samples/Drums." / "Found 2 files named kick.wav. Choose one." / "No copy of kick.wav found in Samples."
- Restore buttons: "Copy back" (store samples), "Use this file" (samples outside the store, if D2 says so)
- Undo of a copy whose file changed: "kick.wav has changed since Romper copied it, so it wasn't removed."

**Approved on #824 (2026-10-31):**

- Singular forms: "1 sample file not found", "1 kit needs attention", "Romper found missing sample files in 1 kit.", "1 file in this kit's folder isn't in the kit. Scan the kit to add it.", "1 sample in 1 kit wasn't checked."
- Details dialog headings: "Sample files not found", "Files not in the kit"
- Details dialog with nothing to list: "No problems found."
- Status bar item when the only problems are drives: "Drive not connected", or "Drive not responding" when no drive is disconnected and one didn't respond. When kits need attention, the kit count shows instead.
- The one-time message is for missing sample files only; untracked files and missing folders show only by the badge and the status bar.

**Approved on #823 (2026-11-07):**

- The folder dialog for several missing files: "Choose a folder to search for 3 missing files"
- One file found with only the missing file's name (D3's possible match): "Found a file named kick.wav in Samples/Old, but its size or format is different."
- A possible match in a list of choices: "Different size or format"
- A search that reached its limit: "Samples has too many files to search them all. Choose a folder inside it."
- A drive that didn't respond during a search: "A drive didn't respond, so some folders weren't searched."
- Undo names: "Copy back kick.wav" and "Use this file for kick.wav" (so "Couldn't undo: copy back kick.wav. Check the kit, then try again.")
- Each choice's details: its folder and name, size in kB and date, in the user's locale.
- "Cancel" stops a search; other failures show the main process's error text, as in stages 4 and 5.
- "Use this file" isn't offered in a read-only kit (main refuses it there too: D5's exception stays removal-only). Files found in the store's kit folders are named from the kit ("B1/2_snare.wav").

**Approved on #822 (2026-11-06):**

- Remove popover, with what the next write does: "Remove 2 missing samples from A3? You can undo this. Your next write also removes them from the card." Singular: "Remove 1 missing sample from A3? You can undo this. Your next write also removes it from the card."
- Undo that fails: "Couldn't undo: remove 2 missing samples from A3. Check the kit, then try again." (the app's existing undo-failure pattern)

## Risks

- **A hung or slow drive** stalls fs work for the whole app if the check
  floods the thread pool. Mitigation: one operation at a time, a time
  limit, skip the volume for the pass, pause during writes.
- **A drive that isn't connected** makes every sample on it look missing,
  inviting a mass removal. Mitigation: D6.
- **First pass on an older library** reads every header once (statuses
  are null). Mitigation: it's spread over the steps, yields, and sends no
  pushes for null to readable.
- **iCloud files only in the cloud:** a header read downloads them.
  Mitigation: headers are read only for files that changed or were never
  read; the search never walks iCloud Drive unless you pick it.
- **Races with edits** recording a stale status. Mitigation: the update
  compares the path; the open kit is skipped.
- **Noise** from expected states (editable kits' folders, deleted kits'
  folders). Mitigation: D4.
- **Writing into the store** (copy back) adds a second kind of file
  Romper writes there. Mitigation: no overwrite, temp name then link, only
  under a missing sample's old path, undo checks the file is unchanged;
  the domain model's invariant is updated in stage 6.

## Not covered

- The card, `_save`, and write-time checks (the write already reports
  missing and unreadable files; [`rample-save-integration.md`](rample-save-integration.md)).
- Checking the database's own integrity (SQLite `integrity_check`) or
  schema, which `validateLocalStoreAndDb` and the migrations cover.
- Bank name files in the store (`banks.artist` owns bank names, #567).
- Relinking a sample by hand to any file you choose (#769 listed it; the maintainer
  didn't pick it), beyond what D2 decides.

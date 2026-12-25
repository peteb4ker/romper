<!--
layout: default
title: Romper Architecture
-->

# Romper Architecture

Which place owns each concept (bank, kit, voice, sample, setting, the
card, undo, the IPC contract), every copy of it and where they disagree is
in [domain-model.md](domain-model.md).

## Layout

| Path                | What lives there                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `app/renderer/`     | React UI: `views/`, `components/`, hooks in `components/hooks/<domain>/`, `styles/`                          |
| `electron/main/`    | Main process: IPC handlers, database (`db/`), services (`services/`), format conversion                      |
| `electron/preload/` | The `contextBridge` bridge between renderer and main                                                         |
| `shared/`           | Types, the Drizzle schema (`shared/db/schema.ts`), the IPC contract (`shared/electronApi.ts`), error helpers |
| `tests/`            | `integration/`, `e2e/`, shared `mocks/`, `factories/`, `fixtures/`                                           |

Imports use the `@romper/app/*`, `@romper/electron/*` and `@romper/shared/*`
aliases. Dependency direction: `electron/main` imports only from `shared`,
and `shared` imports from nothing else in the repo.

## Process split and IPC

- **Main** owns the database, the file system, format conversion, and SD
  card sync.
- **Renderer** owns the UI and audio playback (Web Audio).
- **Preload** exposes three globals via `contextBridge`:
  `electronAPI` (the IPC surface), `electronFileAPI` (file-drop helpers), and
  `romperEnv` (environment flags). Renderer code reaches them through
  `globalThis.electronAPI`.

### IPC contracts

`shared/electronApi.ts` is the single contract for the bridge (#472). It
binds every side at compile time:

- **The bridge.** `ElectronAPI` is `electronAPI`'s type; `ElectronFileAPI`
  and `RomperEnv` type the other two globals. The preload implements each
  with `satisfies`, and the renderer's global declarations import the same
  types.
- **The channels.** `shared/ipcChannels.ts` maps each `invoke` channel to
  the arguments it carries and what main resolves with. Most entries are
  `Call<"method">`, a method's own parameters and result, so a channel can't
  drift from the method it serves. `IpcEvents` does the same for what main
  sends the renderer (`sync-progress`, `archive-progress`, `archive-error`,
  `local-store-database-missing`, `store-check-updated`).
- **Main.** Every handler is registered with `handle(channel, handler)` from
  `electron/main/ipcHandle.ts`, and the events in `IpcEvents` are sent with
  `sendEvent` (the menu's events carry nothing and are sent directly). A
  handler whose arguments or result differ from the channel's entry fails
  typecheck. A handler may take wider argument types (`unknown`) to
  validate them itself. Handlers live in `electron/main/ipcHandlers.ts`,
  `dbIpcHandlers.ts`, and `electron/main/db/*IpcHandlers.ts`.
- **Preload.** It calls `invoke(channel, ...args)` and `listen(event, cb)`,
  typed by the same map, rather than `ipcRenderer` directly.
- **Tests.** The renderer tests' default mock
  (`tests/mocks/electron/electronAPI.ts`) is checked with
  `satisfies ElectronAPI`, each member a `vi.fn` typed by its method.
  `tests/unit/ipcContract.test.ts` pins the type-level rules.
  `tests/unit/ipcChannelParity.test.ts` checks what types can't: that every
  channel in the map is registered in main and invoked by the preload, and
  that main never calls `ipcMain.handle` directly.

Types that cross the bridge live in `shared/`, never in main: main imports
`SyncProgress`, `SyncChangeSummary` and the other sync types from the
contract. The renderer's write panel extends `SyncProgress` with the states
only it sets (`SyncProgressState`).

A call whose contract returns a result reports a failure the caller can
act on in that result (`success: false` with `error`, or its own field such
as `isValid` or `writable`) rather than rejecting; a rejection reaches the
renderer wrapped in Electron's "Error invoking remote method" text. Calls
whose result is `void` (`setSetting`, `closeApp`) reject.

Database operations return `DbResult<T>` (`{ success, data?, error? }`);
`shared/errorUtils.ts` has `getErrorMessage`, which turns a caught error
into the `error` text.

### The renderer is untrusted

Main treats every IPC argument as hostile. Code for this lives
in `electron/main/security/`, `navigationPolicy.ts` and `appProtocol.ts`.

- **Its own origin** (`appProtocol.ts`, GHSA-378q-8jmr-34x8). The built
  renderer is served from `app://romper/index.html`, never from a `file://`
  URL: a `file://` page can read any local file the user can (with `fetch`,
  XHR, images, iframes, workers and `import()`), around every check below.
  `app` is registered as a standard, secure scheme that supports `fetch`
  (`registerAppSchemePrivileges`, when the main module loads, before the
  app is ready), and its handler serves only regular files inside
  `dist/renderer` for the host `romper`: the path is decoded segment by
  segment, encoded separators and `..` are refused, and the resolved path,
  links followed, must stay inside the folder; anything else is a 404. So
  the page's origin is `app://romper`, the Content-Security-Policy's
  `'self'` (`hardenProductionCsp` in `vite.config.ts`) means that origin
  alone, and `file:` URLs are another origin the page can't read. Packaged
  builds also turn off the `GrantFileProtocolExtraPrivileges` fuse
  (`forge.config.cjs`), so a `file://` page would get no more than a
  browser gives it. Development still loads the Vite dev server.
  `tests/e2e/renderer-local-files.e2e.test.ts` tries each way of reading a
  local file from the page, and the release's packaged-app smoke test
  (`scripts/smoke-packaged-app.mjs`) checks the packaged window is on
  `app://romper`, drawn, and can't read one.
- **Navigation** (`navigationPolicy.ts`). The window may navigate
  only to its own page (`isAllowedAppNavigation`): the Vite origin in dev,
  otherwise exactly `app://romper/index.html`, with any hash route or query.
  A `file:` URL never qualifies. Popups are always denied and `<webview>` is
  refused.
- **Links out** (`isAllowedExternalUrl`, GHSA-378q-8jmr-34x8). A popup, a
  navigation away from the app and the `open-external` channel open the
  user's browser only for a link Romper makes: https on the default port,
  no credentials, on a host in `EXTERNAL_LINK_ALLOWLIST` at or under its
  path (`github.com/peteb4ker/romper`, `peteb4ker.github.io/romper`,
  `squarp.net/rample`, `opensource.org/licenses`). Anything else is logged
  (`[Security] Refused to open`) and dropped, so script in the renderer
  can't send data out in a URL. A new link needs an entry; a unit test
  checks every `href` and `openExternal` link in the source is on the list.
- **Sender check** (`ipcSender.ts`). Before any handler is registered,
  `index.ts` wraps `ipcMain.handle` so every handler first checks
  `event.senderFrame`: it must be the top-level frame showing the app's own
  page (the same `isAllowedAppNavigation` test the navigation guard uses).
  Anything else, a `file:` page included, throws before the handler runs.
  New handlers get this for free; don't register them before
  `registerAllIpcHandlers`.
- **Permissions** (`permissions.ts`). The page gets none: every request for
  the microphone, camera, location, notifications and the like is refused
  (#907). A feature that needs one allows just that one there.
- **Spellchecker** (`spellchecker.ts`). Off, and with no languages set before
  the window opens: on Windows and Linux Chromium would otherwise download a
  dictionary from Google at startup, which `PRIVACY.md` rules out.
- **Path authorization** (`pathAccess.ts`). A channel that takes a filesystem
  path checks it with `checkPathAccess(p, { write })` (or
  `pathAccess.assertAllowed`) before touching the disk. The path is resolved
  (`..` removed, symlinks resolved through the nearest existing ancestor,
  dangling links refused) and must sit inside a root:
  - read and write: the local store (`ROMPER_LOCAL_PATH`, then settings), the
    SD card (`ROMPER_SDCARD_PATH`, then settings), `~/Documents/romper` (the
    wizard default), and any folder the user picked in one of main's folder
    dialogs this session;
  - read only: files the user dropped this session (the preload reports the
    path `webUtils.getPathForFile` returns, over `register-dropped-file`).
  - `write-settings` checks `localStorePath` and `sdCardPath`, so the
    renderer can't grant itself a root. It takes only the settings this
    version knows (`isKnownSettingKey` in `settingsFile.ts`); keys a newer
    version saved are kept as loaded. Main holds the settings in an object
    with no prototype (`createSettings`), and never loads or saves
    `__proto__`, `constructor` or `prototype`, so no path setting can be
    inherited.
  - `show-item-in-folder` checks the path as a sample source
    (`checkSampleSourceAccess`) and reveals nothing, with a console warning,
    when it is refused.
  - The prompt for a typed local store folder (`requestLocalStoreAccess`)
    shows and grants the canonical path, never the text as typed.

  The check is asynchronous (`fs.promises`) and runs under the card
  watchdog (`withCardWatchdog`), so a path on a card whose driver stopped
  responding is refused with the card-not-responding message instead of
  blocking the main process (#714). Await it. The setup wizard's channels
  use `checkSetupPathAccess` / `checkSetupDatabaseDirAccess`, which give
  setup's version of the message (#724).

- **Typed wizard targets** (`localStoreAccessPrompt.ts`). A target folder the
  user typed rather than picked needs their OK in a native prompt shown by
  main (`requestLocalStoreAccess`). The filesystem root and the home folder
  (and anything above it) are refused. E2E tests answer the prompt with
  `tests/utils/e2e-dialogs.ts`.
- **Sample sources** (`sampleSourceAccess.ts`). Samples are referenced from
  wherever the user dragged them, so reading one file
  (`validateSampleFormat`, the path given to `addSampleToSlot`) is also
  allowed when the store's database already references it, or referenced
  it before an edit this session (so undo can put a sample back).
- The factory-samples archive URL is fixed in main
  (`getFactorySamplesArchiveUrl`, overridable only by the
  `ROMPER_SQUARP_ARCHIVE_URL` launch environment). Wizard database channels
  (`createRomperDb`, `setupImportKit`) still name the new store's `.romperdb`
  folder because it isn't configured yet; main requires it to be a
  `.romperdb` folder inside a writable root, and imports kits only into a
  store this setup created, from folders named like kits (A0-Z99). Other
  database channels derive the path from the configured store.
- Setup imports each kit in main (`LocalStoreSetupService.importSetupKit`)
  with the same merge a rescan uses (`mergeKitScan`): up to 12
  samples per voice in card order, WAV metadata, and voice names inferred
  from file names, in one transaction per kit. The renderer only drives the
  steps and shows progress and the "samples left out" notice.
- Setup can be cancelled. `cancel-setup` aborts main's setup signal,
  which stops the archive download or extraction in progress, and the wizard
  stops before its next step or kit. Main records the top-level entries
  setup writes into the target (`trackCreatedEntries`, around extraction and
  each SD-card kit copy); cleanup after a cancelled or failed setup, or on
  quit, removes only those and moves the database aside, so the same folder
  can be set up again. Entries that were there before are never touched.
- Until the library is finished, its folder also holds a record of those
  entries (`.romper-setup.json`, `setupRecord.ts`), written before each is
  made, so a setup that was killed isn't opened as a whole library. Setting
  up in that folder again removes what the record names first. Closing the
  window during setup asks, then waits for the copy to stop before cleaning
  up (`setupQuitGuard.ts`).

## Data

- SQLite at `<local store>/.romperdb/romper.sqlite`, accessed through Drizzle
  on the **synchronous** better-sqlite3 driver. Queries end in `.all()`,
  `.get()`, `.run()` or `.values()`; there is no `await` on the database.
- Tables: `banks`, `kits`, `voices` (4 per kit), `samples` (up to 12 per
  voice). Kits are keyed by their human-readable name (`A0`, `B12`), which
  other tables use as the foreign key. Slots are 0-based in the database.
  Details: [romper-db.md](romper-db.md).
- Migrations live in `electron/main/db/migrations/` (drizzle-kit). An
  upgrade runs in one transaction after saving a copy of the database;
  see [romper-db.md](romper-db.md#migrations-and-upgrades).
- **One connection per store**. The first operation on a store opens
  it in WAL mode, applies pending migrations and keeps the connection
  (`db/utils/dbConnections.ts` holds them). It's closed when the local store
  setting changes, before setup cleanup moves a failed store aside, before
  a database file is deleted, and on `will-quit`, which also checkpoints the
  write-ahead log into the file. Windows can't delete or rename an open
  database, so anything that does must call `closeDbConnection` first.
  Integration tests don't need to: the shared teardown closes every
  connection when each test ends, before the test's own cleanup deletes
  its temp store (see [Testing](#testing)).
  Only one Romper runs per user-data folder (`requestSingleInstanceLock` in
  `index.ts`, #898), but `busy_timeout` stays: `npm run dev` beside the
  installed app, or a tool, can hold the write lock.
- **A unit of work per change**. `withDb(dbDir, fn)` runs reads and
  single statements; `withDbTransaction(dbDir, fn)` runs `fn` as one
  transaction (`BEGIN IMMEDIATE`) and is reentrant: called inside another,
  it becomes a savepoint. Multi-step writes are `fooTx(db, …)` cores that
  take the handle (`RomperDb`) and throw on failure, so an operation
  composes them in one `withDbTransaction`: a kit with its voices, a delete
  with its reindex, every sample edit with the kit's modified flag, a setup
  import with its scan merge. A move between kits moves the row itself, so
  gain and WAV metadata go with it. Undo keeps the full rows of
  the voices an edit touches (`VoiceSnapshot` in `shared/undoTypes.ts`)
  and puts them back with one `restoreVoicesTx` call. An add
  stores the WAV header its validation read.
- better-sqlite3 ships N-API prebuilds (`prebuilds/<platform>-<arch>.node`)
  that load in both Node and Electron, so nothing is rebuilt at install
  (Forge's `rebuildConfig` rebuilds no modules). Its npm package carries
  every platform's prebuild; Forge's `packageAfterPrune` hook
  (`scripts/prune-sqlite-prebuilds.cjs`) keeps only the target's, which is
  the one `lib/binding.js` loads (#694). Integration tests run
  inside Electron as Node (`ELECTRON_RUN_AS_NODE`, via
  `electron/run-vitest-in-electron.cjs`), so they use the Node that ships
  with Electron.

Pass database shapes (e.g. `KitWithRelations`) down the component tree as
they are, and derive display data where it's consumed (e.g.
`extractVoiceNames` in `KitGridItem`), rather than reshaping them up front.

## Local store and samples

Setup creates a local store from an SD card, the Squarp factory samples, or
an empty folder. Romper never changes the sample files in that baseline; apart
from its database in `.romperdb/`, the only files it writes there are the
bank name `.rtf` files and copies of missing samples that you ask it to put
back (**Find missing files…**).

Two things keep the store's files and its database in step:

- **The background check** (`services/storeCheckService.ts`) looks at every
  kit's sample files while the app is quiet, once the kit grid has loaded and
  again when the window gains focus after a while. It records what it finds
  in `samples.source_status` and tells the renderer
  (`store-check-updated`), which marks the kits and shows a notice. It works
  on one kit at a time and waits for IPC calls to finish. The spec is
  [store-check.md](store-check.md).
- **A moved library** (`services/movedStoreService.ts`). Samples imported at
  setup are stored with absolute paths into the library's own kit folders, so
  moving or renaming the library would lose them all. When a library opens,
  samples whose old path is gone and whose file is at the same place in the
  library's new folder are pointed there. No kit is marked modified.

Samples the user adds are **referenced, not copied**: the database stores the
file's absolute `source_path`. Preview plays from that path; conversion and
copying happen only at sync time. Sync validation checks that each
referenced file exists and is one Romper can read; samples that fail are
listed in the write summary, and nothing is written until the user agrees
to skip them.

## Kits

- Kit flags: `editable` (on for kits the user creates or duplicates, off
  for kits imported at setup), `locked` (scan and kit delete respect it,
  but nothing in the UI sets it), `is_favorite`, and
  `modified_since_sync`.
- Each kit stores two step-sequencer patterns, A and B (`step_pattern` and
  `step_pattern_b`, JSON), the order they play in (`sequence_order`), `bpm`
  and `swing`. See [step-grid.md](step-grid.md).
- The sequencer slicer adds per-step slice data (`slice_steps` and `slice_steps_b`, JSON, in
  ticks of 384 per sample so the kit-wide `slicer_division` can change
  without losing data) and per-voice `slice_*` settings. See
  [step-sequencer-slicer.md](step-sequencer-slicer.md).
- Undo/redo is renderer state (`hooks/shared/useUndoRedoState.ts`); it is not
  persisted.
- **Scanning merges, it never rebuilds** (`mergeKitScan` in
  `db/operations/kitScanOperations.ts`, one transaction per kit). Existing
  sample rows keep their slot, voice, gain and `source_path`; a row whose
  file is gone is reported as missing, not deleted. Unreferenced
  voice-prefixed WAVs in `<store>/<kit>/` are added to **non-editable** kits
  only, in the lowest free slot, never past 12 per voice. Editable kits own
  their sample list, so new folder files are reported but not added (adding
  them would undo in-app deletions). Locked kits are not touched. Voice
  names are inferred only for voices without one. "Scan All" asks for
  confirmation first.
- User-facing messages go through `MessageDisplayContext`: components call
  `useMessageApi()`. `useMessageDisplay()` creates the message state and is
  called once, in `main.tsx`; a second call makes a separate store that
  nothing renders.

## Playback

- **Voices are monophonic (voice choke).** Triggering a sample stops any other
  sample playing on the same voice. `claimVoice` in `voiceChoke.ts` enforces
  it at the audio layer for every sound; `handlePlay` in `useKitPlayback.ts`
  also chokes the samples it started, through per-slot playback state that
  kit reloads don't reset (#497). This is Romper's design; the Rample manual doesn't describe a choke, so
  whether the module does the same is unverified on hardware.
- **Every sound has its own envelope** (`startSound` in `sampleSound.ts`).
  A sound that's cut off (a choke, a stop button, the sequencer's Stop)
  fades over 2 ms, so it doesn't click (#909); one that plays to its end
  isn't changed. The earliest stop wins. The sequencer's Stop calls
  `silenceAllVoices` (`voiceChoke.ts`), which also ends sounds scheduled
  but not started, and ones waiting for a choke that's still to come (#908).
- A preview plays at its voice's current level (#895): `KitStepSequencer`,
  which owns the levels, reports them to `useKitPlayback`. A level change
  applies from the next sound.
- Each slot's playback (play and stop triggers, playing, options, volume)
  lives in a store keyed by slot (`slotPlaybackStore.ts`), held by
  `useKitPlayback`. Each slot subscribes to its own entry, so a trigger
  re-renders only the slots it plays or stops, not the editor, the other
  slots or the sequencer (#482).
- Kit samples are loaded over IPC by kit / voice / slot
  (`getSampleAudioBuffer`) and played through an `AudioBufferSourceNode` into
  a `GainNode`. All slots share one `AudioContext`
  (`utils/sharedAudioContext.ts`) and never close it; each slot
  disconnects its own gain and meter nodes when its sample changes or it
  unmounts. The renderer can't read a sample file by path: buffers come
  from main by kit / voice / slot. Channels that take a sample's path
  (`validateSampleFormat`, add) are scoped by main; see "The
  renderer is untrusted".
- Decoded samples are cached in the renderer (`utils/sampleAudioCache.ts`,
  #478), shared by the slot waveforms and the slice strip, so a sample
  decodes once and a kit you come back to isn't read again. Every load still
  asks main for the slot, offering the version of the file the cache holds
  (path, size, modification time and inode). Main looks up the one slot's
  row, checks the file through an open handle, and reads and sends it only
  when the version differs: a new file in the slot or an edited one is
  always loaded, never served from the cache. The cache evicts the least
  recently used buffers past a fixed size (`SAMPLE_AUDIO_CACHE_BYTES`).
- A slot's waveform (`waveformDrawing.ts`) draws the sample's envelope once
  per sample and voice color into an offscreen canvas. While it plays, each
  animation frame copies that and draws the playhead straight to the
  canvas, without a React render or a computed-style read (#461).
- Playback follows the voice's stereo setting, as the write does (#569). A
  voice that isn't in a stereo pair once the write's automatic links are
  made (`planKitStereo(...).links`) plays a sample with more than one
  channel mixed down to mono: the channel average, as `wavConversion.ts`
  writes it (`bufferForVoice` in `monoMixdown.ts`, once per load or link
  change). The meters show what plays, and are rebuilt when that changes.
- Each voice picks a sample by `sample_mode`: `first`, `random`,
  `round-robin` or `velocity` (by the step's strength). A voice in slice mode then plays only a region of that
  sample (`PlayOptions.region`, offset + duration with ~2 ms anti-click
  fades).
- Sequencer timing: the step worker times each step from the start (no
  `setInterval` drift) and posts it `LOOKAHEAD_MS` early with its ideal
  time. `sequencerEngine.ts` schedules its sounds at once
  (`PlayOptions.startAt`), outside React, so a main-thread stall shorter
  than the lookahead can't move or drop one (#900); see
  [Sequencer beats](sequencer-beats.md). `audioClock.ts` maps the time to
  the shared `AudioContext`'s clock. Chokes and retriggers stop the old
  sound at the new one's start, so scheduling never opens a gap.
  Clicked previews play immediately. A tempo change while playing sends the
  worker `SET_TEMPO`, not `START`: the clock re-bases on the last step's
  ideal time, so the step in progress ends one new step length after it
  began (at once, if that is already past) and later steps use the new
  length. The step, cycle count and round-robin position carry on. Play
  and stop are the only messages that restart the clock.
- **The preview on a kit's card** (`kitPreview.ts`) runs the same engine and
  clock on the kit's saved beat, without opening the kit. It loads the samples
  the beat can play and loops until it's stopped.
- **The LED matrix** in the header (`led-matrix/`) shows what Romper is doing.
  The kit editor, the sequencer, the card preview, the card write and the kit
  search each report to `ledDisplay.ts`, and the matrix reads it on every
  frame. That's module state, not React state, so a sequencer step doesn't
  render the header.

## Stereo

Stereo is a **voice** setting (`voices.stereo_mode`), not a sample property.
That's Romper's design, chosen to stop phantom samples; the Rample manual
says only "A stereo sample will fill 2 mono voices." and "All layers must be
of the same type (mono OR stereo) in a voice." A stereo voice pairs with
the next voice. Never infer stereo from a file's
channel count, and never copy samples to the adjacent voice because a file
is stereo; doing so created phantom samples that couldn't be deleted.
Samples carry no stereo flag (migration `0013` dropped `samples.is_stereo`). Unlinking
only clears `stereo_mode`, and main refuses samples on the right-hand voice
of a linked pair (`validateVoiceNotLinkedPartner`). When a sync is planned, `syncMonoAnnotation.ts` marks files with
more than one channel (read from the file's header) on voices that aren't
linked for downmixing (channel average, in `wavConversion.ts`), so the
summary shows the conversion too; that never changes the voice's
setting.

The "Final stereo rules v2" on #537 (in the Stereo section of
[domain-model.md](domain-model.md#stereo)) decide the rest, all through
`shared/stereoLinkRules.ts`: `planKitStereo` gives a kit's automatic links,
mixdowns and quarantine problems, and `checkStereoLink` says when a voice
can be linked by hand (main's `updateVoiceStereoMode` refuses any other
link, #541). Setup (`mergeKitScanTx` with `linkStereoVoices`) and the write
(`planWriteStereo` in `syncStereoPlan.ts`, then
`linkVoicesAutomaticallyTx`) make the automatic links; the write records
its links only once every file is written, with the synced flags in one
transaction, so a cancelled or failed write leaves none. A scan only
reports. The write leaves a quarantined kit's files out and keeps its card
folder (`CardContents.keepKits`), and lists links, mixdowns and quarantine
in its summary (`SyncChangeSummary.stereo`). The user's own choice is
`voices.stereo_choice`, set by linking, unlinking and a drop's **Link** or
**Keep mono** (a `ModalDialog` in `KitVoicePanels`, through
`useExternalDragHandlers`' `stereoDrop`). The voice panels note a mixed-down
voice, label an automatic pair and a mono sample in a pair, and show the
quarantine notice.

## Sync to SD card

`syncService.ts` orchestrates. Each sample is converted if needed
(`formatConverter.ts`) and written directly into its kit folder, named
`<voice>-<slot> <name>.wav` (`A0/1-01 KICK.wav`). That is the layout the
Rample firmware and Squarp's factory kits use: the first character is the
voice, and the zero-padded slot keeps the layer order. The naming and
voice-parsing rules live in `shared/rampleCardLayout.ts`, which sync, the
setup wizard's import and rescan share; the spec is
[sd-card-layout.md](sd-card-layout.md).

A sample at another rate goes through a windowed-sinc filter
(`resample.ts`), which removes what 44.1 kHz can't hold instead of folding
it back as aliasing (#904). Reducing to 16-bit rounds to the nearest step
without dither, so the same file always converts to the same bytes.

A file that hasn't changed since the last write is left alone without
being read (`cardFileRecords.ts`). The store records, for each file on the
card, its size and modification time, the sample it was made from with that
file's size and time, and how it was made (copied, or converted with which
settings and which `CONVERSION_VERSION`). All of it has to match. The
records are a cache kept in the store, never on the card: a file without a
matching one, as on another card, is compared as below. The write panel's
**Check every file on the card** compares them all, which finds a card file
that went bad without its size or time changing.

A file the card already holds byte for byte isn't written again (#650,
`cardFileMatch.ts`). A copied sample is compared with its card file
(size first, then contents); a converted one is encoded in memory and
compared before it's written. An SD card reads far faster than it
writes, and each write costs a FAT update and, now and then, a stall
while the card flushes, so writing an unchanged store again takes
seconds rather than minutes. A failed read of the card copy counts as a
mismatch, so the file is written as before.

A sample is never written straight to its own name (#882,
`cardFileWrite.writeCardFileAtomically`). The copy or the encoded
conversion goes to a temporary file in the kit folder,
`romper-<8 hex digits>.tmp`, and is renamed over the sample's name only
once it's complete. A write that stops partway (the card is pulled, fills
up or stops responding) leaves the sample's name holding the copy an
earlier write put there, or nothing, never a cut-off WAV. The temporary
name can't be a sample's (`<voice>-<slot> <name>.wav`), doesn't end in
`.wav`, and is random, so a write the card watchdog gave up on can't
collide with the next. A failed write removes its temporary file where the
card allows (under the watchdog); one left behind isn't one of the kit's
samples, so the next write removes it with the other stale entries. A
rename replaces the old file on macOS (checked on FAT32 and exFAT
volumes), Linux and Windows; if Windows refuses because something holds
the old file, the old file is moved aside, the new one renamed in, and the
old one removed only then, or put back if the new one can't take its
name. The complete file is flushed (`fsync`) before it's renamed, bank name
files are flushed too, and after the removals the folders that changed are
flushed, all before the write is recorded and says it's complete (#896).
A flush that fails fails the write; a file system that doesn't support it
is accepted. Windows can't flush a folder, so there only the files are.
Node's `fsync` is `F_FULLFSYNC` on macOS. How much time this adds on a
real card hasn't been measured. On macOS the temporary file's `._` AppleDouble file moves with the
rename, and both it and the sample's are removed. The byte-for-byte check
above compares with the sample's own name, before anything is written.

The card mirrors the store. Once every file is written (and only if the
sync wasn't cancelled), sync deletes the Rample content the store no
longer has: kit folders, anything inside a kit folder that isn't one of
its samples, and bank name files (`sdCardSafety.findStaleCardEntries`).
The write summary lists the same entries first, and the panel sends that
list back with the write (`SyncOptions.reviewedRemovals`, #884). If the
card has anything else to remove, main writes nothing and returns
`CARD_CHANGED_MESSAGE`, and the panel makes a new summary; anything that
turns up during the write stays. Leaving the list out means nothing was
reviewed.

Three more checks run before anything is written. A folder that volumes
are mounted in is refused (`validateSdCardTarget`, #897). A folder with
other things in it and no sign of a Rample card needs
`SyncOptions.confirmedTarget` (`needsTargetConfirmation`). And no card
file that a sample's `source_path` resolves to is removed or replaced
(#885): `planSampleFiles` lists that sample, and any sample whose file
would replace it, as one that can't be written, and
`CardContents.sourceFiles` keeps the file and its folder off the removal
list.

Sync never touches the device's `_save/` folder or anything else on the
card. The folder is named in the code (`rampleCardLayout.DEVICE_SAVE_FOLDER`, #787), not only left
out by the kit and bank patterns: `findStaleCardEntries` skips it,
`removeCardEntries` refuses any entry at or under it (or the card itself)
whatever list it's given, and `processAllFiles` refuses a write whose
files would land in it (`sdCardSafety.reachesDeviceSaveFolder`).

Before the write changes anything on the card, it keeps a copy of
`_save/` in the store (#786, stage 2;
`electron/main/rample/rampleSaveBackup.ts`): every regular file directly
in it, byte for byte, into
`.romperdb/rample-save/<date-time>-write/`. Setup from a card does the
same into `<date-time>-setup/`, after creating the database and before
importing kits (`setup-backup-rample-save`). The card is only read, with
`fs.promises` and each operation under the watchdog. Links and folders
are listed as skipped and never followed; a file bigger than a save file
can be (the reader's 64 KiB), more than 4096 files or 8 MiB in all is
skipped too. The copy is written to a `.partial` folder and renamed into
place, so a failed copy leaves nothing. A copy that fails (a damaged
folder, a store that can't be written) is logged and returned with the
outcome (`SyncOutcome.rampleSaveBackup`), and setup or the write carries
on and says so when it finishes (`shared/rampleSaveMessages.ts`); a card
without `_save/` has nothing to copy. A card that stops responding during
the copy stops the write before it changes anything, with
`CARD_NOT_RESPONDING_MESSAGE`, and stops setup with
`CARD_NOT_RESPONDING_SETUP_MESSAGE`, which then cleans up as after any
other failure. A card taken out during setup's copy stops setup too. The setup copy and the
newest ten write copies are kept (`RAMPLE_SAVE_WRITE_BACKUPS_KEPT`), and
the copy just made is never removed. Nothing restores a copy yet.

WAV headers are read by walking RIFF chunks (`wavHeader.ts`), so
`fmt ` and `data` can sit anywhere: Squarp's factory kits have `junk`
chunks, and other tools write `JUNK`, `bext` or `LIST` chunks and 18- or
40-byte `fmt ` chunks. Metadata, conversion and adding a sample all use
it. Conversion decodes and encodes samples in-repo (`wavCodec.ts`),
with the same scaling as node-wav, which it replaced, but rounding to the
nearest step when it encodes, so an unchanged sample comes back exactly. A file that isn't uncompressed PCM or float
is refused when added and listed in the write summary as a sample that
can't be written; float files and WAVE_FORMAT_EXTENSIBLE headers are
converted to plain 16-bit PCM. A file is never copied to the card
unconverted when its conversion fails.

Samples can also be AIFF, FLAC or MP3 (`shared/sampleFiles.ts`, by
extension). `sampleHeader.ts` reads each one's format from its header, and
the store records which it is in `wav_format_tag`, so planning a write
marks every file that isn't a WAV for conversion. `sampleDecoder.ts`
decodes them: AIFF in-repo, FLAC with `@wasm-audio-decoders/flac` and MP3
with `mpg123-decoder`, loaded only when a file needs them. A preview of one
is decoded in the same worker and reaches the renderer as a WAV, so you
hear what a write converts. A new version of a decoder that changes its
output needs a new `CONVERSION_VERSION` (`sampleFormats.test.ts` catches
it). Kit folders in the store and on the card hold only WAVs, so scans,
imports and the store check look only for those.

Sync doesn't block the main process: samples are converted in a
worker thread (`conversionWorker.ts`, through `conversionWorkerClient.ts`;
code run from source has no worker and converts inline), file I/O is
asynchronous and `syncFileOperations.processAllFiles` yields to the event
loop after every file, so progress events and `cancelKitSync` are handled while it runs.
Cancel stops after the file in progress and returns a `cancelled` outcome.
The write's job begins as soon as the write is requested
(`syncService.beginKitSync`, in the `startKitSync` handler before it
checks the card's path), not when its files are known, so Cancel works
from the start (#883): a cancel while main checks the card, plans the
write or copies the card's `_save` folder stops the write before its
first file, with nothing on the card changed, and returns the same
`cancelled` outcome. Planning isn't interrupted, and neither is the
`_save` copy, which finishes, so it never leaves a part copy behind. The
job for the files keeps a cancel from before them; the job ends however
the write returns, so a cancel can't carry over to the next write, and a
cancel with no write running does nothing.
Only one write runs at a time (#886). The write dialog is modal, but main
doesn't rely on it: `beginKitSync` returns the write it begins, or null
while another is in progress, and the handler then refuses the request
with `WRITE_IN_PROGRESS_MESSAGE` (`shared/cardMessages.ts`) before it
begins anything. `startKitSync` does the same for a caller that skips the
handler. A refused request leaves the running write, its job and its
Cancel alone, so an earlier plan can't remove what a later write put on
the card. The write that began is the only one that ends it
(`endKitSync`), in a `finally`, however it returns: complete, cancelled,
refused by the path check or the target check, failed, or stopped by the
card watchdog. The write summary (`generateSyncChangeSummary`) only reads
the store and the card, so it isn't refused; during a write it lists what
the card holds at that moment.
Removing what the store no longer has is asynchronous too, one entry at a
time with a yield between entries (#653, `sdCardSafety.removeCardEntries`):
a synchronous recursive delete of kit folders froze the window on a slow
card. Once every file is written, the write sends a `finalizing` progress
event, so the dialog leaves the last file's count, then `removing` events
with a count (`removal`, throttled like file progress) that the panel
shows as "Removing old kits… 3/40", and `finalizing` again while it
records the write; Cancel stops between
removals, and the next write removes the rest. The bank name files at the
card root are written and replaced with `fs.promises` too (#656,
`rtfFileService.writeAllBankRtfFiles`), and so is resolving the card's
path when the write checks its target (`validateSdCardTarget`). Each card
operation (resolving the card's path, a file written, a bank name file
written or removed, an entry removed) has a watchdog (`cardWatchdog.ts`,
60 s): a card whose driver stops responding fails the write with a
message saying so, instead of freezing the window or leaving the write
waiting. The pending operation can't be cancelled:
its thread pool thread returns only when the driver does, and until then
quitting may wait on it too. Setting up a local store from the card reads
it the same way (#724): listing its kit folders (`list-files-in-root`),
copying each kit (`archiveService.copyDirectory`), reading its bank name
files (`importSetupBankNames`) and the wizard's writable and disk space
checks use `fs.promises`, each operation under the watchdog, so setup
stops with setup's message (`CARD_NOT_RESPONDING_SETUP_MESSAGE` in
`shared/cardMessages.ts`, beside the write's) and cleans up what it made,
as after any other failure. A card taken out during setup stops it the same
way, with `CARD_REMOVED_SETUP_MESSAGE` (`cardSetupFailure` in
`sdCardSafety.ts` tells it from any other failed read).

On a FAT or exFAT card, macOS keeps extended attributes in an AppleDouble
file (`._<name>`) beside each file. It tags every file a downloaded app
creates with `com.apple.provenance`, which can't be removed, so every
sample written gets a `._` file whatever the copy method. The write
removes it as each file is written (`removeAppleDoubleCompanion`), and the
stale-entry check still lists any other `._` file in a kit folder. macOS's
own folders at the card root (`.fseventsd`, `.Spotlight-V100`, `.Trashes`)
aren't Rample content and are left alone.
Converting a file is synchronous CPU work, but short (about 0.1 s for a
3-minute stereo 24-bit file), so it runs in the main process.

Progress reaches the renderer at most every 50 ms:
`syncProgressManager` sends per-file progress on a leading-edge throttle
and holds the newest skipped update until the interval ends. The first
update, the last file's count, completion and errors go out at once.
In the renderer, progress lives in a small store (`syncProgressStore.ts`),
not React state, and only the write panel (`LiveSyncUpdateDialog`)
subscribes to it, so an update doesn't re-render the kit browser or the
grid behind the panel.

The main process is built for Node (`vite.main.config.ts`): Node
built-ins and every package in `dependencies` stay as imports and load
from Node and the packaged `node_modules` at runtime. So a package main
imports must be in `dependencies`, not `devDependencies`; the e2e
`main-bundle` test checks this, and that the bundle has no browser stubs
or `require` shims. Everything else, including the renderer's packages
(Vite bundles them), the build plugins and drizzle-kit, belongs in
`devDependencies`, which packaging prunes (#464).

The packaged app's folder (`resources/app`) is an allowlist
(`scripts/packaged-files.cjs`, Forge's `packagerConfig.ignore`): the build
output under `dist/electron` and `dist/renderer`, `package.json`, `LICENSE`
and the production `node_modules`, less hidden files and better-sqlite3's
C sources. The migrations and menu icons ship because the main build
copies them beside its bundle. A new file the app reads at runtime from
its own folder must be added there; the release's packaged-app smoke test
fails on a missing required file or an unexpected top-level entry.

## Testing

- **Unit** (jsdom): `__tests__/` next to the source. Shared mocks live in
  `tests/mocks/` and are wired up in `vitest.setup.ts`; tests override them
  with `vi.mocked(globalThis.electronAPI.someMethod)` (assigning
  `window.electronAPI` is a lint error in tests).
- **Integration** (Node inside Electron): `tests/integration/*.integration.test.ts`.
  They run on Vitest's default runner extended by
  `tests/integration/support/runner.ts`, which closes every store
  connection when a test's body ends, passed or failed, and before any
  `afterEach` hook, so a test's cleanup can delete its temp store on
  Windows. (An `afterEach` in a setup file can't: Vitest runs a test's own
  `afterEach` hooks first.) `tests/integration/support/setup.ts` hands the
  runner the test file's connection registry.
  `createTempStore`/`removeTempStore` (`tests/integration/support/tempStore.ts`)
  make and delete temp stores; `removeTempStore` closes connections again
  first, so it's also safe in `afterAll`. `createStoreDb`
  (`tests/integration/support/storeDb.ts`) gives a store a copy of a
  database the test file made once with `createRomperDbFile`; `setup.ts`
  deletes that template after the file's last test.
- **E2E** (Playwright against the built app): `*.e2e.test.ts`, mostly in
  `tests/e2e/`. Only e2e exercises app startup.
- Unit coverage thresholds are in `vite.config.ts`.

# Romper -- Claude Code project notes

Cross-platform Electron sample manager for the Squarp Rample Eurorack
sampler. The database driver (better-sqlite3) is synchronous.

## Commands

- `npm run test:fast`: full unit + integration suites. One file:
  `npm run test:unit:fast -- <path>` or
  `npm run test:integration:fast -- <path>` (these run inside Electron;
  don't hand-roll `ELECTRON_RUN_AS_NODE`).
- `npm run typecheck`, `npm run lint:check` (`npm run lint` auto-fixes).
- `npm run test:e2e`: builds, then runs Playwright, hidden. Run it when you
  touch `electron/main` or app startup; other tests can't see startup
  failures. One spec against an existing build:
  `npm run test:play -- tests/e2e/<file>` (doesn't rebuild).
- To run, see or screenshot the app, use the `run-app` skill.

The pre-commit hook runs the typecheck, plus lint and related unit tests on
staged files. Stage everything first: it refuses unstaged changes. If it
fails, nothing was committed; fix, stage and commit again. Discard `libc`
churn in `package-lock.json` unless you're changing dependencies.

## Workflow

- Work on a branch from `origin/main`, in a worktree, and land it through a
  PR. If you're already in a worktree or a cloud clone on your own branch,
  stay there; otherwise `npm run worktree:create <task-name>`.
- Other sessions work here too. Check `gh pr list` before starting, and
  don't edit another session's worktree or push to its branch. Changes to
  the IPC contract or database layer that others may depend on run alone.
- GitHub issues are the backlog; read [`BACKLOG.md`](BACKLOG.md) before
  picking, naming, fixing or reporting one.
- Decide wording, shortcuts and product behaviour yourself, and say what you
  chose and why in the PR. You may change strings marked "approved", updating
  the tests that pin them.
- Merge with the `ship-pr` skill. From a desktop-app session, turn on the
  PR's Auto-fix.
- Name sessions `💻 <feature> #<PR>` (local) or `☁️ <feature> #<PR>`
  (cloud), with ⭐ in front for the coordinating one.

## Building a feature

- Simple to use comes first. Before changing the UI, read "How it should feel
  to use" in [`product-requirements.md`](docs/developer/product-requirements.md).
  For a new panel or screen, show Pete a picture early and keep building.
- Before merging, do the whole task in the running app (`run-app` skill):
  light and dark, a narrow window, and `npm run library:full`.
- Don't hand Pete a check you could run. macOS e2e runs on `main` after the
  merge: read it before calling something untested on a Mac.
- Only Pete can judge sound, a real card and the Rample. List those under
  "Needs Pete" in the PR and merge without waiting.
- Tests are DRY and isolated: each behaviour once, at the lowest level that
  can catch it.

## Hard rules

- Never bypass git hooks (`--no-verify`, `-n`, `HUSKY=0`), and never commit
  on or push to `main`.
- A red CI check is yours to fix, even if it was already red on `main`
  (then use a separate `fix/` PR).
- Never modify the user's real store, installed-app settings, SD card or
  `_save` backups. A script that launches the app sets
  `ROMPER_USER_DATA_DIR` to a temp folder.
- A UI change ships with regenerated screenshots and matching manual text
  in the same PR (`capture-screenshots` command).
- Claims about how the Rample behaves quote the
  [Rample manual](https://squarp.net/rample/manual/) or say "unverified on
  hardware", in code, docs and issues.
- Docs don't carry numbers that code can compute (test counts, sizes).

## Invariants that tests won't catch

- **No top-level `await` in `electron/main/index.ts`.** It deadlocks the ESM
  bootstrap and no window opens; only e2e notices. Sonar S7785 there is a
  won't-fix.
- **Voices are monophonic.** Triggering a sample stops whatever plays on that
  voice. Every sound goes through `claimVoice` in `voiceChoke.ts`. This is
  Romper's design; unverified on hardware.
- **Stereo is a voice setting** (`voices.stereo_mode`), not a sample
  property. Never copy a stereo sample onto the adjacent voice, and don't
  infer the setting from a file's channel count except through
  `shared/stereoLinkRules.ts`. Read the Stereo section of
  [`domain-model.md`](docs/developer/domain-model.md) before changing it.
- **The renderer reaches IPC through `globalThis.electronAPI`.** In tests,
  use `vi.mocked(globalThis.electronAPI.someMethod)`; don't reassign
  `global.window`.
- **Voice colors** are 1 red, 2 yellow, 3 green, 4 blue, via the
  `--voice-1..4` tokens (match to the module unverified on hardware).

## Docs, read when relevant

In `docs/developer/`:

- [`architecture.md`](docs/developer/architecture.md): processes, IPC, playback
- [`coding-guide.md`](docs/developer/coding-guide.md): code, IPC, test and CI
  conventions, known e2e noise, performance budgets
- [`domain-model.md`](docs/developer/domain-model.md): the owner of each concept
- [`romper-db.md`](docs/developer/romper-db.md): schema
- [`use-cases.md`](docs/developer/use-cases.md): the UC and Q register
- [`release-process.md`](docs/developer/release-process.md) (`release` skill)
  and [`code-signing.md`](docs/developer/code-signing.md)

Work bigger than one PR gets a spec in `docs/developer/<feature>.md` first.

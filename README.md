<!--
title: Romper
owners: maintainer
last_reviewed: 2026-12-25
tags: documentation
-->

# Romper

[![Tests](https://github.com/peteb4ker/romper/actions/workflows/test.yml/badge.svg)](https://github.com/peteb4ker/romper/actions/workflows/test.yml)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=peteb4ker_romper&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=peteb4ker_romper)
[![codecov](https://codecov.io/gh/peteb4ker/romper/branch/main/graph/badge.svg)](https://codecov.io/gh/peteb4ker/romper)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![GitHub release](https://img.shields.io/github/release/peteb4ker/romper.svg)](https://github.com/peteb4ker/romper/releases/latest)

Romper is a desktop app for building sample kits for the [Squarp Rample](https://squarp.net/rample), a four-voice Eurorack sampler. You put kits together on your computer, hear them there, and write them to the Rample's SD card. It runs on macOS, Windows and Linux.

It's for anyone with a Rample who wants to get the most out of it.

> [!NOTE]
> Romper is written by Pete Baker with [Claude Code](https://claude.com/claude-code).

## What it does

### Kits

- Shows every kit by bank and slot (`A0` to `Z99`), with search and favorites
- Adds samples by drag and drop, up to 12 per voice, with undo
- Trims samples, and tunes one or a whole voice to a key
- Sets the gain of each sample and links voices for stereo
- Leaves your original files alone. Samples you add stay where they are on your computer, so don't move or delete them

### Step sequencer

Hear a kit as a beat before you write it to the card.

- 16 steps for each of the four voices, with step strength and swing
- Two sequences per kit, A and B, and an order to play them in, such as AAAB for a fill every fourth bar
- Keeps playing while you step from kit to kit
- Slices a long sample across the steps, and can pick the slices at random

Sequences stay in Romper. Only the samples go to the card, so you still need your own sequencer to trigger the Rample. The [manual](https://peteb4ker.github.io/romper/manual/step-sequencer) covers the rest.

![Step sequencer](docs/images/manual/step-sequencer.png)

### Writing the card

- Shows what will be written, converted and removed before you start
- Takes WAV, AIFF, FLAC and MP3 files, and converts them to the 44.1 kHz, 16-bit files the Rample plays
- Makes the card match your library: kits you've deleted in Romper are removed from the card too
- Never changes the settings the Rample saves on the card

## Install

Download the [latest release](https://github.com/peteb4ker/romper/releases/latest):

| System                | File                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------- |
| macOS (Apple silicon) | `Romper.dmg`                                                                          |
| Windows (x64)         | `Romper-x.x.x.Setup.exe`                                                              |
| Linux (x64)           | `romper_x.x.x_amd64.deb`, `romper-x.x.x-1.x86_64.rpm` or `Romper-linux-x64-x.x.x.zip` |

There's no build for Intel Macs or for ARM Windows and Linux. Romper checks for updates by itself on macOS only; on Windows and Linux, download new releases yourself.

The first time you open Romper, it asks where to keep your library and what to start it from:

- **My Rample's card** copies the kits from a card you already use
- **Factory kits** downloads Squarp's factory kits (about 313 MiB)
- **No kits yet** starts with no kits

## Help

- [User manual](https://peteb4ker.github.io/romper/manual/)
- [Troubleshooting](docs/troubleshooting.md)
- [FAQ](docs/faq.md)

## Development

You need Node.js 22.12 or later (CI uses 22) and npm. You don't need a Rample.

```bash
npm ci              # Install dependencies
npm run dev         # Run the app with hot reload
npm run test:fast   # Unit and integration tests
npm run test:e2e    # Build, then run end-to-end tests
npm run lint        # ESLint, with auto-fix
npm run typecheck
npm run make        # Build installers
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers the workflow and commit conventions.

```
romper/
  app/renderer/    # React UI (components, hooks, styles)
  electron/        # Electron main process and preload
  shared/          # Types and Drizzle schema shared by main and renderer
  tests/           # Integration, end-to-end and validation tests; shared mocks and fixtures
  docs/            # Website, user manual, developer docs
```

### Developer docs

- **[Contributing](CONTRIBUTING.md)**: Setup, workflow, commit conventions
- **[What Romper is for](docs/developer/product-requirements.md)**: Principles, and what it won't do
- **[Architecture](docs/developer/architecture.md)**: Process split, IPC, playback pipeline
- **[Coding Guide](docs/developer/coding-guide.md)**: Conventions for TypeScript, components, and tests
- **[Database Schema](docs/developer/romper-db.md)**
- **[Release Process](docs/developer/release-process.md)** and **[Code Signing](docs/developer/code-signing.md)**
- **[CLAUDE.md](CLAUDE.md)**: Instructions for AI coding agents

## Configuration

Environment variables, mostly for development and troubleshooting:

- **`ROMPER_SDCARD_PATH`**: SD card folder, used instead of the saved one
- **`ROMPER_LOCAL_PATH`**: Local store folder, used instead of the saved one (while it's set, changing the local store in the app has no effect)
- **`ROMPER_SQUARP_ARCHIVE_URL`**: Factory samples archive to use instead of Squarp's (`https://` or `file://`; only Squarp's own archive is checked against its SHA-256)
- **`ROMPER_ENABLE_DEVTOOLS`**: Set to `1` to expose Reload / Toggle Developer Tools in the View menu of a packaged build (off by default; intended for diagnosing issues in installed releases)
- **`ROMPER_USER_DATA_DIR`**: Folder for settings, window state and Chromium's profile, used instead of the app's usual one. `npm run dev` sets it to the worktree's `.romper-dev/user-data`, and the e2e tests to a temporary folder, so neither changes the installed app's settings

## License and privacy

Romper is [MIT licensed](LICENSE). It decodes MP3s with [mpg123](https://www.mpg123.de) (LGPL 2.1) and FLACs with [libFLAC](https://xiph.org/flac/) (BSD), through the [wasm-audio-decoders](https://github.com/eshaz/wasm-audio-decoders) packages (MIT) and [codec-parser](https://github.com/eshaz/codec-parser) (LGPL 3.0), all unmodified. It collects no data, and goes online only to download the factory samples when you ask and, on macOS, to check for updates. See the [privacy policy](PRIVACY.md).

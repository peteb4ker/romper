<!--
title: SD Card Layout - Specification
priority: high
status: implemented
updated: 2026-12-25
context_size: small
-->

# SD card layout

## Overview

Romper writes the card in the layout the Rample firmware reads. This page
defines that layout, and `shared/rampleCardLayout.ts` holds its rules in
code. How a write runs is in
[`architecture.md`](architecture.md#sync-to-sd-card).

## Assumptions (2026-09-30)

- **One Rample.** A user syncs to one device's card.
- **The local store is the source of truth.** The user backs it up with
  their own backup scheme. Romper doesn't need to read back a card it
  wrote.
- **Samples reach the card only through Romper.** Nobody adds files to
  the card directly, so Romper may treat kit folders on the card as its
  own.
- **Squarp's factory kits define the standard.** The archive the setup
  wizard downloads (`SQUARP_FACTORY_SAMPLES_URL`,
  `RampleSamplesV1-2.zip`) is the reference layout.

## The standard

### From the Rample manual

- Kit folders sit at the card root, named `<bank letter><0–99>` (`A0`,
  `E10`, `Z99`).
- In a kit folder, a WAV's **first character is its voice** (1–4). "Sample
  layer names are numerically and alphabetically sorted", which sets the
  layer order. Up to 12 layers per voice.
- A kit opens only if it has a voice-1 file.
- 44.1 kHz, 16- or 8-bit, at least 50 ms. A stereo file fills two voices,
  and all layers in a voice must be the same type (mono or stereo).
- Subfolders inside a kit folder are not mentioned.

### From the factory archive (checked 2026-09-30)

- 14 bank name files at the root (`A - ALWIS.rtf`), 183 kit folders
  (`A0`…`S36`), 2,373 WAVs. Two voices hold more than 12 files (S62 voice
  2 has 18, S67 voice 4 has 13), so 7 files never reach the card.
- Every WAV sits directly in its kit folder. There are no subfolders.
- Every WAV name starts with 1–4. The rest of the name is free-form:
  `1 KICK LOW 01.wav`, `2.wav`, `3_hat.wav`, `4KICK.wav`.
- Layer numbers are a mix of zero-padded (`01`) and unpadded (`1`)
  numbers. Nothing in the archive shows whether the firmware sorts
  `10` before or after `2`.

### Written by the device (Squarp forum and a real card, not the manual)

The device writes a `_save/` folder at the card root. Squarp hasn't
documented it; a copy from a real card (2026-10-04) holds:

- `_save/<kit>.rpl` (for example `_save/L1.rpl`), written by STORE: the
  kit's knob positions, layer modes, selected layers, mute groups and CV
  assignments. Deleting one resets that kit, per
  [Squarp staff](https://squarp.community/t/folder-settings-mishap/12026).
- `_save/settings.rpl`, written by SAVE SETTINGS: the device settings,
  including SLICER.
- `_save/global_assign.rpl`: the CV assignments used when ASSIGN is
  GLOBAL.
- `_save/autosave_<kit>.rpl`: an empty file; its name records the last
  kit (inferred).

The files are CBOR (RFC 8949) maps with readable key names, not opaque
binary, but what most values mean is unverified on hardware. Every file
has a modification time of 0, so only the contents tell versions apart.
The keys, sources and the plan for reading and later writing them are in
[`rample-save-integration.md`](rample-save-integration.md). Romper can
decode a copy of the folder, read-only (`electron/main/rample/`, and
`npm run rample:save -- <folder> [<folder>]` to print one or compare
two). The app keeps an opaque copy of the card's folder in the store, at
setup from a card and before every write, in
`.romperdb/rample-save/<date-time>-setup/` or `-write/` (#786, stage 2;
see [`architecture.md`](architecture.md)), and the kit editor's "On the
Rample" section decodes the latest copy to show a kit's settings (#800).
Nothing the device writes lives inside a kit folder.

## Design

### Card layout

```
<card>/
  A - ALWIS.rtf                 bank name
  _save/                        device-owned; the write code refuses it by name
  A0/
    1-01 KICK LOW.wav
    1-02 KICK LOW.wav
    2-01 SNARE.wav
    3-01 XO-6 OP HH.wav
```

### File names

`<voice>-<slot> <name>.wav`

- `<voice>`: `voice_number`, 1–4. It's the first character, so the
  firmware assigns the voice.
- `<slot>`: `slot_number + 1`, zero-padded to two digits (`01`–`12`).
  Zero-padding makes ASCII and natural sort agree, so the layer order on
  the device matches Romper's slot order whichever sort the firmware
  uses.
- `<name>`: the sample's file name without `.wav`, with:
  - a leading voice prefix removed (a voice digit, optionally the `-NN`
    this scheme adds, then any of ` ._-`), so `1 KICK LOW 01.wav` becomes
    `1-01 KICK LOW 01.wav`, not `1-01 1 KICK LOW 01.wav`, and a name
    imported from a Romper-written card isn't prefixed twice;
  - characters FAT32 forbids (`\ / : * ? " < > |` and control
    characters) replaced with `_`;
  - leading and trailing spaces and dots trimmed;
  - half a character (a UTF-16 surrogate without its pair) replaced with
    `_`: a file system stores it as some other character;
  - truncated so the whole name is at most 64 UTF-16 units (a safe limit
    until the hardware says otherwise), never in the middle of a
    character.
  - If nothing is left, the name is just `<voice>-<slot>.wav`.
- The `<voice>-<slot>` prefix is unique within a kit, so two samples with
  the same name can't overwrite each other.
- Stereo: a sample on a voice in stereo mode is written once, on that
  voice. The firmware spreads it over two voices. Never copy it onto
  voice N+1 (see the stereo invariant in `CLAUDE.md`).

### One layout module

`shared/rampleCardLayout.ts` holds the naming and parsing rules. It lives
in `shared/` because the setup wizard's import runs in the renderer.

- `cardSampleFileName(voice, slot, originalName)`: the rules above
- `voiceOfCardFile(fileName)`: the voice the firmware assigns a file, used
  by `groupSamplesByVoice` for import and rescan

Sync joins the kit folder and file name in
`syncSampleProcessing.getDestinationPath`.

### The card mirrors the store

After every file is written, and only if the write wasn't cancelled, sync
deletes:

- kit folders for kits the store doesn't have, or that have no samples;
- anything inside a kit folder that isn't one of that kit's samples;
- bank name files for banks without a name, or with a new one.

The write summary lists these before the user confirms. A sample that can't
be written keeps its file, so skipping it leaves the card's last copy, and a
quarantined kit's folder is left as it is.

Names are compared ignoring case, as FAT32 does, and ignoring whether an
accented letter is composed or decomposed (`cardNameKey` in
`shared/rampleCardLayout.ts`, #881): macOS lists the names on a FAT32 or
exFAT card decomposed whatever form they were written in, so a name read back
isn't the string that was written. Where a card lists both spellings as two
files, the one the write wrote is kept and the other is removed.

### What sync never touches

`_save/`, anything at the root other than kit folders and bank files, and
any folder that isn't a valid kit name. `_save/` is refused by name
(`DEVICE_SAVE_FOLDER`, #787), not only left out by the kit and bank
patterns: nothing is removed or written at or under it. The write only
reads it, to keep a copy in the store first (#786, stage 2).

### Settings stored on the device

`_save/<kit>.rpl` belongs to the kit slot, not its samples, so the
device applies old settings to a kit whose samples changed. Romper
leaves `_save/` alone, apart from reading it for the copy it keeps in the
store. A later option could reset (delete) the `.rpl`
for changed kits, which is the reset Squarp staff describe. That, and
reading the files, are staged in
[`rample-save-integration.md`](rample-save-integration.md) (#786).

### Validation (warnings in the write summary)

- A kit with no voice-1 sample won't open on the device.
- More than 12 samples in a voice can't happen: Romper's slots cap a voice
  at 12. (The factory card has one voice with 18 files; what the device
  does with the extra ones is unknown.)
- Mixed mono and stereo in a voice follows the
  [stereo rules](domain-model.md#stereo).

## Open questions

Still to check on hardware, with a card Romper wrote:

- the layers play in slot order;
- names up to 64 characters are fine;
- a kit with no voice-1 sample refuses to open.

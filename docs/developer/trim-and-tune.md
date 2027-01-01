<!--
title: Trimming and tuning samples - Specification
priority: high
status: done
updated: 2026-12-27
context_size: small
-->

# Trimming and tuning samples

Trim a sample's start and end, tune it to a key, or tune every sample in a
voice to the same key. Your files don't change: like
[gain](../manual/kit-editor.md#gain-control), the result is made when a kit
is written to the card, and previews play it.

Pete's first priority is that the app stays simple to use, and the sequencer
is already busy. So the sequencer doesn't change, and the kit editor looks
the same until you tune something. The design is a
[playable mockup](https://claude.ai/artifact/UZcxky9cyTzB62prkZgFpb)
(private to Pete).

## What you see

**A sample's panel.** Clicking a sample's waveform opens a small panel, in an
editable kit. It's only about that sample, and holds:

- the waveform, with a start and an end handle to drag;
- the note Romper hears, for example "Sounds like F♯";
- **Tune to C**, one click. Clicking it again goes back to the original
  pitch, so you can compare the two. The arrow beside it opens a menu: every
  key, and **Original pitch** at the top, which takes the tuning off and keeps
  the trim;
- − and + for a semitone down or up, or a tenth with Shift held;
- **Reset**.

Each change plays the sample. Handles and buttons work from the keyboard.
Escape or a click elsewhere closes the panel.

**A voice's header.** Pointing at a voice, or reaching its header with the
keyboard, shows the same **Tune to C** control there, for every sample in the
voice. It's hidden the rest of the time, so the kit editor stays quiet, and a
read-only kit doesn't have it. Once the voice is tuned it reads **Tuned to
C**, and clicking it puts the whole voice back at its original pitch. So does
**Original pitch** in its menu, also when only some samples are tuned or they're
in different keys, which the button itself can't say.

Tuning a voice moves each sample to the nearest note of the key, never more
than half an octave, so a low kick stays low. Samples without a clear note,
such as most hats, are left alone, and a message says how many: "Snare: 4
samples tuned to A. 1 without a clear note left as it is." One undo reverses
the whole voice.

**In the kit editor,** a tuned sample shows its key beside the gain knob, a
sample moved by hand shows the semitones, for example "+2", and a trimmed
sample's waveform shows only what's kept. Samples you haven't touched show
nothing new.

**Default key** is one setting in Preferences. It's the key both controls
offer first, and it starts as C. The [Rample manual](https://squarp.net/rample/manual/)
says of playing a sample from a MIDI keyboard: "the midi note 60 (C) will
trig with no pitch change". So with samples tuned to C, the note you play is
the note you hear (unverified on hardware). Changing the setting retunes
nothing. A key you pick in either place is kept for both until you close the
kit.

**In a narrow window** a voice's control shows only the key, and a tuned
row's waveform is half as wide, so names stay readable.

## How tuning works

- **Pitch and length change together,** as when a tape runs faster: a sample
  tuned up gets shorter. Changing pitch without length would smear a drum's
  attack.
- **Finding the note.** Autocorrelation on short windows of the trimmed
  sample, then the note it settles on, because a kick starts high and falls.
  A sample whose pitch never settles, or one outside the range in
  `noteDetect.ts`, has no clear note. − and + still work.
- **A tuned sample's note** is known from its key and its cents
  (`originalNote`), so trimming it later doesn't change what it's tuned to.
- **Only when it's sure.** Pete, 2026-12-28: "Tuning atonal sounds isn't
  important. It's only for tonal sounds with high confidence." So one note has
  to hold through most of the sound (`MIN_CONFIDENCE`), and a sound that could
  be either of two notes has no clear note.
- **Tested on recordings** on 2026-12-28: 174 bass, piano, cello, guitar and
  xylophone notes, 339 808, 909 and other drum and synth sounds, and 99 hats,
  claps and cymbals. It named 138 of the instrument notes and gave the other
  36 no note. Of the 138, 136 match the file's name; the other two files are
  recordings of a different note than their names say, and Romper heard what
  they play. It gave 89 of the drum and synth sounds a note, mostly 808 kicks,
  toms and congas, tablas and synth basses, and none of the hats, claps and
  cymbals. Pete's own library hasn't been tried.
- **The range is an octave each way.** The Rample's own pitch control works
  on top of it.

## Trimming

- What's kept is at least 50 ms after tuning, the manual's "minimum length
  50ms". The handles stop there. A sample that's already shorter can't be
  trimmed.
- A cut end gets a fade of about a millisecond, so it doesn't click.
- The slicer and the Rample's own start and length settings then divide the
  trimmed sample, because that's the file on the card.

## Data

Four columns on `samples`, in one migration:

| Column                                 | Meaning                                                       |
| -------------------------------------- | ------------------------------------------------------------- |
| `trim_start_frames`, `trim_end_frames` | What's kept, in the source file's frames; null keeps that end |
| `tune_cents`                           | Pitch change, -1200 to 1200, 0 by default                     |
| `tune_key`                             | The key it was tuned to, for the label; null when set by hand |

- They travel with the sample as `gain_db` does: moving, duplicating a kit,
  undo, and replacing a missing file.
- If the source file has got shorter, the trim stops at its end. A trim that
  would leave nothing is ignored.
- Undoing another edit, such as a delete, keeps a trim or tuning set since,
  as it does a gain.
- The note found isn't stored; it's worked out when it's needed, off the
  main thread.
- The default key is a setting, not a column.

## Writing to the card

- Order: mix to mono, trim and fade, gain, then resample for pitch and rate
  in one pass.
- `planConversion` gains a reason, "edit", so the format label and the write
  summary say why a file is converted.
- `cardFileRecipe` includes the trim and the tuning. Without that, a write
  would leave the old file on the card.
- An untouched sample must still give the bytes it gives today, so
  `CONVERSION_VERSION` stays the same.
- Previews use the same trim, pitch and fades.

## Order of work

All built: 1 in #1003, and the rest together after it.

1. Data, conversion and card writing, tested without any interface.
2. Finding the note, checked against real samples.
3. The panel: trimming, and tuning one sample.
4. Tuning a voice, and the default key.

## Left out

- A tuning control in the sequencer or in every sample row.
- A key stored per kit. The default and the key you last picked cover it.
- Fades you can adjust, looping, and changing pitch without length.
- Two trims of one file on the same voice: a voice can't hold the same file
  twice today.

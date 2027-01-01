<!--
title: Step Sequencer Slicer - Specification
priority: medium
status: implemented
updated: 2026-12-25
context_size: medium
-->

# Step sequencer slicer

## Overview

The slicer plays **parts of a long sample** (a drum break, a vocal phrase, a
chord progression) from the [step sequencer](step-grid.md): the sample is cut
into equal slices, and each step plays one. This is how the Rample plays part
of a sample when an external sequencer sends it _start point_ (CCx4) and
_length_ (CCx5) messages.

It's built to produce **happy accidents**. Rolling new slices, letting a step
pick a new slice every time, and varying slice length are quick to do, and
locks and undo mean an experiment never destroys a pattern you like.

How to use it is in the [manual](../manual/step-sequencer.md#slicer).

### Goals

1. Put a long sample in a slot, press one button, and hear it played as
   slices on the grid.
2. See the slices on a waveform, and choose which slice each step plays and
   for how long.
3. Make randomization instant, repeatable, reversible and partly
   controllable.
4. Match how the Rample slices, so the preview is believable: equal
   divisions, one sound per voice, and start point plus length.

## How the Rample slices

From the [Rample manual](https://squarp.net/rample/manual/): _Advanced
parameters_, _Note about start point & sample length_, _Settings_ (SLICER)
and the MIDI implementation chart.

- There's no separate slice mode. Slicing combines two parameters of a voice:
  - **start point**: "set the beginning of the sample playback". MIDI CCx4,
    0 to 127, where 0 is the sample's start and the default.
  - **length**: "set the duration of the sample". MIDI CCx5, 0 to 127, where
    127 is the full sample and the default.
  - `x` is the voice (1 to 4), or 5 for all voices.
- The **SLICER** setting quantizes both. `/8, /16, /32, /64, /128, /12, /24,
  /48` divide the sample into that many equal parts. `EXP` gives non-linear
  positions, finer near zero.
- Length is a fraction of the whole sample, counted from the start point.
- For tight loop slicing the manual recommends `ANTICLIC = OFF`.

That a new trigger replaces whatever the voice is playing is Romper's design;
the manual doesn't say, and it's unverified on hardware.

## Decisions

| Question                                 | Decision                                                                                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Where does it end up?                    | In Romper only. Nothing is sent to hardware or written to the card.                                                            |
| How many voices can slice?               | Any of them. The strip edits one at a time.                                                                                   |
| What is the division set for?            | The kit. SLICER looks like one setting for the whole device (#617, still to check on hardware).                                |
| Which divisions?                         | /8, /12, /16, /24, /32, /48, /64 and /128. No EXP.                                                                            |
| What does a new sliced row play?         | Step _n_ plays slice _n_, wrapping round, so a one-bar loop at /16 plays back as itself.                                      |
| Which slot is sliced?                    | Whichever the voice's sample mode picks when the step fires. The slice is taken from that slot in proportion to its length.    |
| Can dice change the rhythm?              | No. They change what a step plays, never whether it plays.                                                                    |
| How is a roll undone?                    | With the kit's undo history, like any other step or slice edit.                                                               |

## User experience

### The ✂ button

Each row has a **✂** button that shows and hides the slice strip for its
voice. Showing it the first time also starts slicing the voice, so its lit
steps show slice numbers. The button never stops slicing: a button that hides
a panel and also changes the sound surprised people. It's gray when the voice
isn't sliced, in the voice's color when it is, and has a background while the
strip shows that voice. Linked voices are one row with one button, and slices
apply to both channels.

**Slice** in the strip stops slicing, so the voice plays whole samples. The
strip stays, and the slices are kept, so turning it on again brings them back.

### The slice strip

The strip sits above the grid and edits one voice, the **editing voice**. If
several voices are sliced, tabs switch between them. Hiding the strip (✂, X or
`Escape`) hides the editor only: sliced voices keep playing their slices. It
stays hidden until ✂ is clicked, and a kit opens with it hidden.

- It shows the slot selected in the voice panel, or the voice's first sample
  when another voice is selected. It doesn't jump between slots while playing.
  Slices are proportional, so the flash marks the right part of the sample
  whichever slot fired.
- Its columns line up with the grid's, so at /16 each slice sits above its
  step.
- The selected step's span is highlighted. Hovering a step previews its span.
- **Click a slice** to give it to the selected step. **Drag** for a longer
  span. **Alt/Option** with either plays the slice without assigning it. While
  the sequencer is stopped, a clicked slice plays.
- A line under the waveform always says what to do next, so the slicer can be
  used without the manual.

### Steps on a sliced row

While the strip is hidden, a click turns a step on or off, as on any row.
While it shows:

| Action                               | Result                                                                       |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| Click a step that's off              | Turns it on and selects it                                                   |
| Click a step that's on, not selected | Selects it; it stays on                                                      |
| Click the selected step              | Turns it off, keeping its slice                                              |
| Scroll over a step                   | Previous or next slice, wrapping round. With Shift, shorter or longer         |
| Right-click, or `C`                  | Step options, with the slice, its length, **Random slice each time** and lock |

With a step focused, `[` and `]` change its slice, `{` and `}` its length,
`R` makes it random, `L` locks it and `D` rolls the row. Shortcuts only speed
things up: everything they do can also be done with the mouse.

### Randomization

- **Roll** (🎲 or `D`) gives steps of the editing voice new random slices, and
  the result is saved. A step can be rolled if it's on, not locked and not
  random. **Amount** sets how many of those steps change, and at least one
  always does. With **Vary length** on, each also gets a random length up to
  the maximum.
- **Random slice each time** makes a step pick a new slice every time it
  plays, and a new length too if **Vary length** is on. Rolls skip these
  steps.
- **Lock** keeps a step out of rolls. Everything else still works on it.

## Playback

When a step on a sliced row fires, the sample mode chooses the slot, then the
slice sets the part to play:

- `offset = start / div × duration`
- `playLength = min(length / div × duration, duration − offset)`

The part fades in and out over about 2 ms, or a quarter of the slice if that's
shorter, so it doesn't click. A new trigger on a voice stops what the voice is
playing, including the same sample at another slice. Level, gain, mute, solo
and stereo work as they do for whole samples.

A loop sliced at /16 and played in order at its own tempo must sound
continuous. The first version's timer drifted and jittered by about 10 ms,
which is why steps are scheduled ahead on the audio clock; see
[Sequencer beats](sequencer-beats.md#playback-engine).

### Edge cases

| Situation                               | What happens                                                                        |
| --------------------------------------- | ----------------------------------------------------------------------------------- |
| The slot's sample is replaced           | Slices are proportional, so the pattern works on the new sample                     |
| The voice becomes empty                 | Its steps are silent and its slices are kept                                        |
| The voice's samples differ in length    | Each trigger slices the one that fired, in proportion                               |
| A length runs past the sample's end     | Playback stops at the end; it never wraps round                                     |
| Slices are only a few milliseconds long | They play. It's glitchy on purpose                                                  |
| The division changes                    | Every sliced row is divided again; changing back restores the slices exactly        |

## Data model

Slice positions are stored in **ticks**, 384 to a sample. 384 is the least
common multiple of all the divisions, so every slice boundary falls on a tick,
and changing the division only changes how the ticks are read. That's why
`/16 → /12 → /16` gives back the original pattern.

- `startSlice = floor(startTicks × div / 384)`
- `lengthSlices = max(1, round(lengthTicks × div / 384))`
- An edit stores the current division's boundary: `ticks = slice × 384 / div`

A step's slice is a `SliceStep` (`shared/sliceTypes.ts`): its start, its
length, and whether it's random or locked. Each sequence has its own grid of
them (`kits.slice_steps` and `slice_steps_b`), the division belongs to the kit
(`kits.slicer_division`), and whether it is sliced and its roll settings belong to the
voice (`voices.slice_*`). The columns are in [`romper-db.md`](romper-db.md).

An empty cell plays the default slice for its step, so turning the slicer on
writes no slices, and the defaults follow the division. A step that's turned
off keeps its slice.

The conversions, defaults and rolls are in `sliceConstants.ts`, with a random
source that tests can replace.

## Out of scope

- Exporting MIDI, or sending it to a Rample.
- `EXP`, and other numbers of slices.
- Randomizing which steps are on.
- Choosing the slot for each step.
- Writing slices or the SLICER setting to the card.

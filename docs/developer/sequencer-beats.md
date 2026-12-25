<!--
title: Sequencer beats and playback - Specification
priority: medium
status: implemented
updated: 2026-12-24
context_size: small
-->

# Sequencer beats and playback

Five changes to the [step sequencer](../manual/step-sequencer.md), agreed
with the maintainer on 2026-12-24: steadier timing
([#900](https://github.com/peteb4ker/romper/issues/900)), step strength,
swing, faster editing, and carrying a beat from kit to kit. The look of the
grid and sequences A and B came later, in [`step-grid.md`](step-grid.md).
Playback and pattern logic live outside the components that draw the grid.

## Playback engine

`sequencerEngine.ts` is plain TypeScript with no React in it. It reads the
sequence from a snapshot the hook gives it on every commit.

- The step worker posts each step `LOOKAHEAD_MS` before it's due. The engine
  schedules the step's sounds at once, straight into the slot's audio, and
  tells React about the step only when it's heard. A main-thread stall
  shorter than the lookahead can't move or drop a sound.
- A step that arrives more than half a step late is skipped, not piled onto
  the next one.
- An edit, mute or unmute applies to steps already scheduled: the engine
  cancels that voice's sounds that haven't started and schedules them again.
- `audioClock.ts` maps the interface's clock to the audio clock with one
  offset that follows drift slowly. Output latency (Bluetooth) delays every
  sound alike instead of eating into the lookahead.
- Sounds still belong to the slot's waveform, which registers a player in the
  slot playback store. A slot sounds only while it's mounted.
- The preview on a kit's card (`kitPreview.ts`) runs the same engine and clock
  on the kit's saved beat, with no slots: it loads the samples the beat can
  play, and shows the beat on the LED matrix only.

## Step strength

`step_pattern` already holds a MIDI velocity per step. Steps are soft (40),
normal (84) or hard (127); any other value plays at its own velocity and
shows as the nearest strength. Amplitude is velocity / 127, so a hard step
plays at the voice's level and nothing is boosted into clipping.

Until now the only "on" value was 127. Migration 0018 rewrites it to 84, so
existing patterns read as normal steps, not all accents. They play about
3.6 dB quieter than before.

The **Vel** sample mode picks the layer from the step's strength. The Rample
manual says layers can be "controlled by velocity midi in", and that the
first samples play at the lowest velocities. Romper splits the range evenly
between a voice's samples; the module's exact split is unverified on
hardware.

## Swing

`kits.swing`, 50 (straight) to 75: where the second sixteenth of each pair
falls, as a percentage of the pair. The worker's clock stays straight and the
engine delays the even-numbered steps. A beat with hits only on
odd steps can't swing, so `useSwingHint` says so once per kit, and every
starter beat has hits on even steps.

## Editing

- Drag across pads to paint. The first pad decides: starting on an off pad
  turns steps on, starting on a lit one turns them off. One drag is one undo.
- The row number opens a menu: copy the row to another voice, or clear it.
  Copying takes steps and slices.
- The Beat menu holds the starter beats and Clear all steps, which change the sequence on screen.
- Edits that change several parts of a sequence go through
  `restore-kit-sequence`, so they save together and undo together.

## Carrying a beat

**Keep this beat when I change kits** is a setting, off by default, because
it only makes sense between kits with the same instruments on the same
voices.

- On: stepping to another kit keeps the beat: both sequences, their order, tempo and swing. Slices, sample modes, levels and mutes are the
  new kit's own.
- Nothing is written to the new kit. Its own beat comes back with **Show
  A1's beat**, and **Use in A1** saves the carried one there (undoable, apart
  from tempo and swing, which aren't on the undo stack).
- A carried beat's steps can't be edited until it's used in the kit. The
  undo stack belongs to saved kits, so an unsaved edit would make Cmd+Z undo
  something else.
- An empty beat isn't carried.
- Off: the new kit plays its own beat. Either way playback goes on, and changes
  over at a bar line (see [`step-grid.md`](step-grid.md)).

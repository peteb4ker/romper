<!--
title: The step grid, elevated - Specification
priority: high
status: implemented
updated: 2026-12-25
context_size: medium
implementation_status: all four parts built, in one PR; not yet heard on real speakers
-->

# The step grid, elevated

The sequencer stays an XOX step grid: four voices, 16 steps, lit pads. This
spec makes that grid show more and take fewer clicks. Pete chose this over
replacing the grid, and approved the direction from a
[playable mockup](https://claude.ai/artifact/DTeHerJokjccwpR6jLgTWG)
(private to Pete).

## Built before this

[`sequencer-beats.md`](sequencer-beats.md) (#957) added soft, normal and hard steps, swing,
drag to paint, clearing and copying rows, steadier timing (#900), starter
beats, and a setting that carries a beat from kit to kit. This spec draws those features and doesn't define them again.

## What changes

### 1. Two sequences, A and B

A kit has at most two 16-step sequences, played in an order you choose. This
follows XLN Audio's XO, at Pete's request. XO's support pages say it "has two
patterns, A and B" that "can be linked into an "AB" or "AAAB" pattern chain"
([overview](https://support.xlnaudio.com/hc/en-us/articles/16920363887645-Interface-Overview)),
with one click to make B a copy of A
([editing](https://support.xlnaudio.com/hc/en-us/articles/15234412039453-Edit-the-beat-in-detail)).
[Splice's guide](https://splice.com/blog/how-to-use-xln-audio-xo/) adds
**Show**, to choose the pattern on screen, and **Follow**, to show the one
that's playing.

- **A** and **B** buttons sit above the grid, each with a small picture of
  its steps. The one you choose is the one you see and edit. While a
  sequence plays, its letter lights up and a small playhead crosses its picture.
  The grid has a playhead only when the sequence it shows is the one playing.
- **Play order** is one of **A**, **B**, **ABAB**, **AABB** and **AAAB**. Each
  letter is one bar, and the bar that's playing lights up. A kit starts on
  **A**, which plays as the sequencer does today.
- A new order starts from its first letter at the next bar line.
- B starts as a copy of A, the first time you show B or choose an order that
  uses it. After that they're separate. That way ABAB never plays an empty
  bar by surprise.
- **Copy A to B** replaces B. While you're looking at B, the button reads
  **Copy B to A**. Both can be undone.
- **Follow** shows whichever sequence is playing. It's off by default, so the
  grid doesn't change under your pointer while you edit, and it lasts for the
  session.
- Steps, strengths and slices belong to a sequence. BPM, swing, the order and
  everything about the voices belong to the kit.
- Edits to either sequence join the kit's undo history. Undoing one shows the
  sequence it changed.

XO shows A and B one above the other in each lane. Romper shows one at a
time, because its rows also hold the slicer and voice settings, and two sets
of pads would halve the pad height.

**Trigger conditions are retired.** A and B replace the per-step conditions
(`1:2` to `4:4`), which made a step skip some loops. The conditions list, the
dots on pads and the loop indicator are gone. "Saved conditions" below says what
happens to patterns that use them.

### 2. Pads you can read at a glance

| State  | Looks like                                               |
| ------ | -------------------------------------------------------- |
| Off    | Plain cap, alternating shade by beat                     |
| Soft   | Pale cap in the voice's color                            |
| Normal | Full voice color                                         |
| Hard   | Full voice color and a bright bar along the top          |
| Firing | The whole cap flashes                                    |

Every state differs by shape or brightness as well as color. Each other mark
has one place, so a new state can only be added where there's room for it:

| Place          | Shows                                            |
| -------------- | ------------------------------------------------ |
| Center         | What plays: the slice number, or a dice          |
| Top right      | Lock                                             |
| Bottom edge    | Slice length                                     |
| Outer ring     | Keyboard focus                                   |
| Column band    | The playhead                                     |
| Brief brighten | The step fired, or was just rolled               |

Pads grow from today's 32 to 48 px wide to 32 to 56 px, and up to 60 px tall
when the window is at least 900 px high. In shorter windows they stay at
40 px or less, so the voice panels keep their space.

### 3. Rows that show the sound

From left to right, each row has:

1. The voice's number, name and the waveform of the sample it plays.
   Clicking it plays that sample. The number flashes when the voice fires.
2. An arrow that tries the voice's next sample in the beat (below).
3. **M** (mute) and **S** (solo).
4. The 16 pads.
5. Slice, Sample and Level, as now. The mockup left these out to keep it
   simple; the app keeps them.

**Trying samples.** The arrow plays the voice's next slot in place of what
its sample mode would pick, and the row shows "3 of 9". It wraps round to
the first. This saves nothing, and it ends when you change the sample mode
or the kit. In an editable kit, **Make it the first sample**, in the row number's menu, moves the sample to slot 1, with the same undo as any move.

**Solo.** Solo silences the other voices. Soloing a second voice adds it.
Solo wins over mute, and both last for the session, like mute today.

A stereo pair is still one row, named after its left voice.

### 4. Swing you can see

Pads on the off-beat 16ths move right as swing goes up, by at most half of the gap between pads. It's only a picture of the timing: the ruler and the slice strip don't move.

### 5. Changing kits without stopping

The kit arrows and `,` and `.` keep the beat going.

- The new kit opens on screen at once. Its sounds start at the next bar
  line, and a line above the row names says "Playing A0 until the next bar".
- Sounds are scheduled a little ahead, so a bar line that is already scheduled is too late, and the switch waits for the one after it.
- If you change kits several times within a bar, only the last one plays.
- If the new kit's samples aren't decoded by the bar line, the old kit plays another bar, up to four. After that the new kit starts with what it has. A sample that can't be read is left out and doesn't hold up
  the switch.
- With the carry setting off, the new kit plays its own pattern and BPM.
  With it on, the carried beat goes on.
- Going back to the kit grid stops the beat, as now.

### Transport

Play, BPM, swing and the Beat menu share one line with A, B and the play order. In a narrow window the sequences wrap to a second line. With the carry setting on, both sequences and their
order go with the beat.

### Keys

| Key | In the grid |
| --- | ----------- |
| `1` | Show A      |
| `2` | Show B      |

`C` opens the step options: strength on every row, and the slice on a slice row. Everything else keeps
its key: Space, Enter, arrows, the slicer keys, undo and `?`. The play order,
Follow, mute, solo and the next-sample arrow are controls you can reach with
Tab. A pad's accessible name gives its voice, step and strength, for example
"Snare, step 15, normal", and the grid's name says which sequence it shows.

With reduced motion on, pads change color as they fire but don't fade.

### Keyboard routing

A component that owns a key handles it first. The app-wide listener
(`useGlobalKeyboardShortcuts`) runs in the bubble phase on `document` and
skips events already marked handled (`defaultPrevented`).

| Key                          | Where focus is                                                                 | Does                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `Space`                      | Anywhere except a button, field or select, while the sequencer shows; the grid | Play or stop                                                             |
| `Enter`                      | The grid                                                                       | Turn the focused step on or off                                          |
| `Escape`                     | Step options                                                                   | Close them; focus returns to the grid                                    |
| `Escape`                     | The grid, slicer open                                                          | Close the slicer                                                         |
| `Escape`                     | The grid, slicer closed                                                        | Back to the kit list                                                     |
| `Cmd/Ctrl+Z`, `Shift+Z`, `Y` | Anywhere but a text field                                                      | Undo or redo: sample edits only in editable kits, sequencer edits always |

Key events from a popover drawn in a portal bubble through React to the grid,
so the grid ignores events whose target is outside its own DOM.

### Undo

An edit to steps or slices is recorded as a `SEQUENCE_EDIT` action in the
kit's undo history (`useSequenceHistory`), with the sequence as it was before
and after. Undo and redo write it back in one call (`restore-kit-sequence`).
Edits with the same merge key within one second become one undo step, such as
several scroll-wheel nudges of one step.

## Design

### Storing A and B

- `kits.step_pattern` and `kits.slice_steps` hold sequence A, unchanged.
- New columns on `kits`: `step_pattern_b` and `slice_steps_b`, both JSON and
  null until B is first used, and `sequence_order`, text, default `A`.
- An older Romper opening the library plays A.
- `update-step-pattern`, `update-slice-steps` and `restore-kit-sequence` take
  which sequence they change. The order gets its own channel. Main accepts
  only the five orders. This changes the IPC contract and the schema, so the
  PR runs alone.
- `dismiss-sequence-note` clears `sequence_was_approximated`, which the migration sets on beats it couldn't keep exactly.
- Duplicating a kit copies both sequences and the order.

### Saved conditions

The migration that adds the columns also converts kits whose steps have
conditions. Conditions repeat every four loops, so it works out loops 1 to 4
and picks the order that plays the same thing:

| Loops                        | A             | B        | Order               |
| ---------------------------- | ------------- | -------- | ------------------- |
| All four the same            | Loop 1        | Empty    | A                   |
| 1 and 3 match, 2 and 4 match | Loop 1        | Loop 2   | ABAB                |
| 1, 2 and 3 match             | Loop 1        | Loop 4   | AAAB                |
| Only 1, 2 or 3 is different  | The other bar | That one | AAAB, with the note |
| Anything else                | Loop 1        | Loop 4   | AAAB, with the note |

AABB never comes up: a condition plays a step on one loop in two or one in
four, never on two loops in a row.

The last two rows can't be exact. An odd bar in another place moves to the end
of the four, and two sequences can't hold three or four different bars. For
those kits, the sequencer says so until it's dismissed: "This beat used loop
conditions. Sequences A and B can't repeat them exactly, so check how it
sounds."

Conditions on steps that are off have no sound, so they're ignored. The
migration leaves `trigger_conditions` as it was and copies the steps it belongs
to into `step_pattern_before_ab`. Nothing reads either after that, so the
original pattern can still be recovered. Kits without conditions
aren't touched.

### Drawing

- The playhead must not redraw the grid. A step change touches the pads in
  the old and new columns only, and the A and B pictures redraw only on an
  edit.
- Row waveforms come from the buffers the slots already decoded
  (`loadSampleAudio`), so the grid reads no extra files.
- Pad geometry stays in `sequencerLayout.ts`, since the slice strip lines up
  with it.
- New colors are tokens, set for both themes. Text and dots on a pad use the
  voice's ink token.

### Playing

Solo, the tried sample and the bar-line switch are inputs to the playback
engine from the sequencer PR. Every sound still goes through `claimVoice`.
None of the three needs a new IPC channel. **Make first** uses the existing
sample move.

## How it was built

Pete asked for all four parts at once, so they landed in one PR: sequences and
the conversion, pad states and swing, row names with solo and trying samples,
and changing kits at the bar line. Tests are tagged UC-31 for sequences, UC-30
for pads and transport, UC-32 for solo and trying samples, and UC-18 for
changing kits. `tests/e2e/sequences.e2e.test.ts` steps through three kits while
playing.

## Not included

- Replacing the steps with waveforms or a style map. Pete ruled out moving
  away from XOX.
- The rest of the earlier "beat keeps playing" mockup: a kit list beside the
  editor, holding a voice across kits, and saving a mix as a new kit.
- More than two sequences, or sequences shared between kits. Pete asked for
  "at most, A and B".
- Hits off the 16th-note grid, probability, and writing beats to the card.

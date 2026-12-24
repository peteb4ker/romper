<!--
title: The step grid, elevated - Specification
priority: high
status: proposed
updated: 2026-12-24
context_size: medium
implementation_status: nothing built; needs #953 and the five-improvements sequencer PR first
-->

# The step grid, elevated

The sequencer stays an XOX step grid: four voices, 16 steps, lit pads. This
spec makes that grid show more and take fewer clicks. Pete chose this over
replacing the grid, and approved the direction from a
[playable mockup](https://claude.ai/artifact/DTeHerJokjccwpR6jLgTWG)
(private to Pete).

It builds on [`sequencer-ux-review.md`](sequencer-ux-review.md) and changes
three of its decisions: rows get names, not only numbers (Q3), the transport
moves above the grid, and sequences A and B replace trigger conditions.

## Already being built

The five-improvements sequencer PR adds soft, normal and hard steps, swing,
drag to paint, clearing and copying rows, steadier timing (#900), starter
beats, and a setting that carries a beat from kit to kit. This spec draws
those features and doesn't define them again. Where that PR and this spec
differ on a gesture or a key, the PR wins.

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
  its steps. The one you choose is the one you see and edit. The letter lights
  up while its sequence plays.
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
dots on pads and the loop indicator go. "Saved conditions" below says what
happens to patterns that use them.

### 2. Pads you can read at a glance

| State  | Looks like                                               |
| ------ | -------------------------------------------------------- |
| Off    | Dark cap, alternating shade by beat, as now              |
| Soft   | Dim cap with an outline in the voice's color             |
| Normal | Full voice color                                         |
| Hard   | Full voice color, a bright bar along the top, and a glow |
| Firing | The whole cap flashes                                    |

Every state differs by shape or brightness as well as color. The other
marks keep the places the UX review gave them (its table D2): slice number
in the center, lock top right, length along the bottom.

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
or the kit. In an editable kit, **Make first** moves the sample to slot 1,
with the same undo as any move.

**Solo.** Solo silences the other voices. Soloing a second voice adds it.
Solo wins over mute, and both last for the session, like mute today.

A stereo pair is still one row, named after its left voice.

### 4. Swing you can see

Pads on the off-beat 16ths shift right as swing goes up, by at most a third
of the gap between pads. It's only a picture of the timing: click areas,
the ruler and the slice strip don't move.

### 5. Changing kits without stopping

The kit arrows and `,` and `.` keep the beat going.

- The new kit opens on screen at once. Its sounds start at the next bar
  line, and the header says "Playing A0 until the next bar".
- If you change kits several times within a bar, only the last one plays.
- If the new kit's samples aren't decoded by the bar line, the old kit plays
  another bar. A sample that can't be read is left out and doesn't hold up
  the switch.
- With the carry setting off, the new kit plays its own pattern and BPM.
  With it on, the carried beat goes on.
- Going back to the kit grid stops the beat, as now.

### Transport

Play, BPM, swing and the carry setting sit in one line, with A, B and the
play order below it. With the carry setting on, both sequences and their
order go with the beat.

### Keys

| Key | In the grid |
| --- | ----------- |
| `1` | Show A      |
| `2` | Show B      |

`C` still opens the step options on a slice row. On other rows it does
nothing, because conditions were all it offered there. Everything else keeps
its key: Space, Enter, arrows, the slicer keys, undo and `?`. The play order,
Follow, mute, solo and the next-sample arrow are controls you can reach with
Tab. A pad's accessible name gives its voice, step and strength, for example
"Snare, step 15, normal", and the grid's name says which sequence it shows.

With reduced motion on, pads change color as they fire but don't fade.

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
- Duplicating a kit copies both sequences and the order.

### Saved conditions

The migration that adds the columns also converts kits whose steps have
conditions. Conditions repeat every four loops, so it works out loops 1 to 4
and picks the order that plays the same thing:

| Loops                        | A      | B      | Order |
| ---------------------------- | ------ | ------ | ----- |
| All four the same            | Loop 1 | Empty  | A     |
| 1 and 3 match, 2 and 4 match | Loop 1 | Loop 2 | ABAB  |
| 1 and 2 match, 3 and 4 match | Loop 1 | Loop 3 | AABB  |
| 1, 2 and 3 match             | Loop 1 | Loop 4 | AAAB  |
| Anything else                | Loop 1 | Loop 4 | AAAB  |

The last row can't be exact: two sequences can't hold three or four different
bars. The manual's C0 example is one of these. For those kits, the sequencer
says once, when it's opened: "This beat used loop conditions. A and B can't
repeat them exactly, so check how it sounds."

Conditions on steps that are off have no sound, so they're ignored. The
migration leaves `trigger_conditions` as it was, and nothing reads it after
that, so the original pattern can still be recovered. Kits without conditions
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

## Plan

Each row is one PR, and each is useful without the next. All wait for #953
and the sequencer PR.

| PR  | What                                                                    | Size | Done when                                                                             |
| --- | ----------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------- |
| 1   | Sequences A and B, play order, converting saved conditions (runs alone) | L    | Each order plays, saves and undoes, and tests cover every row of the conversion table |
| 2   | Pad states and sizes, visible swing, transport line                     | M    | Every state reads in both themes, and the slice strip still lines up with the pads    |
| 3   | Row names, waveforms, solo, trying samples                              | M    | Trying a sample saves nothing, and stereo pairs stay one row                          |
| 4   | Changing kits at the bar line                                           | M    | An e2e test steps through three kits while playing, with no lost steps                |

PR 1 comes first because the grid's layout depends on it. It also updates the
"Multiple patterns per kit" non-goal in
[`product-requirements.md`](product-requirements.md) to allow two. PR 2 is
mostly appearance.

Each PR updates the manual and screenshots, adds its counts to
`tests/perf/budgets.ts`, and tags its tests: UC-30 for sequences, pads and
transport, UC-32 for solo and trying samples, UC-18 for changing kits. PR 1
rewrites UC-31 from trigger conditions to sequences A and B, and rewrites the
manual's C0 example.

## Not included

- Replacing the steps with waveforms or a style map. Pete ruled out moving
  away from XOX.
- The rest of the earlier "beat keeps playing" mockup: a kit list beside the
  editor, holding a voice across kits, and saving a mix as a new kit.
- More than two sequences, or sequences shared between kits. Pete asked for
  "at most, A and B".
- Hits off the 16th-note grid, probability, and writing beats to the card.

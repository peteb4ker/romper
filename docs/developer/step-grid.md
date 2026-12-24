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
two of its decisions: rows get names, not only numbers (Q3), and the
transport moves above the grid.

## Already being built

The five-improvements sequencer PR adds soft, normal and hard steps, swing,
drag to paint, clearing and copying rows, steadier timing (#900), starter
beats, and a setting that carries a beat from kit to kit. This spec draws
those features and doesn't define them again. Where that PR and this spec
differ on a gesture or a key, the PR wins.

## What changes

### 1. Four loops you can see and edit

A step can already play on only some passes of a four-loop cycle. To set
that up today you right-click it and choose from a list such as `3:4`, and
nothing shows a whole pass at once.

- Five tabs sit above the grid: **Every loop**, **Loop 1**, **Loop 2**,
  **Loop 3** and **Loop 4**. Each has a small picture of its steps. While the
  beat plays, the current loop's tab says **Playing**.
- **Every loop** is the grid as it is now, and the view a kit opens in.
  Turning a step on makes it play in all four loops. Turning it off removes
  it from all four.
- In a **loop view**, turning a step on or off changes only that loop. Steps
  that play only in other loops show as outlines. A step turned off in its
  last loop is off.
- Choosing a tab never changes what's playing.
- Strength and slice belong to the step, so changing them in a loop view
  changes them in every loop the step plays in. A line under the grid says
  "Turning steps on or off here changes loop 4 only."
- Steps that skip a loop show four dots, filled for the loops they play in.
- The step options replace the list of conditions with four switches,
  "Plays on loops 1 2 3 4". Slice options stay as they are.
- Edits join the kit's undo history, as `SEQUENCE_EDIT` does now.

This is one pattern with four passes. It doesn't add patterns to a kit.

### 2. Pads you can read at a glance

| State                | Looks like                                               |
| -------------------- | -------------------------------------------------------- |
| Off                  | Dark cap, alternating shade by beat, as now              |
| Soft                 | Dim cap with an outline in the voice's color             |
| Normal               | Full voice color                                         |
| Hard                 | Full voice color, a bright bar along the top, and a glow |
| Firing               | The whole cap flashes                                    |
| Won't play this loop | Faded, while the beat plays                              |
| Plays in other loops | Outline only, in a loop view                             |

Every state differs by shape or brightness as well as color. The other
marks keep the places the UX review gave them (its table D2): slice number
in the center, lock top right, length along the bottom. The loop dots move
from the top left to the bottom center, above the length bar.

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

Play, BPM, swing and the carry setting sit in one line
above the loop tabs. The tabs replace the four-dot loop indicator.

### Keys

| Key        | In the grid |
| ---------- | ----------- |
| `0`        | Every loop  |
| `1` to `4` | Loop 1 to 4 |

Everything else keeps its key: Space, Enter, arrows, `C`, the slicer keys,
undo and `?`. Mute, solo and the next-sample arrow are buttons you can reach
with Tab. A pad's accessible name gives its voice, step, strength and loops,
for example "Snare, step 15, normal, plays on loop 4".

With reduced motion on, pads change color as they fire but don't fade.

## Design

### Storing loops

`kits.trigger_conditions` holds null or an `A:B` string per step, which can
say "loop 4" or "loops 1 and 3" but not "loops 1, 2 and 3".

- Add one more form: four characters, one per loop, such as `1110`.
- Keep writing null and the six `A:B` values wherever they say the same
  thing. Existing patterns are read and saved unchanged.
- One pair of functions, `loopsOf(condition)` and `conditionFor(loops)`,
  sits beside `shouldTrigger`. The grid, tabs, dots, playback and step
  options all use it.
- No migration is needed, because the column is JSON text. Main accepts any
  string there today, so this work adds a check on the value.
- An older Romper opening such a kit wouldn't play the steps that use the
  new form. It keeps them unless you edit them.

### Drawing

- The playhead must not redraw the grid. A step change touches the pads in
  the old and new columns only, and the tabs redraw on an edit or a loop
  change.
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

## Open: shared sequences

Pete asked on 2026-12-24 whether the idea was five sequences used across all
kits, rather than one loop per kit. As specified it's one pattern per kit,
and the five tabs are views of it. Pete hasn't said yet whether to add
shared sequences too.

If so, a small set of numbered sequences would sit in the transport
line, separate from any kit, and any of them could play on any kit. That
would need:

- a table for sequences and new IPC channels, in a PR that runs alone;
- a rule for which plays when you open a kit: its own pattern or the chosen
  sequence;
- a decision on whether it replaces the carry setting, which does part of
  the same job;
- a change to the "Multiple patterns per kit" non-goal's wording in
  [`product-requirements.md`](product-requirements.md), to say what's now
  allowed.

Nothing in the plan below depends on the answer. A shared sequence would use
the same grid, loops and pads.

## Plan

Each row is one PR, and each is useful without the next. All wait for #953
and the sequencer PR.

| PR  | What                                                | Size | Done when                                                                                       |
| --- | --------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------- |
| 1   | Loop tabs, loop views and the step options switches | M    | Any set of loops can be set, saved, undone and heard, and old conditions play exactly as before |
| 2   | Pad states and sizes, visible swing, transport line | M    | Every state reads in both themes, and the slice strip still lines up with the pads              |
| 3   | Row names, waveforms, solo, trying samples          | M    | Trying a sample saves nothing, and stereo pairs stay one row                                    |
| 4   | Changing kits at the bar line                       | M    | An e2e test steps through three kits while playing, with no lost steps                          |

PR 1 comes first because it adds the most: it makes trigger conditions
something you can see. PR 2 is mostly appearance.

Each PR updates the manual and screenshots, adds its counts to
`tests/perf/budgets.ts`, and tags its tests: UC-31 for loops, UC-30 for pads
and transport, UC-32 for solo and trying samples, UC-18 for changing kits.

## Not included

- Replacing the steps with waveforms or a style map. Pete ruled out moving
  away from XOX.
- The rest of the earlier "beat keeps playing" mockup: a kit list beside the
  editor, holding a voice across kits, and saving a mix as a new kit.
- Hits off the 16th-note grid, probability, and writing beats to the card.

---
layout: manual
title: Step Sequencer
prev_page:
  url: /manual/kit-editor
  title: Kit Editor
next_page:
  url: /manual/syncing
  title: Syncing
---

The step sequencer lets you audition all four voices together in a rhythmic pattern. Rather than clicking individual play buttons, you can program a looping 16-step sequence that plays your kit's samples in context -- hear how a kick, snare, hi-hat, and clap work together before syncing to the Rample.

Toggle the sequencer with the **Show/Hide Sequencer** button at the bottom of the kit view, or press `S`.

![Step sequencer]({{ site.baseurl }}/images/manual/step-sequencer.png)

## Grid Basics

The sequencer is a **4-row, 16-step grid** representing one bar of 16th notes:

- Each row corresponds to one voice (Voice 1 through 4, top to bottom)
- Click any step to toggle it on or off, or drag across steps to change several at once. Starting on an off step turns steps on; starting on a lit one turns them off
- Click a row's number to copy the row to another voice or clear it. A copy takes the steps, their strengths, trigger conditions and slices
- Active steps light up in the voice's color
- Off steps alternate shade every 4 steps (one beat), like the step groups on a TR-808, and the ruler above the grid numbers the steps with each beat's first step in bold
- The pads grow with the window, up to 48 px wide
- Press `?`, or click the **⌨ ?** button under the transport, for every sequencer shortcut

## Transport Controls

![Transport controls]({{ site.baseurl }}/images/manual/transport-controls.png){: .img-left}

On the left side of the sequencer:

- **Play/Stop button** -- Start or stop playback (or press `Space`). The button glows orange while playing. Stopping silences every voice at once, including long samples that are still ringing
- **BPM control** -- Set the tempo (30--180 BPM). Type a value, scroll over the field, or use the up/down arrow keys; hold Shift to change it by 10
- **Swing** -- How late every second step plays, from 50 (straight) to 75. Around 54 to 58 is a light shuffle, and 66 is close to triplets. It's saved with the kit
- **Loop indicator** -- Four dots show which of four loops is playing. Trigger conditions (see below) count these loops
- **Beat** -- [Starter beats, clear, and keeping a beat](#starter-beats) from kit to kit

During playback the current step's whole column lights up, a light runs along the ruler, and each step flashes as it fires. A step whose condition isn't met this loop stays dark, so you can see conditions at work. The row's number chip flashes with it.

## Step Strength

A step can be **soft**, **normal** or **hard**. New steps are normal. To change one, `Shift`+click it, press `A` on the focused step, or right-click it and choose under **Strength**.

A soft step is part-filled, and a hard one has a bold edge. Hard steps play at the voice's level; normal and soft ones play quieter. To make the strength pick a different sample as well, set the voice's sample mode to **Vel**.

Beats made before strength was added show as normal steps, so they play a little quieter than they used to.

## Starter Beats

![Beat menu]({{ site.baseurl }}/images/manual/beat-menu.png){: .img-right}

The **Beat** button under the transport has six beats to start from, such as **Four on the floor** and **Boom bap**. Choosing one replaces the kit's steps and clears its trigger conditions. The tempo and swing stay as they are.

If a voice's name says it's a kick, snare or hi-hat, it gets that part. Voices without such a name get the parts that are left, in order: kick, snare, hat, percussion.

**Clear all steps** empties the grid. Both can be undone.

## Keeping a Beat Between Kits

Turn on **Keep this beat when I change kits** in the **Beat** menu to hear one beat with different kits. When you step to the previous or next kit, the sequencer plays on with the same steps, trigger conditions, tempo and swing, using the new kit's samples. It works best when each kit has the same instruments on the same voices. It's off until you turn it on.

A bar above the grid says whose beat is playing. The new kit's own beat isn't changed unless you ask:

- **Use in A1** saves the beat in the kit you're on, in place of its own, so you can edit its steps there
- **Show A1's beat** goes back to the kit's own beat

Slices, sample modes, levels and mutes are always the kit's own. With the setting off, changing kits stops the sequencer and shows the new kit's beat.

## Trigger Conditions (Step Logic)

![Condition popover]({{ site.baseurl }}/images/manual/condition-popover.png){: .img-right}

Trigger conditions let you control *which cycles* a step fires on, effectively creating patterns much longer than 16 steps. Right-click any step to open the condition popover, or press `C` on the focused step (the context-menu key and `Shift+F10` work too). In the popover, `Up` and `Down` move between conditions and `Enter` picks one.

Each condition uses an **A:B** format, meaning "fire on the Ath repetition of every B cycles":

| Condition | Meaning | Effective pattern length |
|-----------|---------|--------------------------|
| **All** (default) | Fires every cycle | 16 steps |
| **1:2** | Fires on odd cycles (1st of every 2) | 32 steps |
| **2:2** | Fires on even cycles (2nd of every 2) | 32 steps |
| **1:4** | Fires on the 1st of every 4 cycles | 64 steps |
| **2:4** | Fires on the 2nd of every 4 cycles | 64 steps |
| **3:4** | Fires on the 3rd of every 4 cycles | 64 steps |
| **4:4** | Fires on the 4th of every 4 cycles | 64 steps |

For example, to create a snare that only hits every other bar: activate a step on the snare row and set its condition to **1:2**. To build a fill that only plays on the 4th repetition, use **4:4**. By combining different conditions across steps, you can create evolving patterns up to 64 steps long within the 16-step grid.

Steps with a trigger condition show it as dots: **B** dots with dot **A** filled, so ●○○○ is **1:4** and ○● is **2:2**. Lit steps show the dots along the top; off steps show them in the middle as a reminder. The popover spells each condition out ("Plays on loop 3 of every 4").

## Sample Selection Mode

When a voice has multiple samples loaded, the **Sample** switch (to the right of the step grid) controls which sample plays on each trigger. Click one of its four modes:

- **1st** (first) -- Always plays the first sample in the voice. This is the default
- **Rnd** (random) -- Randomly picks a sample from the voice on each trigger, adding natural variation
- **R-R** (round-robin) -- Cycles through samples in order (1st trigger plays sample 1, 2nd plays sample 2, and so on), then wraps back to the beginning
- **Vel** (velocity) -- Picks the sample by the step's [strength](#step-strength): soft steps play the voice's first samples, and hard steps its last

The Rample has a velocity layer mode too, where the first samples play at the lowest velocities. Romper splits the range evenly between the voice's samples; whether the Rample splits it the same way is unverified on hardware.

Round-robin and random modes are powerful for creating realistic drum patterns -- load multiple kick or hi-hat variations into a single voice and let the sequencer cycle through them automatically.

## Slicer

The slicer plays **parts of a long sample** from each step -- a drum break, a vocal phrase, a chord progression -- the same way the Rample plays a slice when an external sequencer sends it *start point* and *length* (CC x4 and CC x5).

**To slice a sample:**

1. Put a long sample in one of the voice's slots.
2. Click the **✂** button at the right of that voice's sequencer row.
3. A waveform strip appears above the grid, cut into slices, and every lit step in the row shows the slice it plays. Step 1 plays slice 1, step 2 plays slice 2 and so on, so a one-bar loop sliced into 16 plays back as the original loop at its own tempo.
4. Press **Play**, then start changing things.

![Slicer]({{ site.baseurl }}/images/manual/slicer.png)

**To choose what a step plays**, click the step, then click a slice on the waveform. Drag across several slices for a longer hit. Hovering a step shows its slice on the waveform; while the sequencer is stopped, clicking a slice plays it so you can explore the sample by ear (hold Alt/Option while you click or drag to play it without assigning it). The line under the waveform always tells you what to do next.

![Slice strip]({{ site.baseurl }}/images/manual/slice-strip.png)

![Slice step options]({{ site.baseurl }}/images/manual/slice-step-options.png){: .img-right}

On a slice row, clicking a lit step **selects** it; clicking the selected step again turns it off. The scroll wheel over a step moves it to the previous or next slice (Shift + scroll changes its length), and right-clicking a step lets you type a slice number, change the length, make it random, or lock it.

**Slices** sets how many equal parts the sample is cut into: /8, /12, /16, /24, /32, /48, /64 or /128. It applies to the whole kit. Changing it never loses anything -- switch back and your slices are exactly where they were -- so trying another division is a quick way to find something new.

### Happy accidents

![Roll options]({{ site.baseurl }}/images/manual/slice-roll-options.png){: .img-right}

- **🎲 Roll** gives the row's steps random slices. The result stays put, so when something great comes up, keep it. **Undo** takes back the last roll, or any other change to steps, trigger conditions or slices.
- **Amount** (in the ▾ menu next to Roll) decides how much a roll changes: 25% nudges the pattern, 100% rewrites it.
- **Lock** a step (right-click, or `L`) to keep it while you roll everything else -- for example, keep the kick on step 1.
- **Random slice each time** (right-click, or `R`) makes a step pick a new slice every time it plays, shown as a dice on the step, so the pattern never repeats exactly.
- **Vary length** (also in the ▾ menu) makes rolls and random steps pick a random length too, up to the length you choose.

Slicing works together with everything else: trigger conditions still decide *whether* a step plays, and the sample mode (1st / Rnd / R-R / Vel) still decides *which* slot plays -- the slice is then taken from that slot. Sample mode **Rnd** plus random slices gives the most surprising results.

**Note**: Like the rest of the sequencer, slicing is a preview inside Romper. It is not written to the SD card. To play slices on the Rample, sequence **start point** (CC x4) and **length** (CC x5) from your external sequencer, with SLICER set to the same division.

## Voice Volume and Mute

![Voice controls]({{ site.baseurl }}/images/manual/voice-controls.png){: .img-left}

Each voice has a **Level** slider on the right side of its row, with its value beside it. Drag the slider to adjust that voice's playback volume (0--100%). It applies to the sequencer and to samples you play from the kit editor, from the next sample played. Level changes are saved to the kit.

**Note**: Voice volume only affects preview playback in Romper -- it is **not written to the SD card** during sync. If you need volume adjustments that carry over to the Rample hardware, use the per-sample [gain control]({{ site.baseurl }}/manual/kit-editor#gain-control) in the Kit Editor, which is baked into each WAV file on sync.

The **M** button next to the row's number mutes that voice. It sits apart from the saved settings on the right because it's a performance control. When muted:

- The voice is silenced during sequencer playback
- The **M** lights up and the row's steps fade; the row's controls stay at full strength
- Mute state is session-only and resets when you reopen the kit

Muting is useful for isolating voices -- mute everything except the hi-hat to focus on its pattern, or mute a voice temporarily while adjusting the others.

## Stereo Linked Channels

When two voices are configured for stereo playback (e.g., Voices 1+2 or Voices 3+4), the sequencer automatically combines them into a **single stereo row**. The primary voice's label changes to show the pairing (e.g., "1+2"), and the secondary voice's row is hidden. Steps, trigger conditions, volume, mute, and sample mode all control both channels together through the primary voice's row.

## Persistence

Sequencer patterns, step strengths, trigger conditions, BPM, swing, levels, sample modes, and slicer settings are all saved per-kit in the database. Your patterns persist across sessions. Voice mutes are session-only.

If an edit can't be saved (a step, a trigger condition, the BPM, the swing, a level, a sample mode, a slice, the slice division or a slicer setting), it goes back to what was saved and a message says so; try again. A quick run of edits that all fail, such as scrolling the BPM, gives one message.

## Example: Building a Pattern with the C0 Factory Kit

This example uses the factory default **C0** kit to demonstrate steps, trigger conditions, sample selection modes, and volume controls working together. Try recreating this pattern and pressing play to hear how it sounds.

![Step sequencer example pattern]({{ site.baseurl }}/images/manual/step-sequencer-example.png)

Here's what's programmed in each voice:

- **Voice 1 (Kick)** -- A single hit on step 1 with a **3:4** trigger condition, so it only fires on the 3rd of every 4 cycles. Sample mode is set to **Rnd** (random) to vary which kick sample plays each time.
- **Voice 2 (Hi-Hat)** -- Every step active, creating a driving hi-hat rhythm. No trigger conditions, so it plays every cycle. Sample mode is **Rnd** for subtle variation between hits.
- **Voice 3 (Snare)** -- Two hits using different trigger conditions: step 1 with **2:4** (fires on the 2nd cycle) and step 9 with **4:4** (fires only on the 4th cycle). This creates a snare pattern that evolves over 4 bars. Sample mode is **Rnd**.
- **Voice 4 (Clap)** -- A single hit on step 1 with a **1:4** condition, so it only sounds on the 1st of every 4 cycles. Sample mode is **Rnd**.

**What to listen for**: Because each voice uses different trigger conditions across a 4-cycle span, the pattern evolves over 4 bars before repeating. The kick appears only on bar 3, the snare shifts between bars 2 and 4, and the clap anchors bar 1 -- all while the hi-hat drives steadily underneath. Watch the **loop indicator** under the BPM and swing to follow which bar you're on.

**To recreate this pattern:**

1. Open the **C0** kit and press `S` to show the sequencer
2. Click steps to activate them in each row (refer to the screenshot above)
3. Right-click each step that needs a condition (or press `C` on it) and select the appropriate **A:B** value
4. Click **Rnd** in each row's **Sample** switch
5. Press **Play** and listen to the pattern evolve over 4 cycles

## Keyboard Shortcuts

| Action | Shortcut |
|--------|----------|
| Show/hide sequencer | `S` |
| Play / stop | `Space` |
| Toggle step | `Enter` |
| Change a step's strength | `A`, or `Shift`+click |
| Turn several steps on or off | Drag |
| Step options (strength, condition, slice) | `C`, or right-click |
| Navigate steps | Arrow keys |
| Undo / redo a step, condition or slice edit | `Cmd+Z` / `Cmd+Shift+Z` (`Ctrl+Z` / `Ctrl+Y`) |
| Close step options, then the slicer, then the kit | `Escape` |
| All sequencer shortcuts | `?` |
| Previous / next slice (slice rows) | `[` / `]` |
| Shorter / longer slice (slice rows) | `{` / `}` |
| Random slice each time (slice rows) | `R` |
| Lock step (slice rows) | `L` |
| Roll slices (slice rows) | `D` |
| Undo the last roll | `Cmd+Z` / `Ctrl+Z` |

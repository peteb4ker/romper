---
layout: manual
title: Step Sequencer
description: "Try a kit in a beat: steps, strength, swing, sequences A and B, sample modes and the slicer."
prev_page:
  url: /manual/kit-editor/
  title: Kit Editor
next_page:
  url: /manual/syncing/
  title: Syncing
---

The step sequencer lets you audition all four voices together in a rhythmic pattern. Rather than clicking individual play buttons, you can program a looping 16-step sequence that plays your kit's samples in context -- hear how a kick, snare, hi-hat, and clap work together before syncing to the Rample.

Open the sequencer with the bar at the bottom of the kit view, and hide it with the small arrow at its top right. `S` does both.

![Step sequencer]({{ site.baseurl }}/images/manual/step-sequencer.png)

## Grid Basics

The sequencer is a **4-row, 16-step grid** representing one bar of 16th notes:

- Each row corresponds to one voice (Voice 1 through 4, top to bottom)
- Click any step to toggle it on or off, or drag across steps to change several at once. Starting on an off step turns steps on; starting on a lit one turns them off
- Active steps light up in the voice's color
- Off steps alternate shade every 4 steps (one beat), like the step groups on a TR-808, and the ruler above the grid numbers the steps with each beat's first step in bold
- The pads grow with the window. In a narrow window, scroll sideways to reach the controls on the right
- Press `?`, or click the keyboard button above the grid, for every sequencer shortcut

During playback the current step's whole column lights up, a light runs along the ruler, and each step flashes as it plays. If the grid is showing the sequence that isn't playing, none of this shows; look at the [A and B buttons](#sequences-a-and-b) instead.

## Rows

![Sequencer rows]({{ site.baseurl }}/images/manual/sequencer-rows.png){: .img-right}

Each row starts with what it plays:

- **Number** -- Lights up when the voice plays. Click it to copy the row to another voice or clear it. A copy takes the steps, their strengths and slices
- **Name and waveform** -- The voice's name and the sample it's playing. Click it to hear that sample
- **›** -- Tries the voice's next sample in the beat (below)
- **M** and **S** -- [Mute and solo](#mute-and-solo)

### Trying other samples

Click **›** to hear the beat with the voice's next sample. The row shows which one you're on, such as "2 of 3", and after the last it goes back to the first. Nothing is saved, and the voice goes back to its sample mode when you choose one or open another kit.

To keep the sample, click the row's number and choose **Make it the first sample**. It moves to the voice's first slot, which you can undo. This needs an editable kit. **Stop trying it**, in the same menu, goes back without changing anything.

## Transport Controls

![Transport controls]({{ site.baseurl }}/images/manual/transport-controls.png)

Above the grid:

- **Play/Stop button** -- Start or stop playback (or press `Space`). The button turns orange while playing. Stopping silences every voice at once, including long samples that are still ringing
- **BPM control** -- Set the tempo (30--180 BPM). Drag the number up or down, scroll over it, or click it to type a value or use the up/down arrow keys. Hold Shift with scroll or the arrow keys to change it by 10
- **Swing** -- How late the even steps (2, 4, 6 and so on) play, from 50 (straight) to 75. Change it the same ways as the BPM. Around 54 to 58 is a light shuffle, and 66 is close to triplets. The pads that play late move to the right with it. A beat with hits only on odd steps sounds the same at any swing, and a message says so when you turn it up. It's saved with the kit
- **Beat** -- [Starter beats, clear, and keeping a beat](#starter-beats) from kit to kit

## Sequences A and B

![Sequences A and B]({{ site.baseurl }}/images/manual/sequences.png)

A kit has two sequences, **A** and **B**, and an order to play them in. Use B for a variation or a fill.

- **A** and **B** -- Choose the sequence you see and edit, or press `1` or `2` in the grid. While a sequence plays, its letter lights up and a small playhead runs across its picture, whichever one you're looking at
- **Copy A to B** -- Replaces B with a copy of A. While you're looking at B, the button reads **Copy B to A**
- **Order** -- Each letter is one bar, and the bar that's playing lights up. A new order starts at the next bar

| Order           | Plays                 |
| --------------- | --------------------- |
| **A** (default) | A every bar           |
| **B**           | B every bar           |
| **ABAB**        | A and B in turn       |
| **AABB**        | A twice, then B twice |
| **AAAB**        | A three times, then B |

- **Follow** -- Shows whichever sequence is playing. It's off by default, so the grid doesn't change while you're editing it

B starts as a copy of A, the first time you show it or choose an order that uses it. After that, changing one doesn't change the other. Steps, strengths and slices belong to a sequence; tempo, swing, sample modes and levels are shared by both. You can undo a copy.

**Beats made with trigger conditions**: Romper used to have conditions such as **1:2**, which made a step play only on some loops. Sequences replace them. Romper turns those beats into A, B and an order that plays the same bars. A beat with more than two different bars, or bars in an order that isn't in the list, can't be kept exactly. The sequencer then shows a note asking you to check how it sounds.

## Step Strength

![Step options]({{ site.baseurl }}/images/manual/step-options.png){: .img-right}

A step can be **soft**, **normal** or **hard**. New steps are normal. To change one, `Shift`+click it, press `A` on the focused step, or right-click it (or press `C`) and choose under **Strength**.

A soft step is a pale pad, a normal one is full color, and a hard one has a bright bar along the top. Hard steps play at the voice's level; normal and soft ones play quieter. To make the strength pick a different sample as well, set the voice's sample mode to **Vel**.

Beats made before strength was added show as normal steps, so they play a little quieter than they used to.

## Starter Beats

![Beat menu]({{ site.baseurl }}/images/manual/beat-menu.png){: .img-right}

The **Beat** button has six beats to start from, such as **Four on the floor** and **Boom bap**. Choosing one replaces the steps of the sequence you're looking at. The tempo and swing stay as they are.

If a voice's name says it's a kick, snare or hi-hat, it gets that part. Voices without such a name get the parts that are left, in order: kick, snare, hat, percussion.

**Clear all steps** empties the sequence you're looking at. Both can be undone.

## Changing Kits While Playing

The beat goes on when you step to the previous or next kit (`,` and `.`, or the arrows in the header). The new kit opens at once, and its sounds start at the next bar. Until then the sequencer says, for example, "Playing A0 until the next bar". If the new kit's samples are still loading at that point, the old kit plays on for up to four bars.

The new kit plays its own beat at its own tempo, unless you keep the beat. Going back to the Kit Browser stops the sequencer.

## Keeping a Beat Between Kits

Turn on **Keep this beat when I change kits** in the **Beat** menu to hear one beat with different kits. When you step to the previous or next kit, the sequencer plays on with the same sequences, order, tempo and swing, using the new kit's samples. It works best when each kit has the same instruments on the same voices. It's off until you turn it on.

A bar above the grid says whose beat is playing. The new kit's own beat isn't changed unless you ask:

- **Use in A1** saves the beat in the kit you're on, in place of its own, so you can edit its steps there
- **Show A1's beat** goes back to the kit's own beat

Slices, sample modes and levels are always the kit's own.

## Sample Selection Mode

When a voice has multiple samples loaded, the **Sample** switch (to the right of the step grid) controls which sample plays on each trigger. Click one of its four modes:

- **1st** (first) -- Always plays the first sample in the voice. This is the default
- **Rnd** (random) -- Randomly picks a sample from the voice on each trigger, adding natural variation
- **R-R** (round-robin) -- Cycles through samples in order (1st trigger plays sample 1, 2nd plays sample 2, and so on), then wraps back to the beginning
- **Vel** (velocity) -- Picks the sample by the step's [strength](#step-strength): soft steps play the voice's first samples, and hard steps its last

The Rample has a velocity layer mode too, where the first samples play at the lowest velocities. Romper splits the range evenly between the voice's samples; whether the Rample splits it the same way is unverified on hardware.

Round-robin and random modes are powerful for creating realistic drum patterns -- load multiple kick or hi-hat variations into a single voice and let the sequencer cycle through them automatically.

## Slicer

The slicer plays **parts of a long sample** from each step -- a drum break, a vocal phrase, a chord progression -- the same way the Rample plays a slice when an external sequencer sends it _start point_ and _length_ (CC x4 and CC x5).

**To slice a sample:**

1. Put a long sample in one of the voice's slots.
2. Click the **✂** button at the right of that voice's sequencer row.
3. A waveform strip appears above the grid, cut into slices, and every lit step in the row shows the slice it plays. Step 1 plays slice 1, step 2 plays slice 2 and so on, so a one-bar loop sliced into 16 plays back as the original loop at its own tempo.
4. Press **Play**, then start changing things.

![Slicer]({{ site.baseurl }}/images/manual/slicer.png)

**To hide or show the slicer**, click **✂** on that row again. Hiding it changes nothing you hear: the steps keep their slice numbers and keep playing slices, and you can turn them on and off as usual. **✂** is colored on every sliced voice, and has a background while its slicer is showing. Kits open with the slicer hidden.

**To play whole samples again**, clear **Slice** in the slicer. Your slices are kept, so checking it again brings them back.

**To choose what a step plays**, click the step, then click a slice on the waveform. Drag across several slices for a longer hit. Hovering a step shows its slice on the waveform; while the sequencer is stopped, clicking a slice plays it so you can explore the sample by ear (hold Alt/Option while you click or drag to play it without assigning it). The line under the waveform always tells you what to do next.

![Slice strip]({{ site.baseurl }}/images/manual/slice-strip.png)

![Slice step options]({{ site.baseurl }}/images/manual/slice-step-options.png){: .img-right}

While the slicer is showing, clicking a lit step on a sliced row **selects** it; clicking the selected step again turns it off. The scroll wheel over a step moves it to the previous or next slice (Shift + scroll changes its length), and right-clicking a step lets you type a slice number, change the length, make it random, or lock it.

**Slices** sets how many equal parts the sample is cut into: /8, /12, /16, /24, /32, /48, /64 or /128. It applies to the whole kit. Changing it never loses anything -- switch back and your slices are exactly where they were -- so trying another division is a quick way to find something new.

### Happy accidents

![Roll options]({{ site.baseurl }}/images/manual/slice-roll-options.png){: .img-right}

- **🎲 Roll** gives the row's steps random slices. The result stays put, so when something great comes up, keep it. **Undo** takes back the last roll, or any other change to steps or slices.
- **Amount** (in the ▾ menu next to Roll) decides how much a roll changes: 25% nudges the pattern, 100% rewrites it.
- **Lock** a step (right-click, or `L`) to keep it while you roll everything else -- for example, keep the kick on step 1.
- **Random slice each time** (right-click, or `R`) makes a step pick a new slice every time it plays, shown as a dice on the step, so the pattern never repeats exactly.
- **Vary length** (also in the ▾ menu) makes rolls and random steps pick a random length too, up to the length you choose.

Slicing works together with everything else: the steps still decide _when_ the voice plays, and the sample mode (1st / Rnd / R-R / Vel) still decides _which_ slot plays -- the slice is then taken from that slot. Sample mode **Rnd** plus random slices gives the most surprising results.

**Note**: Like the rest of the sequencer, slicing is a preview inside Romper. It is not written to the SD card. To play slices on the Rample, sequence **start point** (CC x4) and **length** (CC x5) from your external sequencer, with SLICER set to the same division.

## Voice Volume

![Voice controls]({{ site.baseurl }}/images/manual/voice-controls.png){: .img-left}

Each voice has a **Level** slider on the right side of its row, with its value beside it. Drag the slider to adjust that voice's playback volume (0--100%). It applies to the sequencer and to samples you play from the kit editor, from the next sample played. Level changes are saved to the kit.

**Note**: Voice volume only affects preview playback in Romper -- it is **not written to the SD card** during sync. If you need volume adjustments that carry over to the Rample hardware, use the per-sample [gain control]({{ site.baseurl }}/manual/kit-editor/#gain-control) in the Kit Editor, which is baked into each WAV file on sync.

## Mute and Solo

**M** mutes a voice, and **S** solos it: only soloed voices play. Solo a second voice to hear both. A soloed voice plays even if it's muted. Silent rows fade, and their controls stay at full strength.

Mute and solo aren't saved, and they reset when you open another kit. Muting or soloing doesn't stop you from playing a sample by clicking it.

## Stereo Linked Channels

When two voices are configured for stereo playback (e.g., Voices 1+2 or Voices 3+4), the sequencer automatically combines them into a **single stereo row**. The primary voice's label changes to show the pairing (e.g., "1+2"), and the secondary voice's row is hidden. Steps, volume, mute, solo and sample mode all control both channels together through the primary voice's row.

## Persistence

Both sequences, their order, step strengths, BPM, swing, levels, sample modes, and slicer settings are all saved per-kit in the database. Your patterns persist across sessions. Mutes, solos, the sample you're trying and **Follow** aren't saved.

If an edit can't be saved (a step, the order, the BPM, the swing, a level, a sample mode, a slice, the slice division or a slicer setting), it goes back to what was saved and a message says so; try again. A quick run of edits that all fail, such as scrolling the BPM, gives one message.

## Example: A Four-Bar Beat

This beat plays the same bar three times, then a fill. You need a kit with a kick, a snare, a hi-hat and a percussion sound on voices 1 to 4.

1. Open the kit and press `S` to show the sequencer. Set **BPM** to 92 and **Swing** to 57
2. Fill in sequence A:
   - **Kick** on steps 1, 7 and 11, with step 1 hard
   - **Snare** on 5, 8, 10 and 13, with 5 and 13 hard and 8 and 10 soft
   - **Hats** on every odd step, with 3, 7, 11 and 15 soft
   - **Percussion** on step 15
3. Choose **B**. It starts as a copy of A. Turn it into the fill:
   - Add a kick on 14, and a snare on 15 and 16, with 16 hard
   - Take out the hats on 13 and 15
   - Add percussion on 7 and 11
4. Choose the order **AAAB** and press **Play**. The fill comes round every fourth bar

![Sequence B of the example]({{ site.baseurl }}/images/manual/step-sequencer-example.png)

Then try the voices' settings. If the snare has a quiet sample first and a loud one last, set its sample mode to **Vel** so the soft steps play the quiet one. **R-R** on the hats takes turns between their samples. Step to another kit to hear its own beat, or turn on **Keep this beat when I change kits** first to hear this one with other sounds.

## Keyboard Shortcuts

| Action                                            | Shortcut                                      |
| ------------------------------------------------- | --------------------------------------------- |
| Show/hide sequencer                               | `S`                                           |
| Play / stop                                       | `Space`                                       |
| Toggle step                                       | `Enter`                                       |
| Change a step's strength                          | `A`, or `Shift`+click                         |
| Turn several steps on or off                      | Drag                                          |
| Show sequence A / B                               | `1` / `2`                                     |
| Step options (strength, slice)                    | `C`, or right-click                           |
| Navigate steps                                    | Arrow keys                                    |
| Undo / redo a step or slice edit                  | `Cmd+Z` / `Cmd+Shift+Z` (`Ctrl+Z` / `Ctrl+Y`) |
| Close step options, hide the slicer, then close the kit | `Escape`                                |
| All sequencer shortcuts                           | `?`                                           |
| Previous / next slice (slice rows)                | `[` / `]`                                     |
| Shorter / longer slice (slice rows)               | `{` / `}`                                     |
| Random slice each time (slice rows)               | `R`                                           |
| Lock step (slice rows)                            | `L`                                           |
| Roll slices (slice rows)                          | `D`                                           |
| Undo the last roll                                | `Cmd+Z` / `Ctrl+Z`                            |

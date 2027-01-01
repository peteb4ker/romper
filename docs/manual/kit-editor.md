---
layout: manual
title: Kit Editor
description: "Add, move and preview samples, set gain, link stereo voices and fix missing files in Romper's Kit Editor."
prev_page:
  url: /manual/kit-browser/
  title: Kit Browser
next_page:
  url: /manual/step-sequencer/
  title: Step Sequencer
---

The Kit Editor view is where you build and audition your kits. It shows all four voices with their sample slots, playback controls, and the step sequencer.

## Opening a Kit

Click any kit card in the Kit Browser to open it. The header shows:

![Kit Details header]({{ site.baseurl }}/images/manual/kit-editor-header.png)

- **LED matrix** -- Scrolls the kit's name as it opens, then shows the kit's ID and its beat: a column for each step, a row for each voice, with the playhead running through it. A sample you play on its own lights its voice's row, and a new tempo shows for two seconds. Click it for the About dialog
- **Back button** -- Returns to the Kit Browser (or press `Escape`)
- **Kit ID and name** -- The bank/slot and editable name field
- **Favorite** -- Click the favorite icon to add the kit to your favorites or remove it (or press `;`, the same key as in the Kit Browser)
- **Modified** -- Shown when the kit has changed since it was last written to the SD card: samples added, moved or deleted, a sample trimmed or tuned, a gain changed, a stereo link changed, or the bank renamed
- **Quarantined** -- A red warning octagon and **Quarantined**, shown when the kit won't be written to the card until it's fixed. The notice above the voices says what's wrong and how to fix it (see [Stereo and Mono Handling](#stereo-and-mono-handling) and [Missing and Unreadable Files](#missing-and-unreadable-files))

  ![Kit Editor header of a quarantined kit]({{ site.baseurl }}/images/manual/kit-editor-header-quarantined.png)
- **Kit navigation** -- Previous/Next arrows to step through kits in order (or use `,` and `.` keys)
- **Locked / Editable switch** -- Turns editing on and off (see below)
- **Scan Kit button** -- Re-analyze samples and refresh voice name detection

### Locked and Editable Kits

Kits imported from an SD card or the factory samples open **Locked**: you can play and sequence them, but not change their samples. Click the switch to make the kit **Editable**. That shows the controls for adding, moving and deleting samples, the gain knobs, and the pencil for renaming voices. Kits you create or duplicate are editable from the start.

## Voice Panels

The main area shows four voice panels, one for each of the Rample's voices. Each panel's number and waveforms are in its voice's color:

![Voice panel]({{ site.baseurl }}/images/manual/voice-panel.png)

- **Voice 1** -- Red
- **Voice 2** -- Yellow
- **Voice 3** -- Green
- **Voice 4** -- Blue

### Voice Header

Each voice panel has a header showing:

- **Voice number and name** -- The name is either manually set or auto-detected from sample filenames (e.g., "Kick", "Snare", "Closed HH")
- **Tune to C** -- Appears when you point at the voice or reach it with the keyboard. Tunes every sample in the voice to one key (see [Tuning a Voice](#tuning-a-voice)). Editable kits only

### Sample Slots

Each voice has up to **12 sample slots**, matching the Rample's 12-layer-per-voice capability. A column on the left numbers the slots 1 to 12. Filled slots show:

- **Play button** -- Click to audition the sample
- **Sample filename** -- Without its extension. A long name is shortened in the middle, so the numbers at its end still show. Hover over the row to see the file's path and format, and whether it's written to the card as it is (**Native**) or converted when you write (**Convertible**): a format the Rample can't play, a stereo file on a voice that isn't linked as stereo, a trim or tuning, or a gain adjustment
- **Gain knob** -- Per-sample volume trim (see [Gain Control](#gain-control) below); editable kits only
- **Delete button** -- Appears when you point at the row or reach it with the keyboard. Remove the sample from this slot; the samples below it move up. Romper asks first unless **Confirm destructive actions** is off in Preferences. Editable kits only
- **Key** -- Only on a sample you've tuned: its key, for example "C", or how many semitones you moved it, for example "+2"
- **Waveform** -- The part of the sample that plays. In an editable kit, click it to [trim and tune](#trimming-and-tuning) the sample
- **File not found** or **Can't be read** -- Shown in place of the waveform when the sample's file is missing or Romper can't read it (see [Missing and Unreadable Files](#missing-and-unreadable-files))

Right-click a sample to show its file in Finder or Explorer, or select it and press `Shift+F10` or the context-menu key.

## Assigning Samples

### Drag and Drop

The primary way to add samples is drag and drop, in an editable kit:

1. Open a file browser window alongside Romper
2. Drag one or more WAV, AIFF, FLAC or MP3 files from your filesystem onto a voice panel: onto its **Drop samples here** slot or onto any of its samples
3. Romper checks each file and adds it to the voice's next free slot

**Rules and limits:**

- WAV (`.wav`), AIFF (`.aif`, `.aiff`, `.aifc`), FLAC (`.flac`) and MP3 (`.mp3`) files that Romper can read are added. Other files are skipped, and a message names them.
- WAV and AIFF files must be uncompressed; any sample rate or bit depth is accepted.
- The Rample plays only WAV files, so AIFF, FLAC and MP3 files are converted to WAV when you write to the card, as are WAV files that aren't 44.1 kHz, 8- or 16-bit PCM. Your files stay as they are.
- A maximum of 12 samples per voice. If you drop more files than the voice has free slots, the rest are skipped, and a message names them. A full voice shows a red outline and "Voice is full (12 samples maximum)" when you drag over it.
- A file that's already in the same voice is skipped, and a message says so. The same file can be used in other voices.
- When a drop skips several files, one message lists them all with the reason for each, for example "kick.wav wasn't added: voice 2 is full (12 samples). Delete one to make room."
- Stereo samples: if you drop a stereo sample on a mono voice that Romper would link automatically, it asks first, for example "kick.wav is stereo. Link voices 1 and 2 as a stereo pair?" Click **Link** to link the pair, or **Keep mono** to keep the voice mono; Romper remembers. A mono sample dropped on a stereo pair is added with a warning, and the kit is quarantined until you fix it. See [Stereo and Mono Handling](#stereo-and-mono-handling).
- New samples always go after the voice's last sample, wherever you drop them.
- Romper stores a reference to each file, not a copy, so keep your sample folders where they are.

### Moving Samples

In an editable kit, drag a sample onto another slot, in the same voice or another one, to move it there. The samples from that slot on shift down to make room, and the gap it leaves closes up.

You can also move the selected sample with the keyboard: `Option` (macOS) or `Alt` (Windows/Linux) with `Up` or `Down` moves it a slot within its voice, and with `Left` or `Right` moves it to the previous or next voice. See [Keyboard Shortcuts]({{ site.baseurl }}/manual/keyboard-shortcuts/#moving-samples).

### Stereo and Mono Handling

The [Rample manual](https://squarp.net/rample/manual/) says "A stereo sample will fill 2 mono voices" and "All layers must be of the same type (mono OR stereo) in a voice". In Romper, stereo is set per voice: a **stereo pair** is two neighbouring voices linked together, voices 1 and 2, 2 and 3, or 3 and 4, and the left voice's samples play in stereo across both voices' outputs. A voice that isn't linked is a **mono voice**; voice 4 always is. A stereo sample is a 2-channel WAV and a mono sample a 1-channel one.

Click the link icon between two neighbouring voices to link them; the left voice shows a **Stereo** badge. Nothing can be added to the right-hand voice while the pair is linked. Romper doesn't link voice 4, a voice that's already in a pair, or a voice whose next voice has samples or is in a pair, and says why, for example "Voices 2 and 3 can't be linked: voice 3 has samples." Click the **Stereo** badge to unlink the pair: the voice keeps its samples, and Romper says what changes, for example "Voices 1 and 2 are unlinked. Voice 1's stereo samples will be written to the card as mono." Linking and unlinking change what the next write puts on the card, so, like other edits, they need the kit to be editable; on a read-only kit the badge shows the pair but doesn't unlink it.

How Romper handles stereo:

1. **A mono voice is always fine.** It can hold any mix of stereo and mono samples. When you write to the card, its stereo samples are mixed down to mono, and while that's so an amber info icon shows beside the voice's name: hover over it to read **Mixed down to mono instead of playing across 2 voices**. The write summary lists it too. Previews play a sample the way the card will: on a mono voice, a stereo sample plays mixed down to mono.
2. **Linking automatically.** When you set up from an SD card, and when you write to the card, Romper links a voice with the next one if every sample on it is stereo, the next voice is empty and not in a pair, and you haven't chosen mono for that voice. The pair shows **Linked automatically**, and the setup or write summary says so. You choose mono for a voice by clicking **Keep mono** when you drop a sample, or by unlinking it; Romper remembers.
3. **Your links stay.** Romper never unlinks a pair. If the next voice is already in a pair, even an empty one, the voice stays mono and its note says why, for example "Voice 1 can't pair with voice 2 because voices 2 and 3 are linked. Unlink them to pair voices 1 and 2."
4. **A stereo pair must be clean, or the kit is quarantined.** A kit is **Quarantined** when a stereo pair holds a mono sample, when the right-hand voice of a pair has samples, or when one of its files can't be read. A quarantined kit isn't written to the card, and its copy already on the card is left exactly as it is: not overwritten and not removed. The kit editor shows the **Quarantined** notice with what's wrong and how to fix it, and the write summary lists it. When you fix it, for example by unlinking the pair or replacing the sample, the next write writes the kit. A WAV that can't be read is found when Romper reads it: when you open the kit, scan it, or write it (see [Missing and Unreadable Files](#missing-and-unreadable-files)).
5. **Scanning changes nothing.** A scan reports what the next write will do: pairs it will link automatically, voices it will mix down to mono, and quarantined kits.
6. **Dropping samples.** If you drop a stereo sample on a mono voice that Romper would link automatically, it asks: "kick.wav is stereo. Link voices 1 and 2 as a stereo pair?" Click **Link**, or **Keep mono** to keep the voice mono. If you drop a mono sample on a stereo pair, it's added with a warning, "kick.wav is a mono sample, but voices 1 and 2 are a stereo pair and expect stereo samples.", the sample is labelled **Mono sample in a stereo pair**, and the kit is quarantined until you fix it.

Each message appears once, when it happens; the notes and labels stay while the state lasts.

The Rample manual doesn't say what the module does with a stereo sample on voice 4, with one on a voice whose next voice has samples, or with a voice that mixes mono and stereo samples, so all of this is Romper's design, unverified on hardware.

When you write to the card:

- A stereo sample on a stereo pair is written as it is.
- A stereo sample on a mono voice is mixed down to mono (the average of its two channels), because a mono voice plays one channel. The write summary lists the voice and marks the bank as needing conversion.
- A mono sample on a mono voice is written as it is. On a stereo pair it quarantines the kit, which isn't written until it's fixed.

### Missing and Unreadable Files

Romper checks a kit's sample files when you open it, so problems show before you write to the card. It reads the files it hasn't read yet, and the ones it last found missing or unreadable, so a file you've put back or replaced is seen too.

- **File not found** -- The sample's file has been moved or deleted. The slot is labelled **File not found**, and a notice above the voices says which file and how to fix it, for example "kick.wav on voice 1 wasn't found: it was moved or deleted. Put it back, or replace or remove the sample. Until then it's skipped when you write to the card." A missing file doesn't quarantine the kit: the rest of the kit is written, and the write summary lists the skipped sample. The notice has a **Scan kit** button: after you put a file back, it checks the kit again, so the label and the notice go, and so does the kit's yellow icon in the Kit Browser. In an editable kit it only checks the files and names voices; it never adds the files in the kit's folder. Beside it, **Remove missing samples** removes the kit's samples whose files are gone, after asking, in a read-only kit too; samples on a drive that isn't connected stay. Your next write also removes them from the card. **Edit > Undo** puts them back. **Find missing files…** searches a folder you choose, and the kit folders in your library, for the missing files, and lists what it found in the notice: **Copy back** puts a copy where a file from your library was, and **Use this file** points a sample you added from elsewhere at the file found. See [Validating Your Store]({{ site.baseurl }}/manual/kit-browser/#validating-your-store) for the details; **Edit > Undo** reverses it.

  ![A missing file: the notice above the voices, and File not found in place of the waveform]({{ site.baseurl }}/images/manual/missing-file.png)

- **Can't be read** -- The file is there, but Romper can't read it (it may be damaged, in an unusual format, or have a header that doesn't match its samples). The slot is labelled **Can't be read**, the kit is **Quarantined**, and the quarantine notice says how to fix it, for example "Romper can't read kick.wav. Replace it with a file Romper can read, or remove it." The kit isn't written until you do.

  ![A file Romper can't read: the quarantine notice, and Can't be read in place of the waveform]({{ site.baseurl }}/images/manual/unreadable-file.png)

Every time you open a kit, Romper checks that each of its files is still there, so a file deleted since you last opened the kit shows as **File not found** straight away. A file it has already read and found fine isn't read again. Writing to the card checks every file too, and records what it finds, so a kit whose file can't be read shows as quarantined in the Kit Browser as soon as the write finishes.

### Voice Names and Kit Type

Romper automatically analyzes sample filenames to suggest voice names. For example, if Voice 1 contains files named `KICK_LOW_01.wav`, `KICK_LOW_02.wav`, etc., Romper labels that voice "Kick".

In an editable kit, you can also name a voice yourself: point at the voice and click the pencil next to its name, type the name, and press `Enter` or click the tick. If the name can't be saved, the voice keeps its old name and a message says so.

The **kit type** (Drum, Loop, Vocal, FX, Synth/Bass) is inferred from the combination of voice names. A kit with voices named Kick, Snare, HiHat, and Clap would be classified as a Drum kit.

Click the **Scan Kit** button (or press `/`) to re-run the analysis at any time. What it does depends on the kit:

- In a locked kit, it rescans the kit's folder in your local store: it adds WAV files that aren't in the kit yet (but not those of samples you deleted), reads their format, and names voices that don't have a name. Names you set stay. It never changes a stereo link; it lists what the next write will do about stereo: pairs it will link automatically, voices it will mix down to mono, and whether the kit is quarantined.
- In an editable kit, it names each voice that has samples but no name, from its first sample's filename. Names you set stay.

## Trimming and Tuning

In an editable kit, click a sample's waveform to open its panel. You can cut the start and end of the sample, tune it to a key, or change its pitch by hand. Each change plays the sample. Your files stay as they are: like gain, the change is made when you [write to the SD card]({{ site.baseurl }}/manual/syncing/), and previews play it.

![A sample's panel: the waveform with a handle at each end, the note it had, and the tuning controls]({{ site.baseurl }}/images/manual/trim-and-tune.png)

- **Trim** -- Drag the handle at either end of the waveform. What's faded isn't kept. At least 50 ms stays, because the [Rample manual](https://squarp.net/rample/manual/) gives that as a sample's "minimum length"; a sample that's already shorter can't be trimmed
- **Tune to C** -- Moves the sample to the nearest C, never more than half an octave, so a low kick stays low. The button then says **Tuned to C**. The arrow beside it opens a menu of every key
- **Original pitch** -- At the top of that menu. It takes the tuning off and keeps the trim. Clicking **Tuned to C** again does the same
- **Sounds like** -- The note Romper hears in the sample. Romper only names a note it's sure of. Hats, claps, many snares and drums whose pitch keeps moving have **No clear note**, and then only − and + are offered. If the note sounds wrong to you, trust your ears and use − and +
- **−** and **+** -- A semitone lower or higher, up to an octave each way. Hold Shift for a tenth of a semitone
- **Reset** -- Takes the trim and the tuning off

Pitch and length change together, as when a tape runs faster: a sample tuned up gets shorter, and one tuned down gets longer.

With the keyboard, `Tab` to a waveform and press `Enter` to open the panel. The arrow keys move a trim handle by a hundredth of the sample (Shift: a thousandth), and `Home` and `End` move it as far as it goes. `Escape`, or a click anywhere else, closes the panel.

If a change can't be saved, the sample goes back to how it was and a message says so; try again.

### Tuning a Voice

Point at a voice and click **Tune to C** in its header to tune all its samples to the same key at once. Each one moves to its own nearest C.

![A voice tuned to C, with the key on each tuned sample]({{ site.baseurl }}/images/manual/tune-voice.png)

Samples without a clear note are left as they are, and a message says how many, for example "Snare: 4 samples tuned to A. 1 without a clear note left as it is." To put the whole voice back, choose **Original pitch** from the arrow's menu, or click **Tuned to C** again. The menu works when only some of the samples are tuned, or they're in different keys. In a narrow window the button shows only the key.

### The Default Key

The buttons offer C until you choose another **Default key** under **Sample Management** in Preferences (`Cmd+,` / `Ctrl+,`). Changing it doesn't retune anything. If you pick another key while a kit is open, both buttons keep offering that one until you close the kit.

C is the default because the Rample manual says, of playing samples over MIDI, that "the midi note 60 (C) will trig with no pitch change". With samples tuned to C, the note you play is then the note you hear (unverified on hardware).

## Gain Control

In an editable kit, each sample slot has a small **gain knob** that lets you trim the volume of individual samples from **-24 dB to +12 dB**. This is useful for balancing samples within a voice -- for example, if one kick hit is louder than the others.

### Using the Gain Knob

- **Drag up/down** to adjust the gain
- **Scroll** the mouse wheel over the knob to nudge the value up or down by 1 dB; hold Shift for finer 0.5 dB steps
- **Click** the knob to reset it to **0 dB** (unity gain)
- Hover over the knob to see the current dB value
- With the keyboard, `Tab` to the knob, then use the arrow keys to change it by 1 dB (Shift: 0.5 dB), `Page Up` / `Page Down` by 6 dB, `Home` / `End` for -24 dB / +12 dB, and `0` for 0 dB

The knob scales up on hover so you can see the arc position clearly, even though it's compact in the sample row.

If Romper can't read a kit's sample details, it says so, and the gain knobs show **–** instead of a value and can't be turned. Reopen the kit to try again.

Gain changes can't be undone with **Undo**; click the knob to go back to 0 dB.

If a gain change can't be saved, the knob goes back to the saved gain and a message says so; try again.

### Gain vs. Voice Volume

Per-sample gain and the [voice volume slider]({{ site.baseurl }}/manual/step-sequencer/#voice-volume) in the step sequencer serve different purposes:

- **Per-sample gain** adjusts the relative loudness of individual samples within a voice. It is **baked into the WAV file** when you [write to the SD card]({{ site.baseurl }}/manual/syncing/), so the Rample hardware plays the sample at the adjusted level
- **Voice volume** controls the overall playback level of an entire voice, in the sequencer and when you play a single sample. It is **not saved to the SD card** -- it only affects preview playback in Romper

When both are active during preview, Romper combines them: the sample plays at its gain-adjusted level, then the voice volume scales the output. On hardware, only the baked-in gain applies -- voice volume has no effect on the Rample.

## Previewing Samples

### Single Sample Playback

Click the **play icon** on any sample row to hear it. While it plays, the icon becomes a stop button; click it to stop. You can also click a sample row to select it, move the selection with the up and down arrow keys, and press `Space` to play it (while the sequencer is hidden).

**Voice choke**: Each voice is monophonic -- when you trigger a new sample on a voice, any previously playing sample on that voice stops automatically. This is meant to mirror the Rample, but the [Rample manual](https://squarp.net/rample/manual/) doesn't describe it, so it's unverified on hardware.

### Step Sequencer

The step sequencer lets you audition all four voices together in a rhythmic pattern. Program a looping 16-step sequence to hear how your kit's samples work together before syncing to the Rample. Toggle it with the **Show/Hide Sequencer** button at the bottom of the kit view, or press `S`.

See the full [Step Sequencer]({{ site.baseurl }}/manual/step-sequencer/) guide for details on the grid, transport controls, sequences A and B, sample selection modes, voice volume, mute and solo, and a walkthrough example.

## Settings stored on the Rample

When you **STORE** a kit on the Rample, the device saves that kit's settings on the card: each voice's level, pitch, filter and other knobs, its layer mode and selected layer, and the kit's mute groups and CV assignments. They can make the kit sound different on the Rample than in Romper's previews.

The **Settings stored on the Rample** section, below the voices, shows what the device saved. Its title says how many knobs moved and when Romper copied the settings from the card. Click it, or press `Enter` or `Space` on it, to see those knobs, each under its voice. A kit with nothing stored has no section.

![The Settings stored on the Rample section, open, with the knobs that moved]({{ site.baseurl }}/images/manual/kit-rample-save.png)

The section reads Romper's latest copy of the card's saved settings, not the card itself. Romper takes a copy when you set up from a card and before each write. It only reads: to change a setting, turn the knob on the Rample and **STORE** the kit again.

A knob counts as moved when it's away from where it probably rests: the middle for most, the start of the sample for **Start** and its full length for **Length**. That's Romper's best guess and hasn't been checked on a Rample yet. Run mode isn't counted, because its resting position isn't known.

Click **Show all values** for everything in the file:

- **Raw values.** The numbers are the ones the Rample stores, not the units or names on its screen. Knobs probably run from 0 to 254, with 127 in the middle, which the small gauge marks with a line. Names with a dotted underline are Romper's best guess at what each value is, with the device's own name beside it.
- **Firmware.** No saved file says which firmware wrote it, so Romper infers it from the card's settings.
- **Mute groups and CV assignments** are shown as stored: a grid of voices for the mute groups (which way round it goes hasn't been checked), and the raw numbers of each CV input's assignment, used when ASSIGN is set to KIT.
- **Other values.** Anything Romper doesn't know yet is listed as the file has it.

## Navigating Between Kits

You don't need to return to the Kit Browser to switch kits. Use:

- **Previous kit**: `,` (comma) key or the left arrow in the header
- **Next kit**: `.` (period) key or the right arrow in the header

Kits come in slot order (A0, A1, ... B0), whatever search or filter you set in the Kit Browser. This lets you quickly compare kits one after another. If the [step sequencer]({{ site.baseurl }}/manual/step-sequencer/#changing-kits-while-playing) is playing, it plays on.

## Undo and Redo

Press `Cmd+Z` (`Ctrl+Z`) to undo and `Cmd+Shift+Z` (`Ctrl+Y`) to redo, or use **Edit > Undo** and **Edit > Redo**. Undo covers:

- Adding, deleting and moving samples (in an editable kit)
- Trimming and tuning samples; tuning a whole voice is one undo
- Step and slice edits in the [step sequencer]({{ site.baseurl }}/manual/step-sequencer/)

Gain, kit and voice names, the Locked/Editable switch and stereo links aren't undoable. The history belongs to the open kit: it's cleared when you open another kit or go back to the Kit Browser. While you're typing in a text field, `Cmd+Z` undoes your typing instead.

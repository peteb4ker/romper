---
layout: manual
title: Syncing
description: "What Romper checks, writes and removes when it writes your library to a Rample SD card."
prev_page:
  url: /manual/step-sequencer/
  title: Step Sequencer
next_page:
  url: /manual/keyboard-shortcuts/
  title: Keyboard Shortcuts
---

Syncing writes your kits' sample files and bank names from Romper's local store to your Rample SD card. This is the step that makes your kits playable on hardware.

## Before You Sync

### Prerequisites

- Your Rample SD card must be inserted and mounted on your computer
- All samples referenced by your kits must be present on your filesystem (Romper stores references, not copies)

### Validation

Before any files are written, Romper checks every sample in your library:

- **File existence** -- The sample file still exists at its original path
- **Usable file** -- The file is a WAV, AIFF, FLAC or MP3 file Romper can read. One the Rample can't play as it is (not a WAV, not 44.1 kHz, or not 8- or 16-bit PCM) passes, and is converted when it's written

A sample that fails is listed in the write summary under "can't be written", with the reason. **Start Write** stays disabled until you tick **Write the other samples and skip these** (or fix the files and open the panel again). If the card already holds an earlier copy of a skipped sample, that copy stays, and the sample's kit stays marked as modified.

A sample you added from the SD card itself is listed there too. Kits point at your files where they are, so writing could delete or replace the only copy. Romper leaves that file, and the folder it's in, as they are. Copy the file to your computer, then add that copy to the kit.

You can catch most of these before you write. Romper checks your library in the background and badges kits with missing files (see [Validating Your Store]({{ site.baseurl }}/manual/kit-browser/#validating-your-store)). A quarantined kit shows a red warning octagon on its card in the [Kit Browser]({{ site.baseurl }}/manual/kit-browser/#kit-status-indicators) and **Quarantined** in the Kit Editor header, and the Kit Editor labels a sample whose file is missing (**File not found**) or can't be read (**Can't be read**), with how to fix it. A missing file is skipped at write; a file that can't be read quarantines its kit. See [Missing and Unreadable Files]({{ site.baseurl }}/manual/kit-editor/#missing-and-unreadable-files).

## The Sync Process

1. Click the **Write** button in the Kit Browser header. The **Write to SD Card** panel opens
2. Check the card folder at the bottom of the panel, or click **Select** (or **Change**) to choose it. Romper remembers it. It won't write to a folder that can't be a card, such as your home folder, the folder your drives appear in (`/Volumes` on a Mac) or one that overlaps your local store, and the panel says why. If the folder has other things in it and nothing that looks like a Rample card, **Start Write** stays disabled until you tick **Write to this folder anyway**
3. Romper checks every sample and shows the write summary: kits and samples per bank (banks with files to convert are marked **convert**) and how many samples will be converted, for their format and for a gain adjustment (for example, "3 samples will be converted (2 for format, 1 for gain)."), quarantined kits and how to fix them, stereo pairs it will link automatically and voices whose stereo samples it will mix down to mono, samples that can't be written, warnings (such as a kit with no sample on voice 1, which the Rample won't open, or samples shorter than the Rample's 50 ms minimum, which are written anyway), and anything on the card that's no longer in your library (a sample you removed, a kit you deleted, a bank you renamed); sync removes it
4. Click **Start Write**. Files are written to the SD card with progress shown in the panel. **Cancel** stops the write after the file in progress; files already written stay on the card, and nothing is removed from it (unless the card filled up, see below). Once every file is written, the panel shows **Removing old kits…** with a count while sync removes what your library no longer has; **Cancel** then stops after the item in progress, and the next write removes the rest
5. Format conversions happen during this step -- for example, a stereo sample on a mono voice is mixed down to mono
6. Bank names are written to the card
7. Romper makes sure everything has reached the card, not just your computer's memory, then the panel shows **Write Complete**, with the number of samples skipped, if any. Click **Close**, and eject the card before you take it out

If a file can't be written (for example, the card is full), the write stops and the panel shows **Write Failed** with the file and the reason. Nothing is removed from the card, unless it filled up. When the error may be temporary, a **Retry** button appears. If the card is taken out, the write stops and says so: put it back in, then write again to finish. If the card stops responding for a minute, the write stops and says so: eject and reinsert the card, then write again.

If the card fills up partway, Romper removes what the summary listed for removal straight away instead of at the end, then carries on. This makes room when, say, you've reordered a kit on a nearly full card. If there's still not enough room, the write stops, and the old files it removed stay removed. Your library isn't changed, so writing to a card with more room puts every kit back.

If you close Romper during a write, it asks first. **Keep Writing** carries on; **Stop and Quit** finishes the file in progress, then quits. The next write does the rest.

If the card isn't the one in the summary (for example, you swapped cards while the panel was open), Romper writes nothing, says so, and shows a new summary to check before you write again.

Each write covers your whole library, not just the kits you changed. Samples that haven't changed since your last write to the card are left alone, so writing again is quicker.

### Checking Every File

Romper goes by each file's size and date to tell that it hasn't changed. If a sample on the card may be damaged (it clicks, sounds wrong or won't play on the Rample), tick **Check every file on the card** before you click **Start Write**. Romper then compares every sample on the card with your library and replaces the ones that differ. This takes longer. The box is clear each time you open the panel.

### What Gets Written

During sync, Romper writes:

- **Sample files** -- each kit is a folder at the root of the card (`A0` to `Z99`), with its WAV files directly inside, the same layout as the Rample factory kits. Each file is named `<voice>-<slot> <name>.wav`, for example `1-01 KICK LOW.wav`: the first character tells the Rample which voice plays it, and the slot number keeps your layers in the order you set in Romper. If a sample has a [gain adjustment]({{ site.baseurl }}/manual/kit-editor/#gain-control), the gain is applied directly to the WAV data as it's written, so the Rample plays it at the correct level. A [trim or tuning]({{ site.baseurl }}/manual/kit-editor/#trimming-and-tuning) is applied the same way
- **Bank names** -- each named bank gets a `<letter> - <name>.rtf` file at the root of the card, as on the factory card
- **Folder structure** -- kit folders are created as needed

Files the Rample can't play as they are, or that are trimmed, tuned or have a gain adjustment, are converted as they're written: AIFF, FLAC and MP3 files become WAVs, other sample rates become 44.1 kHz, other bit depths and float WAVs become 16-bit, and a stereo file on a voice that isn't [linked as stereo]({{ site.baseurl }}/manual/kit-editor/#stereo-and-mono-handling) is mixed down to mono. Your original files aren't changed.

The card ends up matching your library: after everything is written, sync removes kit folders, files inside kit folders, and bank name files that your library no longer has. A [quarantined]({{ site.baseurl }}/manual/kit-editor/#stereo-and-mono-handling) kit is the exception: it isn't written, and its folder on the card is left exactly as it is until you fix the kit. Sync only removes what the write summary listed. If you cancel while files are being written, nothing is removed, unless the card had already filled up. Romper doesn't write or remove anything else. The Rample keeps its own saved kit settings (from **STORE**) in a `_save` folder on the card, which sync never changes; it only reads it to keep a copy (see [Backing Up](#backing-up)).

### Backing Up

Romper doesn't back up your samples on the SD card. It doesn't need to: your library (the local store) is the master copy, and sync rewrites the card to match it, so you can rebuild a card at any time by syncing again.

Back up the **local store folder** instead, with whatever backup you already use. It holds your kits, voice names, sequencer patterns and settings (in its `.romperdb` folder), along with any samples stored there. Samples you added from elsewhere stay where they are, so back those folders up too.

The one thing on the card that only the Rample writes is its `_save` folder (kit settings you saved with **STORE**, and device settings from **SAVE SETTINGS**). Sync never changes it. Romper keeps copies of it in your local store, in `.romperdb/rample-save/`: one from setup, and one from just before each of your last 10 writes, each in a folder named after the date and time (UTC). Romper never puts a copy back on the card; to restore one, copy its files into the card's `_save` folder yourself.

If Romper can't make the copy, the write still goes ahead, and when it finishes the panel says: "Romper couldn't keep a copy of the Rample's saved settings (the card's _save folder) before writing. The write went ahead, and that folder on the card wasn't changed." If the card stops responding while Romper reads `_save`, the write stops before it changes anything on the card.

## Factory Samples

The setup wizard can download the official Squarp factory sample packs into a new local store:

1. Choose **Factory kits** when you set up a local store
2. Romper downloads the official sample archive from Squarp (about 313 MiB)
3. The factory kits appear in your library

They reach the SD card the next time you sync, like any other kit.

Factory samples are a good starting point if you're new to the Rample or want to reset to a known-good state.

## Sync Tips

- **Sync regularly** to keep your SD card up to date with your latest edits
- **Use the Modified filter** in the Kit Browser to see which kits have changed since the last write
- **Leave kits Locked** when you're not editing them, so you don't change them by accident
- **Keep your sample files accessible** -- if you move or delete original sample files, Romper won't be able to copy them to the card during sync
- **Eject safely** -- always use your operating system's safe eject before removing the SD card

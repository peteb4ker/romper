---
layout: manual
title: Getting Started
description: "Install Romper, set up your library from an SD card, Squarp's factory samples or nothing at all, and find your way around."
prev_page:
  url: /manual/
  title: User Manual
next_page:
  url: /manual/kit-browser/
  title: Kit Browser
---

> Romper is designed for users who are already familiar with the Squarp Rample. We recommend reading the [Rample manual](https://squarp.net/rample/manual/) before getting started with Romper, as this guide assumes you understand concepts like banks, kits, voices, and sample layers.

This guide walks you through installing Romper, setting up your local store, and loading your first kits.

## Installation

Download the latest release for your operating system from the [Releases page](https://github.com/peteb4ker/romper/releases):

- **macOS** (Apple silicon) -- `Romper.dmg` (drag to Applications)
- **Windows** (x64) -- `Romper-x.x.x.Setup.exe` (run the installer)
- **Linux** (x64) -- `romper_x.x.x_amd64.deb` (Debian, Ubuntu) or `romper-x.x.x-1.x86_64.rpm` (Fedora, openSUSE), or the `Romper-linux-x64-x.x.x.zip` archive

The macOS build runs on Apple silicon (arm64) Macs only, and the Windows and Linux builds on x64 only. There's no build for Intel Macs or for ARM Windows and Linux.

Romper requires no additional dependencies and works offline. It goes online only to download the factory samples, if you choose to, and on macOS to check for updates.

## First Launch

When you open Romper for the first time, the **Set up your library** screen asks what your library starts with and where to keep it.

### Choosing a Local Store

Romper works on a copy of your kits, kept with its database in a folder on your computer. This is your library, called the **local store** elsewhere in Romper. Your card only changes when you click **Write**.

Under **Start with**, choose where your kits come from. **Keep my library in** starts as `Documents/romper` in your home folder. To put the library somewhere else, type a path, or click **Change…** to pick a folder (Romper puts the library in a `romper` folder inside it, unless its name already ends in `romper`). If you typed the path, Romper asks you to confirm it with **Use This Folder**. The folder must not already hold a library or kit folders, or be on the card you're copying from. You can change both choices until you click **Set Up**, and again if setup stops.

**Start from an SD Card**

If you already have a Rample SD card with kits on it:

1. Insert your SD card and mount it on your computer
2. Click **My Rample's card** and choose the card. Romper shows how many kits it found. To choose a different card, click **My Rample's card** again.
3. Click **Set Up**
4. Romper copies the kit folders at the root of the card (`A0` to `Z99`; a lowercase folder such as `a5` is kit A5) into your library and imports them, naming each voice from its sample filenames. A voice whose samples are all stereo is linked with the next voice automatically when that voice is empty, so they're written back in stereo (see [Stereo and Mono Handling]({{ site.baseurl }}/manual/kit-editor/#stereo-and-mono-handling)). The card's bank names (its `A - Name.rtf` files) become your banks' names, so writing back to the card keeps them. Romper also keeps a copy of the Rample's `_save` folder (see [Backing Up]({{ site.baseurl }}/manual/syncing/#backing-up)). Other folders on the card are ignored.

Your kits then appear in the Kit Browser. If Romper left any samples out or linked any stereo pairs, it tells you first; click **Show My Kits** to go on.

**Start with Factory Kits**

If you're new to the Rample or want a clean starting point:

1. Click **Factory kits**
2. Click **Set Up**
3. Romper downloads Squarp's factory sample archive (about 313 MiB, requires internet), checks that it's the file Romper expects, extracts it into your library and imports the kits. The downloaded archive is deleted afterwards.

This gives you professionally organized kits to explore and learn from. If the download fails, Romper tries again, up to 3 attempts in all. Each attempt starts the download from the beginning.

**Disk space:** Setup checks for at least **1 GB of free space** where your library will be for factory kits, and 500 MB for an SD card import.

**Start with an Empty Library**

If you want to build everything from scratch:

1. Click **No kits yet**
2. Click **Set Up**. The Kit Browser opens on bank A with an **Add Kit** card, which creates your first kit (see [Creating Kits]({{ site.baseurl }}/manual/kit-browser/#creating-kits))

### Stopping Setup

To stop setup while it runs, click **Stop** and confirm. Romper stops the download, copy or import, removes what setup wrote to the folder, and goes back to the setup screen, so you can change your choices and try again. To leave Romper instead, click **Quit Romper**; the setup screen opens again the next time you start it.

If you close the window while setup runs, Romper asks first. **Stop and Quit** removes what it had copied; **Keep Setting Up** carries on. If Romper or your computer stops part way, choose the same folder next time: Romper removes the unfinished kits it copied there, leaves your other files alone, and starts again.

### Recovering an Existing Store

If you've used Romper before and your settings were lost (reinstall, new machine), you can point Romper at your existing library to pick up where you left off. Click **Open an Existing Library…** on the setup screen and choose your library's folder. The folder it's in works too, as long as that holds only one library.

### Switching to Another Local Store

To use a different local store later, choose **File > Change Local Store...**, or open Preferences (`Cmd+,` / `Ctrl+,`), go to **Advanced** and click **Change...**. Choose the library's folder, or the folder it's in, and the Kit Browser reloads from that library. If there's no library there, Romper says so and keeps using the current one.

## The Main Interface

Once setup is complete, you'll see the Kit Browser -- Romper's main view.

The interface has three main areas:

**Header Bar** -- Contains the LED matrix (click it for the About dialog), search, filter toggles (Favorites, Modified), the **Write** button for syncing to an SD card, and the Settings gear.

**Kit Grid** -- The central area showing all your kits as cards, organized by bank. Each card shows the kit ID, alias, voice sample counts, and status indicators.

**Status Bar** -- Fixed at the bottom, showing your local store path, links to the Romper and Rample manuals, and a theme toggle. When Romper's check of your library finds sample files missing or out of step with their kit folders, an item such as "3 kits need attention" also appears; see [Validating Your Store]({{ site.baseurl }}/manual/kit-browser/#validating-your-store).

![Status bar]({{ site.baseurl }}/images/manual/status-bar.png)

**Settings** -- Click the gear in the header, or press `Cmd+,` (macOS) / `Ctrl+,` (Windows/Linux), to open Preferences. **Appearance** sets a light, dark or system theme, and **Advanced** shows the local store path and lets you switch to another local store. With **Confirm destructive actions** on (the default) on the **Sample Management** tab, deleting a sample asks first; turn it off to delete at once. **Default key**, on the same tab, is the key **Tune to** offers first (see [Trimming and Tuning]({{ site.baseurl }}/manual/kit-editor/#trimming-and-tuning)). Romper remembers these settings the next time it opens.

## Connecting Your SD Card

You can connect an SD card at any time, not just during initial setup:

1. Insert your Rample SD card into your computer
2. Click **Write** in the header
3. Romper checks your kits and writes them to the card

For full details on the sync process, see [Syncing]({{ site.baseurl }}/manual/syncing/).

## Troubleshooting Setup

**"No kit folders found"** -- The SD card path you selected doesn't contain the expected folder structure. Rample kits use folders at the root of the card named with a letter from A to Z followed by a number from 0 to 99 (e.g., A0, B1, C12). Make sure you're selecting the correct mounted volume.

**"Not enough disk space"** -- Setup checks for about 1 GB free for factory samples and 500 MB for an SD card import. Free up space at your target location and try again.

**"Cannot write to" the target** -- The target directory isn't writable. Choose a location in your Documents folder or another directory you have write access to.

**"The SD card stopped responding, so setup stopped"** -- The card didn't answer for a minute while Romper was reading it. Setup removes the kits it had copied so far. Eject and reinsert the card, then click **Set Up** to try again.

**"The SD card was taken out, so setup stopped"** -- The card, or its reader, was disconnected while Romper was reading it. Setup removes the kits it had copied so far. Put the card back in, then click **Set Up** to try again.

**"Romper couldn't keep a copy of the Rample's saved settings"** -- Setup couldn't copy the card's `_save` folder into your local store (see [Backing Up]({{ site.baseurl }}/manual/syncing/#backing-up)). Your kits were still set up, and the card wasn't changed. To keep a copy, copy that folder from the card yourself.

**"This folder already holds a Romper library"** -- Choose another folder, or click **Open an Existing Library…** to use the library that's there.

**"This folder already holds kit folders"** -- Romper won't mix your library with kits that are already there. Choose another folder. To start your library from those kits, click **My Rample's card** and choose that folder.

**"Romper didn't finish setting up the library in this folder"** -- Setup stopped part way, so kits are missing. Set up a new library in the same folder to start again.

**"Factory samples download failed after 3 attempts"** -- The connection dropped or stalled each time, and the message says how. Check your internet connection and click **Set Up** to try again. The factory samples download is about 313 MiB and needs a stable connection.

**"Didn't match the expected checksum"** -- Romper refuses an archive that isn't the exact file it expects, and doesn't download it again on its own. The download may have been damaged on the way, or Squarp changed the file on its server. Click **Set Up** to try once more; if it fails the same way, update Romper, or set up from an SD card instead.

**Sample limit notice** -- Rample supports a maximum of 12 samples per voice. If a voice on your card has more, Romper keeps the first 12, and after setup it lists each kit and voice with how many samples were left out, and which files, so you can move them to another voice or kit. Click a line to see its files, and **Show My Kits** to open the Kit Browser.

**Stereo voices** -- After setup, Romper also lists each stereo pair it linked automatically, for example "Kit A0: voices 1 and 2 linked automatically as a stereo pair." Any other voice holding stereo samples stays a mono voice, and its stereo samples are mixed down to mono when you write to the card; the kit editor notes it on the voice. What the Rample does with stereo samples on a voice it can't pair is unverified on hardware.

**"Can't open your library"** -- You moved, renamed or deleted your library's folder, or it's on a drive that isn't connected. Connect the drive (or put the folder back) and click **Try Again**, click **Find Library…** and choose the folder in its new place, or set up a new one. See [Troubleshooting]({{ site.baseurl }}/troubleshooting/#local-store-became-invalid).

## What's Next

Now that Romper is set up, explore the [Kit Browser]({{ site.baseurl }}/manual/kit-browser/) to see how to navigate your library, or jump to [Kit Editor]({{ site.baseurl }}/manual/kit-editor/) to learn about editing kits and assigning samples.

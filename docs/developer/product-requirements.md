<!--
title: What Romper is for
status: current
updated: 2026-12-25
context_size: small
-->

# What Romper is for

Romper is a desktop app for building sample kits for the
[Squarp Rample](https://squarp.net/rample), a four-voice Eurorack sampler. It
is for anyone with a Rample who wants to get the most out of it. Romper is
open source, and isn't developed or endorsed by Squarp.

Without it, making a kit means renaming WAV files, converting them to the
format the Rample reads and sorting them into folders by hand, on a card you
have to put back in the module before you can hear anything. Romper does the
naming, converting and sorting, and plays the kit on your computer.

This page says what Romper should be and what it won't become. What it does
today is in the [use case register](use-cases.md), one entry for each thing
you can do. Problems and ideas are
[GitHub issues](https://github.com/peteb4ker/romper/issues).

## Principles

- **The library is the master copy.** Kits live in a library on your
  computer, and the card is made from it. Everything except reading from and
  writing to a card works without one.
- **Your files are left alone.** A sample you add stays where it is on your
  computer. Romper remembers its place and never changes the file.
- **You see what a write will do before it happens.** The summary lists what
  will be written, converted and removed.
- **The card follows the Rample's rules.** Names, folders and audio format
  come from the [Rample manual](https://squarp.net/rample/manual/) and
  Squarp's own kits. Anything they don't cover is marked as unverified.
- **Settings the Rample saves on the card belong to the Rample.** Romper
  copies them for safekeeping and doesn't change them.
- **Edits can be undone**, and a change that can't be saved says so.
- **It stays quick with a full library.** The Rample has room for 2,600 kits
  (A0 to Z99), and browsing, opening and editing shouldn't slow down as a
  library grows.
- **It works from the keyboard and with a screen reader**, in light and dark
  themes.

## What Romper won't do

- **Browse your other sample folders.** You drag samples in from Finder,
  Explorer or another app.
- **Sync to a cloud, have accounts or share a library** between people.
- **Keep versions of samples**, beyond undo and redo.
- **Take formats other than WAV.**
- **Put its database on the card.**
- **Swap a sample for another in place** (#611). Delete it and drop the new
  one.
- **Export beats or write them to the card.** The sequencer is for hearing a
  kit; the Rample is played by your own sequencer.
- **Have more than two sequences in a kit**, or give steps a probability.
- **Have choke groups.** Each voice plays one sound at a time, and voices
  don't cut each other off.

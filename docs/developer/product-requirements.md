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

## How it should feel to use

Simple to use comes first, ahead of any feature.

- **Add as little as you can.** Most features fit in a panel or menu that's
  already there. The sequencer is busy enough, so new controls go elsewhere.
- **Put a control on the thing it changes.** Tuning a voice is in the voice's
  header, not inside one of its samples.
- **Show a control when it's useful.** One used now and then appears when you
  point at its row or card, or reach it with the keyboard.
- **Voice colors only mean voices.** Everything else is neutral, with no
  large blocks of color.
- **Keep text short.** A note on one voice or row never moves the others.
- **Waveforms belong to samples.** Small ones on a sample's row help; large
  ones, or ones standing for a whole kit, say nothing.
- **Improve the screens there are.** A change to how something looks starts
  from today's app, and has to look better beside it at the same size.
- **The sequencer stays a 16-step XOX grid.** It's there to preview a kit.

## What Romper won't do

- **Share your information with anyone.** Everything runs locally. Romper goes
  online to check for updates on macOS and to download factory samples if you
  choose them, and sends nothing about your kits, samples or settings; see the
  [privacy policy](../../PRIVACY.md).
- **Browse your other sample folders.** You drag samples in from Finder,
  Explorer or another app.
- **Sync to a cloud, have accounts or share a library** between people.
- **Keep versions of samples**, beyond undo and redo.
- **Put its database on the card.**

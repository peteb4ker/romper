<!--
title: Romper Sample Manager - Product Requirements Document (PRD)
-->

# Romper Sample Manager - Product Requirements Document (PRD)

## 1. Introduction/Overview

Romper is a cross-platform desktop application for organizing, previewing, and syncing sample kits for the **Squarp Rample** Eurorack sampler. It streamlines sample selection, kit creation, and SD card management through a user-friendly UI backed by metadata enrichment.

The folder structure, file naming conventions, voice count (4 voices per kit), WAV format requirements, and other technical specifications referenced throughout this document are defined by the Squarp Rample hardware and software specifications. For complete details on these device attributes, refer to the official [Squarp Rample manual](https://squarp.net/rample/manual/).

Kits are editable, enabling users to create new kits or modify existing kits before persisting them to local or remote storage. This is analogous to a simplified git working copy. Kits solve the problem of adding new samples to a kit and clearly seeing what those changes are before saving. They also help users manage potentially many copies of the same samples across multiple kits without confusion. Romper automates the complexity of file structure, naming, and format conversion, allowing users to work with samples from anywhere on their filesystem (e.g., Splice, XO, Ableton) without manual copying or conversion.

This software is open source and not developed or endorsed by Squarp.

> **Status notes (2026-10-01).** This document mixes requirements with
> descriptions of the app. Where it describes something as current
> behaviour that isn't built, or that the code does differently, a note in
> italics says so: _Status (2026-10-01): not built_, or _Built differently
> (2026-10-01): ..._. The requirements themselves stay. The status of every
> use case is in [`use-cases.md`](use-cases.md); open defects are GitHub
> issues labelled with the use case (see [`BACKLOG.md`](../../BACKLOG.md)).

## 1.1 Problem Statement

Managing samples for the Squarp Rample currently requires manual file management using a basic file browser. Users must:

- Manually copy, rename, and reformat WAV files to match Rample's specific naming conventions
- Navigate complex folder structures (26 banks × 100 kits × 4 voices × 12 samples)
- Convert audio formats manually (stereo to mono, sample rate conversion)
- Manage dozens of kits without preview capabilities
- Risk data loss when making changes directly to SD card

This process is slow, error-prone, and becomes unwieldy when managing dozens of kits. For users who want to iterate quickly and experiment with different sample combinations, the current workflow is a significant barrier to creativity.

## 1.2 Target Users

While all users are "Rample owners," they fall into different experience levels:

### Primary User: The Creative Experimenter

- **Profile**: Owns a Rample, wants to make music efficiently
- **Pain Points**: Current workflow kills creative flow, too much time on file management
- **Goals**: Quick iteration, easy experimentation, reliable sync to hardware
- **Technical Level**: Comfortable with basic file operations, can convert audio formats

### Secondary User: The Workflow Optimizer

- **Profile**: Experienced Rample user, manages many kits, values efficiency
- **Pain Points**: Scaling current workflow to hundreds of kits is impossible
- **Goals**: Batch operations, organizational tools, fast navigation
- **Technical Level**: Advanced user, understands audio formats, wants keyboard shortcuts

## 1.3 User Journeys

The three main user journeys are:

### Setup Journey

- **Goal**: Get Romper configured and ready to use
- **Current Pain Points**:
  - None: the app is in its default state prior to this step.
  - SD card might be corrupted or have unexpected structure
- **Key Steps**: Run setup wizard → Choose source → Choose target → Initialize
- **Success Criteria**: User can immediately start creating/editing kits

#### Setup Edge Cases & Recovery

- **Corrupted SD card**: Auto-detect corruption, offer factory samples as fallback _Status (2026-10-01): not built. The wizard only checks that the card has kit folders (`A0` to `Z99`)._
- **Network failure during download**: Resume download, offer retry with exponential backoff _Built differently (2026-10-01): the wizard tries the whole download up to three times, 2 and 4 seconds apart; a partial download isn't resumed._
- **Settings file collision**: Use romper-specific settings filename to avoid conflicts with other Electron apps
- **Lost/corrupt settings**: Provide "Choose Existing Local Store" option when user already has a local store but settings are missing
- **Existing local store recovery**: Allow user to browse and select existing `.romperdb` directory when settings are lost _Built differently (2026-10-01): the picker wants the folder that contains `.romperdb`, not `.romperdb` itself (UC-04)._
- **Insufficient space**: Calculate space needed, guide user to free space or choose different location
- **Permission denied**: Guide user to fix permissions or choose accessible location
- **Partial previous installation**: Detect existing state, offer to clean up or resume _Built differently (2026-10-01): the wizard refuses a folder that already holds a store, and an unfinished setup is deleted when Romper quits (RE-66). Nothing resumes._
- **Invalid SD card structure**: Show expected vs actual structure, offer to initialize anyway _Built differently (2026-10-01): the wizard lists what it found and the expected kit folder names, and won't continue._

### Kit Creation and Management Journey

- **Goal**: Create, edit, and organize sample kits efficiently
- **Current Pain Points**:
  - No local preview on the users computer. Users can only see contents of kits when removing the SD card from the device and mounting on their computer.
  - Accidentally dropping wrong file formats
  - Losing track of which samples are assigned where
  - Difficulty organizing large numbers of kits
- **Key Steps**: Browse samples → Drag/drop into kit → Preview/audition → Save changes
- **Success Criteria**: User can create a kit in <2 minutes vs 10+ minutes manually

#### Typical Kit Creation Workflows

1. **From scratch**: Create new kit → Add samples one by one → Preview → Assign to bank/slot
2. **From existing kit**: Duplicate kit → Replace some samples → Preview changes → Save _Replacing a sample won't be built (UC-20, #611): delete it and drop the new one; changes save as they're made._
3. **Bulk creation**: Drop multiple samples → Auto-assign to voices → Batch preview → Organize _Built differently (2026-10-01): files dropped on a voice fill that voice's free slots; nothing assigns files across voices._

#### Common Mistakes & Solutions

- **Wrong file format**: Clear format requirements, auto-conversion offers _Built differently (2026-10-01): any uncompressed PCM or float WAV is accepted and converted automatically when the card is written; other files are refused, with the reason only in the console (UC-19, RE-40)._
- **Overfilling voices**: Clear slot limits, visual indicators for full voices
- **Forgetting to save**: Auto-save with clear state indicators
- **Losing editable state**: Clear visual indicators, easy toggle controls
- **Accidental changes**: Clear visual indicators, easy undo options

#### Iteration Patterns

- **Rapid prototyping**: Quick sample swapping with immediate preview
- **A/B testing**: Duplicate kit, modify, compare side-by-side _Side-by-side comparison: not built (status 2026-10-01)._
- **Progressive refinement**: Start with rough samples, gradually replace with better ones
- **Batch operations**: Select multiple kits, apply changes to all _Status (2026-10-01): not built._

### Sync to Hardware Journey

- **Goal**: Get finalized kits onto SD card for use with Rample
- **Current Pain Points**:
  - SD card unexpectedly removed during sync
  - Source samples moved/deleted since kit creation
  - Format conversion failures during sync
  - Long sync times for large numbers of kits
  - Uncertainty about what actually got synced
- **Key Steps**: Select kits → Resolve conflicts → Batch sync → Verify on hardware
- **Success Criteria**: User can sync multiple kits reliably without data loss

#### Sync Scenarios

_Built differently (2026-10-01): there is one write. It plans every kit,
writes every sample, then deletes the Rample content the store no longer
has, so the card mirrors the store ([`sd-card-layout.md`](sd-card-layout.md)).
There's no kit selection, no incremental write and no card wipe._

1. **Single kit sync**: Select kit → Check for issues → Sync → Verify
2. **Batch sync**: Select multiple kits → Resolve conflicts → Sync all → Progress tracking
3. **Incremental sync**: Sync only changed kits → Skip unchanged → Fast completion
4. **Full sync**: Clear SD card → Sync all kits → Complete rebuild

#### Conflict Resolution

- **Slot conflicts**: Show conflicting kits, allow user to reassign slots
- **Missing samples**: Show missing files, offer to locate or skip
- **Format issues**: Show conversion details, confirm before proceeding
- **Space constraints**: Show space needed vs available, help prioritize kits

_Status (2026-10-01): slot conflicts can't arise (kits are named by their
slot), and space isn't checked before a write. Missing or unreadable
samples are listed in the write summary and can be skipped, but not
located. Conversions are listed in the summary before the user confirms._

#### Batch Operations

- **Select all**: Quick selection of all kits for sync
- **Filter selection**: Sync only tagged, favorited, or recently modified kits
- **Smart selection**: Auto-select kits that have changed since last sync
- **Progress tracking**: Real-time progress with ability to pause/resume

_Status (2026-10-01): not built, apart from progress tracking. A write
covers every kit; it shows progress and can be cancelled between files,
but not paused or resumed._

#### Verification & Recovery

- **Sync verification**: Check that files were written correctly _Status (2026-10-01): not built. Nothing reads the card back._
- **Rollback capability**: Restore previous SD card state if sync fails _Status (2026-10-01): not built. There's no backup; the local store is the master copy (RE-20)._
- **Partial sync recovery**: Resume interrupted sync from last successful kit _Built differently (2026-10-01): a cancelled or failed write keeps the files written so far and deletes nothing; the next write rewrites everything._
- **Hardware verification**: Guide user to test kits on actual Rample hardware _Status (2026-10-01): not built._

### Common Workflow Patterns

#### First-Time User Flow

1. **Setup**: Install Romper → Run setup wizard → Choose factory samples source → Initialize
2. **Exploration**: Browse existing kits → Preview samples → Understand 4-voice structure
3. **First Kit**: Create new kit → Add samples → Use XOX sequencer → Preview → Sync to test
4. **Iteration**: Modify kit → Preview changes → Sync again → Test on hardware
5. **Refer**: Browse Romper → (On Rample) Change kits → (On Rample) Play kits

#### Power User Flow

1. **Kit Creation**: Rapid prototyping with keyboard shortcuts → Batch preview → Organize
2. **Tag and organize**: Copy kits → Tag kits → Easily find kits _Tags aren't built (status 2026-10-01); kits can be favourited._

## 2. Goals

### Application Goals

- Allow users to seamlessly navigate hundreds of kits.
- Enable users to find kits and samples within a few seconds.
- Support syncing hundreds of kits to an SD card in (ideally) under a minute.
- Ensure sub-50ms UI interaction delay for responsiveness.
- Support cross-platform usage on macOS, Linux and Windows.

### Kit Goals

- Enable users to add, replace, or remove samples in kit slots before updating the SD card.
- Ensure all changes are previewable and reversible before updating the SD card.
- Provide a safe, non-destructive workflow for kit experimentation and iteration.

### Preview and Audition Goals

- Enable users to preview individual samples and complete kits before syncing.
- Provide visual feedback through waveforms and audio playback.
- Allow users to audition kits in musical context using the XOX sequencer.
- Allow users to program a 4x16 step pattern for each kit to preview how it sounds.
- Provide a visually clear, interactive, and keyboard-navigable step grid.
- Persist test patterns per kit in the Romper DB for later use.

### Setup and Configuration Goals

- Provide a simple, guided setup process for new users.
- Support multiple initialization sources (SD card, factory samples, blank).
- Allow users to configure their preferred local store location.
- Create a local snapshot of SD card initial state upon which Romper DB references are applied to build a working local copy of the target SD card.

## 3. User Stories

### Kit Management User Stories

- **As a Rample owner, I want to drag-and-drop sample files into kit voices/slots so I can quickly build new kits.**
  - _Acceptance Criteria_: Can drag WAV files from OS file explorer into specific voice slots, see visual feedback during drag, get immediate confirmation when dropped, receive clear error for invalid files

- **As a Rample owner, I want to create and edit reusable kits locally so I can experiment and iterate.**
  - _Acceptance Criteria_: Can create new empty kit, duplicate existing kit, modify samples without affecting original, save changes with clear state indicators

- **As a Rample owner, I want to add, replace, or remove samples in a kit and see the changes before saving, so I can experiment without risk.**
  - _Acceptance Criteria_: All changes show in preview mode, can undo/redo any action, clear visual distinction between original and modified state, can abandon changes without saving _Built differently (2026-10-01): changes save as they're made, so there's nothing to abandon; undo covers sample adds, deletes and moves and sequencer edits (UC-26); kits changed since the last write get an amber border._

- **As a Rample owner, I want to move samples within a kit to reorganize them efficiently, so I can perfect my sample arrangement.**
  - _Acceptance Criteria_: Can drag samples between slots and voices within a kit, samples maintain contiguity (no gaps), clear visual feedback for insert vs append operations, supports undo for complex multi-sample moves, 12-sample limit per voice enforced

- **As a Rample owner, I want sample slots to remain contiguous after deletions, so I don't have gaps in my sample arrangement.**
  - _Acceptance Criteria_: When sample is deleted from slot N, all samples from N+1 automatically move up to fill gaps, contiguity is maintained from slot 1 upwards, undo can restore original positions

- As a Rample owner, I want to drag and drop multiple samples into a kit and have them automatically assigned to available slots, so I can quickly build kits.
- As a Rample owner, I want to undo or redo changes to my kit, so I can easily correct mistakes.
- As a Rample owner, I want to lock kits to prevent accidental overwriting so my work is protected. _Status (2026-10-01): not built. `kits.locked` exists, but nothing in the UI sets it (UC-17)._

### Preview and Audition User Stories

- **As a Rample owner, I want to preview individual samples and entire kits so I can audition sounds before syncing.**
  - _Acceptance Criteria_: Can click any sample to hear it immediately, can play entire kit using sequencer, audio matches what will play on hardware, global volume control works _Global volume control: not built (status 2026-10-01)._

- **As a Rample owner, I want to program a step sequence for a kit so I can preview how the kit sounds in a musical context.**
  - _Acceptance Criteria_: Can toggle steps on/off with mouse and keyboard, pattern plays back accurately, can start/stop playback, pattern saves automatically with kit

- **As a Rample owner, I want to see waveforms for my samples so I can visually understand their characteristics.**
  - _Acceptance Criteria_: Waveform displays immediately when sample is loaded, shows accurate representation of audio content, updates when sample is replaced

- As a Rample owner, I want to preview how my kit will sound before updating the SD card, so I can be sure how the kit will sound before I move the kit to the SD card and play on hardware.
- As a Rample owner, I want to control the application volume so I can audition samples at comfortable levels. _Status (2026-10-01): not built._
- As a Rample owner, I want to use both mouse and keyboard to toggle steps and navigate the grid for fast editing.
- As a Rample owner, I want my test pattern to be saved with the kit so I can return to it later.

### Organization and Metadata User Stories

- As a Rample owner, I want to tag and favorite samples and kits so I can organize and find them easily. _Status (2026-10-01): kits can be favourited; tags, and favourite samples, aren't built._
- As a Rample owner, I want persistent metadata storage so I can quickly understand all of my kits using a rich UI, instead of depending on the limited UI on the romper or mounting the SD card to use a file browser.
- As a Rample owner, I want persistent metadata storage so my kit plans and tags are always saved.

### SD Card and Sync User Stories

- As a Rample owner, I want to build and manage kits without needing the SD card present so I can plan ahead.
- As a Rample owner, I want to sync kits to a mounted SD card so I can use them on my Rample.
- As a Rample owner, I want to track and resolve missing source files so my kits are always complete.
- As a Rample owner, I want to see warnings if my samples are in the wrong format, so I know what will be changed when updating the SD card.

### Audio Format and Processing User Stories

- As a Rample owner, I want to choose per voice whether it plays stereo, so stereo samples use two voices only where I want them to.
- As a Rample owner, I want to be warned when samples need format conversion so I understand what changes will be made.
- As a Rample owner, I want stereo samples to be properly handled according to my settings so they work correctly with the Rample hardware.

### Application UI and Navigation User Stories

- As a Rample owner, I want to navigate through kits efficiently using keyboard shortcuts so I can browse quickly.
- As a Rample owner, I want to see useful metadata about each kit in the browser so I can identify kits at a glance.
- As a Rample owner, I want to toggle between light and dark mode so I can use the app comfortably in different lighting conditions.
- As a Rample owner, I want clear visual feedback and progress indicators so I understand what the application is doing.

### Setup and Configuration User Stories

- As a Rample owner, I want to easily set up the application for first use so I can start working with my kits quickly.
- As a Rample owner, I want to choose my local store location so I can organize my files where I prefer.
- As a Rample owner, I want to initialize from different sources (SD card, factory samples, blank) so I can start with the content I prefer as my immutable baseline.
- As a Rample owner, I want my chosen initialization source to become a permanent baseline that preserves my starting point, so I can always reference my original content.

### 4.5 User Interface and Navigation Capabilities

#### Administrative: Change Local Store Directory

- As an admin user, I want to see the current local store directory so I know where my kits and samples are managed
- As an admin user, I want to change the local store directory to a new valid location so I can manage a different set of kits
- As an admin user, I want to be warned if the selected directory is not a valid Romper local store (missing .romperdb folder)
- As an admin user, I want clear instructions to restart the app after changing the local store directory so the new location is used _Built differently (2026-10-01): the change applies at once, without a restart (UC-06)._

## 4. Functional Requirements

> **Note**: The following capabilities represent the core functionality needed to achieve the user goals outlined above. Detailed implementation specifications are available in the [Technical Specifications](#technical-specifications) section.

### 4.1 Kit Management Capabilities

**Core Kit Operations**

- Create, duplicate, and delete kits locally without SD card present
- Add, replace, and remove samples in kit slots via drag-and-drop from OS file explorer _Replace: won't be built (UC-20, #611)._
- Move samples within kit using drag-and-drop with automatic contiguity maintenance
- Support for 4 voices per kit, each with up to 12 sample slots
- Enable/disable editable mode for safe kit experimentation
- Provide undo/redo functionality for all kit editing actions, including complex multi-sample moves _Status (2026-10-01): partial; gain, alias, the editable switch, voice names, stereo links and kit create, duplicate and delete aren't undoable (UC-26)._

**Sample Contiguity System**

- Automatic slot reindexing after sample deletion to maintain contiguity from slot 1 upwards
- Drag-and-drop sample moves with visual distinction between insert and append operations
- Cross-voice sample movement within same kit with stereo conflict detection
- Full state restoration for undo operations affecting multiple samples

**Insert-Only Drag & Drop System**

- All sample operations use insert-only behavior - samples are never overwritten or replaced during drag/drop
- Dropping sample A onto sample B inserts A before B, shifting B and subsequent samples down _Built differently (2026-10-01): this holds for moving a sample within a kit; a file dropped from outside is added to the voice's next free slot (UC-19)._
- Only one empty slot is shown at the end of each voice for new sample drops
- External file drops are blocked when voice has 12 samples (visual feedback shows "blocked" state)
- Internal sample moves are allowed within full voices (12 samples), enabling rearrangement
- Visual feedback distinguishes between insert mode (green), append mode (blue), and blocked mode (red)
- Samples maintain contiguity with no gaps - empty slots only appear at the end of the voice

**File Handling & Validation**

- Accept only valid WAV files (8 or 16 bit, 44100 Hz, mono or stereo) _Built differently (2026-10-01): any WAV Romper can read as uncompressed PCM or float is accepted; bit depth, rate and channels are converted when the card is written._
- Validate file extensions and audio formats on drop
- Handle multiple file drops with incremental slot assignment until 12-slot limit reached
- User prompts for bulk operations that will exceed voice limits _Status (2026-10-01): not built. Files past the 12th are dropped with only a console warning (UC-19)._
- Prevent duplicate samples within voices while allowing cross-voice and cross-kit duplicates
- Store source file paths for preview without copying files locally

**Kit Organization & Metadata**

- Support user-defined voice names with automatic inference from sample names
- Classify kits by type (Drum, Loop, Vocal, FX, Synth/Bass) based on voice content
- Enable tagging and favoriting of kits and samples _Status (2026-10-01): kit favourites only._
- Assign kits to specific SD card bank/slot locations (A0-Z99)

### 4.2 Preview and Audition Capabilities

**Audio Preview System**

- Preview individual samples and complete kits before syncing
- Display waveform visualizations for all samples
- Handle stereo-to-mono conversion to match Rample hardware behavior _Built differently (2026-10-01): preview plays the file as it is; stereo files on a mono voice are mixed to mono only when the card is written._
- Provide global volume control for comfortable audition levels _Status (2026-10-01): not built._

**XOX Step Sequencer**

- 4x16 step grid interface (4 voices × 16 steps) for kit audition
- Color-coded rows matching voice panel indicators
- Mouse and keyboard navigation (arrows to move, spacebar to toggle)
- Playback at 120 BPM with start/stop controls _Built differently (2026-10-01): BPM is set per kit, 30 to 180 (default 120), and saved with the kit._
- Save/load test patterns per kit in database
- Support concurrent sample playback with voice choking behavior

### 4.3 SD Card Sync and Storage Capabilities

**Sync Operations**

- Copy and convert samples to SD card with user confirmation
- Handle format conversion (16 bit 44100 Hz, mono/stereo as needed)
- Detect and warn about missing source files before sync
- Prevent sync of invalid or incomplete kits _Built differently (2026-10-01): validation is per sample. Samples that are missing or can't be read are listed, and the write goes ahead only if the user agrees to skip them._
- Update kit state to 'synced' after successful SD card write

**Format & File Management**

- Enforce SD card naming conventions (?X format: A0, B1, Z99, etc.)
- Convert stereo samples to mono (channel average) when their voice is mono
- Preserve original files while storing converted versions on SD card
- Validate minimum kit requirements (voice 1 sample) for sync eligibility _Built differently (2026-10-01): a kit with no voice 1 sample is still written, with a warning that the Rample won't open it._

### 4.4 Setup and Configuration Capabilities

**Initial Setup & Immutable Baseline Creation**

- Setup wizard for first-time configuration
- Support multiple initialization sources (SD card, factory samples archive, blank)
- Local store location selection and validation
- Database initialization and baseline content establishment
- **Immutable Baseline Preservation**: Once initialized, the local store baseline is never modified, preserving the exact state chosen during setup

**Reference-Only Sample Management**

- All user-added samples are referenced by absolute path (`source_path`) without copying to local store
- External sample resolution during preview and sync operations
- Missing file detection and user notification before sync
- Zero-bloat architecture that prevents local store pollution

**Audio Format Preferences**

- Stereo is set per voice (link voice N with N+1); see Stereo Sample Handling Logic in section 11
- Linking is blocked while the secondary voice holds samples
- Stereo files on a mono voice are converted to mono at sync

**Administrative: Change Local Store Directory**

1. Add a "Change Local Store Directory" item to the Tools menu _Built differently (2026-10-01): it's File > **Change Local Store...**, and also Settings > Advanced (UC-06)._
2. When selected, show a dialog displaying the current local store directory and an option to change it
3. Allow the user to select a new directory using a system file picker
4. Validate that the selected directory contains a `.romperdb` folder
5. If valid, save the new local store directory path to settings
6. If invalid, show a warning and do not update the directory
7. After a successful update, inform the user that the app must be restarted for the change to take effect _Built differently (2026-10-01): the change applies at once; the kit browser reloads in place._

**Kit Browser Interface**

- Display kit metadata cards with ID, name, type icon, and sample counts
- Color-coded sample count indicators (red=0, light green=1-11, bold green=12) _Built differently (2026-10-01): partly filled voices use the accent blue (UC-08)._
- Show deduplicated voice name labels for quick kit identification
- Previous/next navigation with appropriate button state management

**Keyboard Navigation & Accessibility**

- A-Z hotkeys for bank navigation with focus management
- Arrow key navigation within kit browser and detail views _Known issue: arrow keys do nothing from the first kit (RE-39)._
- Spacebar sample preview and Enter kit selection
- Light/dark mode toggle with persistent preference
- Visible focus indicators and accessible UI elements

**Messaging & Progress System**

- Centralized message display at top of application _Built differently (2026-10-01): messages are toasts at the top right._
- Support for multiple simultaneous messages (info, warning, error)
- Individual message dismissal and auto-timeout for non-critical messages _Built differently (2026-10-01): errors also dismiss themselves, after 7 seconds._
- Progress indicators for long-running operations (conversion, sync, download)
- Link to Squarp Rample manual for hardware reference

### 4.6 Performance and Technical Capabilities

**Performance Requirements**

- Handle 0-2600 kits efficiently
- Sub-50ms UI interaction response time
- Optimized rendering with memoized kit metadata
- Immediate persistence of all changes to local database

## 5. Non-Goals (Out of Scope)

### General Application Non-Goals

- No browsing external sample folders (only drag-and-drop)
- No cloud sync or account system
- No need to track sample versions or support collaboration features
- Migration of existing kits/metadata is not supported at this time
- No customization options are provided _Built differently (2026-10-01): Settings has a theme choice and a "Confirm destructive actions" preference._

### Kit Non-Goals

- Cloud sync and multi-user editing are not supported.
- SD card sync operations are out of scope for this PRD (handled elsewhere).
- The Romper DB is not copied to the SD card.
- Advanced versioning (beyond undo/redo) is not included.
- No support for non-WAV audio formats, ever.

### Preview and Audition Non-Goals

- Exporting patterns to external formats.
- Multiple patterns per kit. _Changed (2026-12-24): each kit has two, A and B, with a play order. No more than two._
- Accent/velocity per step (TODO: later). _Built (2026-12-24): soft, normal and hard steps._
- Advanced sequencing features
- swing (later). _Built (2026-12-24): one amount per kit, 50 to 75._
- probability (never)
- Adjustable tempo (later). _Built (2026-10-01): BPM 30 to 180 per kit._
- Choke groups

## 5.1 Error Handling Strategy

### Philosophy

- **Graceful degradation**: App remains functional when non-critical errors occur
- **Clear user communication**: Error messages explain what happened and what to do next
- **Automatic recovery**: Where possible, automatically retry or fix issues
- **Data protection**: Never corrupt user data or SD card contents

### Error Categories

_Status (2026-10-01): most of this isn't built. Built: missing and
unreadable samples are listed before a write; formats are converted
automatically when the card is written, and the summary lists the
conversions before the user confirms; the write summary shows what will
change on the card. Not built: locating or replacing missing files,
pausing when the card is removed, checking space before a write, retries
with backoff, and database backup or restore._

#### File System Errors

- **Missing files**: Show clear path, offer to locate/replace
- **Permission issues**: Guide user to fix permissions or choose different location
- **Corrupted files**: Warn user, offer to skip or replace
- **Disk space**: (Later) Show space needed, help user free space or choose different location

#### Format Errors

- **Invalid WAV files**: Show format details, offer automatic conversion
- **Wrong sample rates**: Auto-convert with user confirmation
- **Unsupported formats**: Clear message about supported formats only

#### Hardware Errors

- **SD card removed**: Pause operations, wait for reconnection
- **Insufficient space**: Calculate space needed, guide user to free space
- **Read/write failures**: Retry with exponential backoff, offer alternative actions

#### Data Integrity Errors

- **DB corruption**: Automatic backup restore, manual recovery options
- **Sync mismatches**: Show differences, allow user to choose resolution
- **Missing references**: Offer to locate files or remove broken references

## 6. Design Considerations

### Design Philosophy

- **Immediate feedback**: Every action shows immediate visual/audio feedback
- **Forgiving workflow**: Easy undo/redo, non-destructive by default
- **Efficient for power users**: Keyboard shortcuts, batch operations
- **Accessible to newcomers**: Clear visual hierarchy, guided workflows
- **Respectful of user data**: Always confirm destructive actions _Status (2026-10-03): kit delete confirms; sample delete confirms while "Confirm destructive actions" is on (the default)._
- **Hardware-accurate**: Preview experience matches Rample hardware behavior

## 6.1 Kit List and Navigation Design (Post-UX Improvements)

_Status (2026-10-01): mostly not built. Built: an amber border on kits
changed since the last write; the favourite star and a Favorites filter
with a count; a Modified filter with a count; Show in Finder/Explorer for a
sample; a responsive kit grid. Not built: green and gray type borders,
status badges, priority markers, the Browse/Edit/Sync modes, sample
location labels, a Recent filter, the Quick Access panel and location
filtering._

### Kit Visual Identification System

The kit browser uses a comprehensive visual system for instant kit recognition:

**Kit Type Borders:** Colored left borders provide immediate visual identification

- **Amber border**: Modified user kits (changes not yet on the SD card)
- **Green border**: Editable user kits (saved user-created content)
- **Gray border**: Factory kits (read-only baseline content)

**Enhanced Status System:** Multi-layered status indicators replace simple "Modified" badges

- **Unsaved badge**: Work-in-progress changes requiring save action
- **Sync pending badge**: Saved changes awaiting SD card sync
- **Editable badge**: User-created kits available for modification
- **Priority markers**: Visual indicators for high-priority kits in user workflow

### Journey-Based Interface Modes

The application separates distinct user workflows through contextual modes:

**Browse Mode:** Optimized for kit discovery and preview

- Emphasizes preview controls and kit metadata
- Hides editing tools to reduce cognitive load
- Prominently displays favorites and filtering options

**Edit Mode:** Focused on kit creation and modification

- Surfaces drag-and-drop targets and sample management tools
- Shows undo/redo controls and editable state indicators
- Provides clear save and abandon change actions

**Sync Mode:** Dedicated to SD card operations

- Displays sync status and batch operation controls
- Shows conflict resolution and missing file warnings
- Groups all sync-related actions in logical workflow sequence

### Smart Sample Location System

Sample location complexity is managed through progressive disclosure:

**Contextual Location Labels:** Replace overwhelming file paths with user-friendly indicators

- "Splice Pack" (cloud icon) for Splice sample libraries
- "Local Store" (drive icon) for immutable baseline samples
- "Ableton Library" (music icon) for DAW sample collections
- "Custom" (folder icon) for user-organized sample directories

**Progressive Path Disclosure:** Full file paths available on-demand

- Hover reveals complete path information for technical users
- Right-click context menu provides "Show in Finder/Explorer" option
- Status tooltips explain reference-first architecture benefits

### Favorites and Priority Management

User-driven organization system for efficient kit navigation:

**Favorites System:** Star-based marking for frequently accessed kits

- Visual star indicators in kit cards
- "Favorites" filter shows starred kits with count badge
- Keyboard shortcut for rapid favorite toggling

**Priority Access:** Quick navigation to important kits among dozens

- Filter buttons with live counts (Modified: 3, Recent: 8, Favorites: 12)
- "Quick Access" panel for live performance scenarios (~6 kit workflow)
- Location-based filtering (by sample source) for organized browsing

### Information Hierarchy and Density

Optimized layout addresses whitespace and scanning efficiency:

**Three-Layer Information Display:**

- **Always visible**: Kit name, type border, primary status badge
- **On hover/focus**: Voice tags, location labels, action buttons
- **On-demand/expanded**: Full metadata, edit history, detailed sample info

**Efficient Space Usage:** Responsive grid layout maximizes kit visibility

- **Grid Layout**: Dynamic 2-6 columns based on window size (replaces full-width cards)
- **Card Dimensions**: 280-320px width × 120-140px height (optimal information density)
- **3-5x More Kits Visible**: Dramatically improved collection browsing efficiency
- **Information Hierarchy**: Vertical layout with smaller icons and organized sections
- Smart truncation of kit names with full names on hover
- Sample count indicators use color coding (red: 0, light green: 1-11, bold green: 12)

## 6.2 Screen-Level Design

### General Application Design

- The app consists of a main kit browser and a kit detail page.
- Action buttons are located at the top of the page.
- A status bar at the bottom displays pertinent information.
- Information, errors, and warning messages are displayed in a central location at the top of the screen and are styled appropriately. _Built differently (2026-10-01): they're toasts at the top right._
- Edge cases (invalid/corrupt files, SD removal, duplication, slot/voice limits, missing samples, etc.) are handled and more are added as needed.
- A-Z hotkeys scroll to the corresponding bank and move keyboard focus to the first kit in that bank.
- Focus indicators are visible and accessible.
- Navigation is disabled at the first/last kit as appropriate.
- There is light and dark mode support.
- The UI is highly responsive (sub-50ms interaction delay).
- The Rample bank/kit/voice/sample structure is as follows:
  - 26 banks, labeled A to Z
  - Each bank has 100 kit folders: 0 to 99
  - Each kit always has 4 voices
  - Each voice supports up to 12 sample slots
  - Only `.wav` files are supported as samples
- Factory kits can be restored from [RampleSamplesV1-2.zip](https://data.squarp.net/RampleSamplesV1-2.zip)
- The progress of any long running action is indicated using the application notification system.

### Kit Design Considerations

- UI clearly indicates editable mode status (on/off) for each kit.
- Drag-and-drop targets provide clear feedback ('Add sample', 'Replace sample'). _Replace: won't be built (UC-20, #611)._
- Warnings for format conversion are visible but non-blocking.
- The SD card update action is prominent and requires confirmation.
- The setup wizard is accessible from settings and on first launch if not configured. _Built differently (2026-10-01): the wizard opens only when no local store is configured; Settings can change the store but not rerun the wizard (UC-05)._
- Undo/redo controls are easily accessible.

### Preview and Audition Design Considerations

- Individual sample and kit preview capabilities are easily accessible.
- Waveform visualization provides clear visual feedback for all samples.
- Audio playback accurately represents how samples will sound on the Rample hardware.
- The XOX sequencer appears at the bottom of the KitEditor view, sliding up from the status bar area.
- Each sequencer row uses a distinct color, matching the voice panel for visual consistency.
- Step buttons use a modern, backlit look for clear state indication.
- Keyboard navigation is custom (not browser focus-based).
- The sequencer UI is accessible via keyboard but does not require screen reader support.

## 8. Success Metrics

### Overall Success Metrics

- **Time savings**: Users can create/modify kits in <2 minutes vs 10+ minutes manually
- **Usability**: New users can complete first kit creation within 5 minutes of setup
- **Reliability**: <1% data loss or corruption incidents
- **Workflow efficiency**: Users can audition changes before committing to SD card
- **Local storage**: Minimize duplication of sample WAV files

### Kit Success Metrics

- Users can create, edit, and update kits to SD card without manual file management
- All actions (add, replace, delete, undo/redo) work as described; kit changes persist immediately (undo history lasts for the session)
- Users receive clear warnings for format issues and can preview all changes
- The local store and DB remain in sync, with errors surfaced to the user if not

### Preview and Audition Success Metrics

- Users can preview individual samples and complete kits before syncing to SD card
- Waveform visualization provides useful visual feedback for all samples
- Audio playback accurately represents how samples will sound on the Rample hardware
- Users can program and play a 4x16 pattern for any kit, using both mouse and keyboard, and the pattern is saved and loaded per kit

### Setup and Configuration Success Metrics

- New users can complete the setup wizard successfully on first launch
- Users can initialize from any supported source (SD card, factory samples, blank) without errors
- Local store configuration is persistent and reliable across app sessions

## 9. Open Questions

### General Application Open Questions

-- None at this time.

### Kit Open Questions

- Should there be a way to export/import kits for sharing between users?
- No
- What is the expected behavior if the local store or DB becomes corrupted or unsynced?
- In the future there will be a mechanism to resolve issues.
- Should there be a way to batch update multiple kits to SD card at once?
- Yes
- Are there additional user prompts or confirmations needed for destructive actions (e.g., deleting a sample, overwriting a slot)?
- Yes - destructive actions require a prompt. _Status (2026-10-03): kit delete prompts; sample delete prompts while "Confirm destructive actions" is on (the default). There is no gesture to overwrite a slot (UC-20)._
- Should the SD card update process be cancellable or undoable after starting?
- No _Built differently (2026-10-01): a write can be cancelled between files (RE-07); it can't be undone._

---

# Technical Specifications

> **Note**: The following sections contain implementation details, database schemas, and technical requirements. These should be referenced by developers but are separated from the product requirements above.

## 10. Romper DB Schema

See [romper-db.md](romper-db.md).

## 11. Technical Implementation Details

### General Application Technical Details

- Built with Electron, React, Vite, and Tailwind CSS.
- Cross-platform: macOS, Linux and Windows support.
- Uses `better-sqlite3` for local storage.
- Uses native filesystem APIs for file operations (no browser sandboxing). _Built differently (2026-10-01): the renderer is sandboxed; the main process does all file I/O, and checks every path the UI sends (RE-03)._
- Distributed via GitHub releases, with macOS and Windows support. _Built differently (2026-10-01): releases are built for macOS (Apple silicon), Windows (x64) and Linux (x64: deb, rpm and zip)._
- Destructive sync (wiping the card first) requires confirmation. _Built differently (2026-10-01): there is no wipe. A write deletes the Rample content the store no longer has, and the summary lists it before the user confirms._
- No user data is collected.
- The app is standalone and isolated; the only external interaction is syncing with the SD card. _Built differently (2026-10-01): Romper also downloads the factory samples when the user chooses them in the wizard, and on macOS checks update.electronjs.org for updates (see [`PRIVACY.md`](../../PRIVACY.md))._
- Data is persisted locally only; no cloud sync is needed.
- No multi-user or multi-computer sync is required.
- Unit testing uses vitest.
- At least one integration test checks that the application loads successfully.
- Tests for A-Z hotkey navigation.
- Tests for info/error/warning message display.
- Tests for kit locking/prevent unauthorized changes. _Kit locking isn't built (status 2026-10-01)._
- Tests for tagging/favoriting. _Tagging isn't built (status 2026-10-01)._
- Tests for missing sample detection/warning.
- Precompute and memoize kit sample counts and voice label sets in the kit browser. These values are calculated only once per kit list load/change, not on every render, to maximize performance and minimize UI update latency.

### Hardware Constraints

- There are always 4 voices per kit and no more than 12 samples per voice - this is a fundamental technical specification of the Rample hardware.
- Only `.wav` files are supported as samples.
- The Rample bank/kit/voice/sample structure is: 26 banks (A-Z), each with 100 kit folders (0-99).

### Kit Technical Considerations

- The Romper DB is a SQLite database stored in the `.romperdb` folder within the local store.
- Only one local store and associated DB are active at a time, as set in application settings.
- **Immutable Baseline Architecture**: The local store can be initialized from SD card, Squarp.net archive (https://data.squarp.net/RampleSamplesV1-2.zip), or a blank folder. Once initialized, this becomes an immutable baseline that is never modified - it preserves the exact initial state chosen during setup.
- **Local Store Initialization Sources**:
  - **SD Card Source**: Any folder can be chosen. It is valid if it contains at least one subfolder matching ^[A-Z].\*?(?:[1-9]?\d)$; otherwise, a warning is shown and the user chooses another folder. _Built differently (2026-10-01): only folders named like kits, a letter A to Z in either case and 0 to 99 (`A0` to `Z99`; `cardKitFolders`), count and are imported (RE-32). A lowercase folder such as `a5` is imported as kit A5 (#573)._
  - **Factory Samples**: Downloads and extracts official Squarp factory samples as the baseline.
  - **Empty Folder**: Creates minimal structure for users starting from scratch.
- **Reference-Only Sample Management**: User-added samples are referenced by `source_path` in the database but never copied to the local store. This prevents bloat and maintains the immutable baseline concept.
- **Sample Resolution During Sync**: When syncing to SD card, samples are located using their `source_path` references and copied/converted as needed. Missing source files are detected and reported before sync.
- All changes are persisted immediately to the DB for reliability.
- Sample format conversion (to 16 bit 44100 Hz, mono/stereo as needed) is handled when updating the SD card.

### Stereo Sample Handling Logic

- Stereo is a per-voice setting (`voices.stereo_mode`). A file's channel count sets it only as the "Final stereo rules v2" on #537 say: setup and the write link a voice automatically when every sample on it is stereo and the next voice is free, unless the user chose mono; a drop asks first; a scan never changes a link; a kit that breaks a stereo pair is quarantined. See [domain-model.md](domain-model.md#stereo).
- A stereo voice N is linked with voice N+1 (the manual: "A stereo sample will fill 2 mono voices"). That the Rample plays the left channel on N and the right on N+1 is unverified on hardware. Only N is triggered and N+1 holds no samples of its own. Voice 4 can't be a stereo primary.
- Stereo files stay single files; nothing is split.
- At sync, stereo files on a mono voice are converted to mono. Format conversion happens only at sync, never during preview.

### Multi-Sample Drop Handling

- Users can add multiple samples in one action, with samples incrementally added to the voice until the 12-slot limit is reached
- If bulk drop will exceed voice limits, prompt user before proceeding with the operation _Status (2026-10-01): not built. Files past the 12th are dropped with only a console warning (UC-19)._
- Slot limit enforcement prevents adding more than 12 samples per voice
- User receives clear feedback when slot limits are reached during bulk operations _Status (2026-10-01): not built._

### Voice Name Inference Logic

There is an extensible voice name scanning function that, for voices with no names, will look at the samples in that voice and infer the name of that voice. The specification for that is as follows:

- kick: ["kick", "kk", "bd"]
- snare: ["snare", "sn", "sd"]
- clap: ["clap"]
- closed_hh: ["hh closed", "hh close", "close", "ch", "chh", "closed", "cldHat"]
- open_hh: ["hh open", "oh", "open"]
- hh: ["hihat", "hat", "hh"]
- perc: ["perc", "glass", "clave"]
- tom: ["tom", "floor tom"]
- rim: ["rim"]
- ride: ["ride"]
- crash: ["crash"]
- fx: ["fx", "effect", "laser"]
- bass: ["bass", "808", "sub"]
- vox: ["vox", "vocal", "voice"]
- synth: ["pad", "stab", "bell", "chord", "lead", "saw", "JP8"]
- loop: ["loop"]
- conga: ["conga"]

### Kit Type Classification Logic

There is a kit type inference function that will look at the names of the voices in a kit and, based on predetermined rules, mark the kit as a Drum Kit, Loop Kit, Vocal Kit, FX Kit, or Synth Kit. The logic for this is as follows:

- If all voices are the same and that voice is 'vox', 'loop', or 'fx', use the corresponding kit type.
- If all voices are 'synth' or 'bass', use 'Synth/Bass Kit'.
- Otherwise, use 'Drum Kit'.

### Kit Browser Card Specifications

In the kit browser, kit item cards show useful kit metadata including:

- The kit ID (e.g., A0)
- The kit name (e.g., House Kit)
- The icon for the kit type
- The number of samples assigned for each of the 4 voices. Zero has a red color, 1-11 has a light green color, and 12 has a bold green color indicating 'full'.
- De-duped labels of the voice names (e.g., "Kick, Snare, Open HH, Closed HH", or "FX" if 4x FX voices)

### Preview and Audition Technical Considerations

- **Reference-Based Preview**: Sample preview uses `source_path` references for playback without copying files to local store.
- **Conversion Timing**: Sample format conversion (16 bit 44100 Hz, stereo-to-mono) occurs only during sync, not during preview.
- **Voice-Aware Sequencer**: XOX sequencer pattern data is stored in the Romper DB per kit, with sequencer playback using the first sample in each voice based on `voice_number` assignment. _Built differently (2026-10-01): each voice picks its sample by `sample_mode` (first, random, round-robin or velocity), and a voice in slice mode plays a region of it._
- **External File Dependencies**: Preview system must handle missing source files gracefully, displaying appropriate warnings when files cannot be located.
- Future enhancements may include adjustable tempo, per-step sample selection, and additional SQLite persistence features. _Adjustable tempo is built (status 2026-10-01)._

## 12. Setup Wizard Flow

The setup wizard consists of four discrete actions, which are performed in order:

1. **Choose the source** (SD card, Squarp.net archive, or blank folder)
2. **Choose the target** location for the local store
3. **Initialize the local store** (copy/download/unzip files, create folders, and initialize the Romper DB)
4. **Cancel** (can be done at any time)

- Step 2 cannot be performed before step 1 is complete and valid.
- Step 3 cannot be performed before step 2 is complete and valid.
- Step 4 (cancel) can be performed at any time.
- The user can only progress from 1 → 2 → 3 if each choice is valid.
- The user can go back from 3 → 2 → 1 to redo their choice at any time before initialization.

### Progress Bar Usage

The progress bar in the wizard is used for:

- Downloading the Squarp.net archive zip (if selected as source)
- Unzipping or moving files into place
- Writing to the database (Romper DB initialization and record insertion)

### UI/UX Requirements

- The wizard must enforce the step order and only enable the next step when the current step is valid.
- The user must be able to go back to previous steps to change their choices before initialization.
- The cancel action must be available at all times and immediately stop any in-progress operation. _Status (2026-10-01): partial. On first run, Cancel quits Romper mid-import, and the unfinished store is deleted as it quits (RE-66)._
- Progress and error states must be clearly displayed during long-running actions (download, unzip, DB write).
- All UI must be accessible in both light and dark modes, with keyboard navigation and visible focus indicators.

## 13. Centralized Message Display (Info, Warning, Error)

_Built differently (2026-10-01): messages are toasts at the top right, and
errors also dismiss themselves, after 7 seconds. There's no message
history (UC-36)._

- The application displays all information, warning, and error messages in a central location at the top of the screen.
- The message display system supports multiple simultaneous messages, displaying them in a stack or queue (not just the latest message).
- Each message is styled according to its type (info, warning, error).
- Messages are individually dismissible by the user, and info/warning messages auto-dismiss after a timeout.
- The system ensures that no messages are lost if multiple are triggered in quick succession; all are visible until dismissed or expired.
- The message display logic and UI is fully unit tested, including scenarios with multiple messages.

## 14. Accessibility Requirements

_Status (2026-10-01): known gaps are listed in RE-48._

- All UI elements must be accessible to users with disabilities, following WCAG 2.1 AA guidelines where possible.
- All interactive elements must be keyboard-navigable and have visible focus indicators.
- All UI elements must have sufficient color contrast in both light and dark mode.
- All icons and images must have appropriate alt text or aria-labels.
- The application must be fully usable in both light and dark mode, with accessibility maintained in both themes.

---

_Last updated: 2025-07-18; status notes added 2026-10-01_

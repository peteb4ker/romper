import type { AnyUndoAction } from "@romper/shared/undoTypes";

import {
  centsToKey,
  columnsOfEdit,
  editOfSample,
  type NoteName,
  originalNote,
  type SampleEdit,
  type SampleEditChange,
} from "@romper/shared/sampleEdit";
import { withoutSampleExtension } from "@romper/shared/sampleFiles";
import { createActionId } from "@romper/shared/undoTypes";
import React from "react";

import type { SampleData } from "../kitTypes";
import type { SampleTools, VoiceTuning } from "./SampleToolsContext";

import { editKey } from "../../utils/editedAudio";
import { findNote } from "../../utils/noteFinder";
import { loadSampleAudio } from "../../utils/sampleAudioCache";
import { useDefaultTuningKey } from "../../utils/SettingsContext";
import { getSharedAudioContext } from "../../utils/sharedAudioContext";
import { slotKey } from "../../utils/slotKey";
import { useLatestRef } from "../hooks/shared/useLatestRef";
import { saveFailed } from "../hooks/shared/useSettingSave";
import { voiceTunedText } from "./tuningText";

/** The sample whose panel is open */
export interface OpenPanel {
  /** The waveform it was opened from: it's placed beside it */
  anchor: HTMLElement;
  slot: number;
  source: string;
  voice: number;
}

interface Drafts {
  edits: { [slotKey: string]: SampleEdit };
  kitName: string;
}

type Metadata = { [slotKey: string]: SampleData };

interface UseSampleToolsOptions {
  isEditable: boolean;
  kitName: string;
  /** The kit's samples as main has them */
  metadata: Metadata;
  onAddUndoAction?: (action: AnyUndoAction) => void;
  /** Shows edits main has saved, and the kit as modified, without a reload */
  onEditsSaved?: (kitName: string, changes: SampleEditChange[]) => void;
  onMessage?: (text: string, type?: string, duration?: number) => void;
  onPlay: (voice: number, slot: number) => void;
  /** Each voice's name, as its header shows it */
  voiceNames: { [voice: number]: null | string | undefined };
}

/** What a sample's note is kept under: its file, as trimmed */
export function noteId(sample: SampleData): string {
  const edit = editOfSample(sample);
  return `${sample.source_path}\u0000${editKey({ ...edit, tuneCents: 0 })}`;
}

/**
 * Trimming and tuning in the kit editor (docs/developer/trim-and-tune.md):
 * the edits on screen, saving and undoing them, the notes found, and which
 * sample's panel is open.
 */
export function useSampleTools({
  isEditable,
  kitName,
  metadata: savedMetadata,
  onAddUndoAction,
  onEditsSaved,
  onMessage,
  onPlay,
  voiceNames,
}: UseSampleToolsOptions) {
  // Edits on screen that main hasn't answered for yet
  const [drafts, setDrafts] = React.useState<Drafts | null>(null);
  const metadata = React.useMemo(
    () =>
      drafts?.kitName === kitName
        ? withDrafts(savedMetadata, drafts.edits)
        : savedMetadata,
    [drafts, kitName, savedMetadata],
  );
  const metadataRef = useLatestRef(metadata);
  const kitRef = useLatestRef(kitName);

  // The key picked in this kit; another kit starts at the default again
  const defaultKey = useDefaultTuningKey();
  const [picked, setPicked] = React.useState<{
    key: NoteName;
    kitName: string;
  } | null>(null);
  const key = picked?.kitName === kitName ? picked.key : defaultKey;
  const pickKey = React.useCallback(
    (next: NoteName) => setPicked({ key: next, kitName }),
    [kitName],
  );

  // Saves run one at a time, so undo entries are added in the order made
  const saving = React.useRef<Promise<unknown>>(Promise.resolve());
  const applyChanges = React.useCallback(
    (changes: SampleEditChange[], description: string): Promise<boolean> => {
      const before = changes.map((change) => ({
        ...change,
        edit: editOfSample(
          metadataRef.current[slotKey(change.voiceNumber, change.slotNumber)] ??
            {},
        ),
      }));
      const edits = Object.fromEntries(
        changes.map((c) => [slotKey(c.voiceNumber, c.slotNumber), c.edit]),
      );
      setDrafts((prev) => ({
        edits: { ...(prev?.kitName === kitName ? prev.edits : {}), ...edits },
        kitName,
      }));
      const save = saving.current.then(async () => {
        const failed = await saveFailed(
          globalThis.electronAPI?.updateSampleEdits?.(kitName, changes),
          `trims and tunings in kit ${kitName}`,
        );
        if (failed) {
          onMessage?.(
            "Couldn't save the trim or tuning, so nothing changed. Try again.",
            "error",
          );
        } else {
          onEditsSaved?.(kitName, changes);
          onAddUndoAction?.({
            data: { after: changes, before, kitName },
            description,
            id: createActionId(),
            timestamp: new Date(),
            type: "EDIT_SAMPLES",
          });
        }
        // The kit's rows hold it now, or what it was before
        setDrafts((prev) => withoutDrafts(prev, kitName, edits));
        return !failed;
      });
      saving.current = save;
      return save;
    },
    [kitName, metadataRef, onAddUndoAction, onEditsSaved, onMessage],
  );

  // Played once the slot has the edit, which it gets in the same render
  const [toPlay, setToPlay] = React.useState<{
    slot: number;
    voice: number;
  } | null>(null);
  const onPlayRef = useLatestRef(onPlay);
  React.useEffect(() => {
    if (toPlay) onPlayRef.current(toPlay.voice, toPlay.slot);
  }, [onPlayRef, toPlay]);

  const editSample = React.useCallback(
    (voice: number, slot: number, edit: SampleEdit) => {
      const sample = metadataRef.current[slotKey(voice, slot)];
      if (!sample) return;
      setToPlay({ slot, voice });
      const from = editOfSample(sample);
      if (sameEdit(from, edit)) return;
      void applyChanges(
        [{ edit, slotNumber: slot, voiceNumber: voice }],
        describeEdit(withoutSampleExtension(sample.filename), from, edit),
      );
    },
    [applyChanges, metadataRef],
  );

  const { lookForNote, notes } = useNotes(kitName);

  const voiceSamples = React.useCallback(
    (voice: number) =>
      Object.values(metadata).filter(
        (sample) =>
          sample.voice_number === voice &&
          sample.source_status !== "missing" &&
          sample.source_status !== "unreadable",
      ),
    [metadata],
  );
  const voiceName = React.useCallback(
    (voice: number) => voiceNames[voice] || `Voice ${voice}`,
    [voiceNames],
  );

  const voiceTuning = React.useCallback(
    (voice: number): VoiceTuning => {
      const samples = voiceSamples(voice);
      const keys = new Set(
        samples.map((s) => editOfSample(s).tuneKey).filter((k) => k !== null),
      );
      const [only] = keys;
      const tuned =
        keys.size === 1 &&
        samples.every(
          (s) =>
            editOfSample(s).tuneKey === only || notes.get(noteId(s)) === null,
        );
      return {
        atOriginalPitch: !samples.some((s) => isTuned(editOfSample(s))),
        hasSamples: samples.length > 0,
        key: tuned ? only : key,
        name: voiceName(voice),
        tuned,
      };
    },
    [key, notes, voiceName, voiceSamples],
  );

  // A voice with some samples tuned: whether the rest have a note decides
  // what its header says
  React.useEffect(() => {
    if (!isEditable) return;
    for (const voice of [1, 2, 3, 4]) {
      const samples = voiceSamples(voice);
      if (!samples.some((s) => s.tune_key)) continue;
      for (const sample of samples) {
        if (!sample.tune_key) void lookForNote(sample);
      }
    }
  }, [isEditable, lookForNote, voiceSamples]);

  const tuneVoice = React.useCallback(
    async (voice: number, toKey: NoteName) => {
      pickKey(toKey);
      const samples = voiceSamples(voice);
      const found = await Promise.all(
        samples.map(
          async (sample) =>
            originalNote(editOfSample(sample)) ?? (await lookForNote(sample)),
        ),
      );
      if (kitRef.current !== kitName) return;
      const changes: SampleEditChange[] = [];
      samples.forEach((sample, i) => {
        const note = found[i];
        const slot = sample.slot_number ?? 0;
        const now = metadataRef.current[slotKey(voice, slot)];
        // Not a sample that was moved or deleted while its note was looked for
        if (note === null || now?.source_path !== sample.source_path) return;
        changes.push({
          edit: {
            ...editOfSample(now),
            tuneCents: centsToKey(note, toKey),
            tuneKey: toKey,
          },
          slotNumber: slot,
          voiceNumber: voice,
        });
      });
      const name = voiceName(voice);
      const text = voiceTunedText(
        name,
        toKey,
        changes.length,
        samples.length - changes.length,
      );
      if (
        changes.length === 0 ||
        (await applyChanges(changes, `Tune ${name} to ${toKey}`))
      ) {
        onMessage?.(text, "info");
      }
    },
    [
      applyChanges,
      kitName,
      kitRef,
      lookForNote,
      metadataRef,
      onMessage,
      pickKey,
      voiceName,
      voiceSamples,
    ],
  );

  const untuneVoice = React.useCallback(
    async (voice: number) => {
      const changes = voiceSamples(voice)
        .map((sample) => ({
          edit: editOfSample(sample),
          slotNumber: sample.slot_number ?? 0,
          voiceNumber: voice,
        }))
        .filter(({ edit }) => isTuned(edit))
        .map((change) => ({
          ...change,
          edit: { ...change.edit, tuneCents: 0, tuneKey: null },
        }));
      if (changes.length === 0) return;
      const name = voiceName(voice);
      if (await applyChanges(changes, `Put ${name} back at its original pitch`))
        onMessage?.(`${name} is back at its original pitch.`, "info");
    },
    [applyChanges, onMessage, voiceName, voiceSamples],
  );

  // The open panel closes when its sample leaves the slot
  const [opened, setOpened] = React.useState<null | OpenPanel>(null);
  const openSample = opened && metadata[slotKey(opened.voice, opened.slot)];
  const panel =
    isEditable && opened && openSample?.source_path === opened.source
      ? opened
      : null;
  const closePanel = React.useCallback(() => setOpened(null), []);
  const togglePanel = React.useCallback(
    (voice: number, slot: number, anchor: HTMLElement) => {
      const sample = metadataRef.current[slotKey(voice, slot)];
      if (!sample) return;
      setOpened((prev) =>
        prev?.anchor === anchor
          ? null
          : { anchor, slot, source: sample.source_path, voice },
      );
    },
    [metadataRef],
  );

  const tools = React.useMemo<null | SampleTools>(
    () =>
      isEditable
        ? {
            editSample,
            openSlot: panel && { slot: panel.slot, voice: panel.voice },
            togglePanel,
            tuneVoice,
            untuneVoice,
            voiceTuning,
          }
        : null,
    [
      editSample,
      isEditable,
      panel,
      togglePanel,
      tuneVoice,
      untuneVoice,
      voiceTuning,
    ],
  );

  return {
    closePanel,
    key,
    lookForNote,
    /** The kit's samples with the edits on screen */
    metadata,
    notes,
    panel,
    pickKey,
    tools,
  };
}

function describeEdit(name: string, from: SampleEdit, to: SampleEdit): string {
  if (
    from.trimStartFrames !== to.trimStartFrames ||
    from.trimEndFrames !== to.trimEndFrames
  ) {
    return from.tuneCents === to.tuneCents ? `Trim ${name}` : `Reset ${name}`;
  }
  return to.tuneKey ? `Tune ${name} to ${to.tuneKey}` : `Tune ${name}`;
}

/** To a key or by hand. A sample already at its key moves by nothing. */
function isTuned(edit: SampleEdit): boolean {
  return edit.tuneKey !== null || edit.tuneCents !== 0;
}

function sameEdit(a: SampleEdit, b: SampleEdit): boolean {
  return editKey(a) === editKey(b) && a.tuneKey === b.tuneKey;
}

/** The notes found in the open kit's samples, by noteId */
function useNotes(kitName: string) {
  const [notes, setNotes] = React.useState<ReadonlyMap<string, null | number>>(
    () => new Map(),
  );
  const lookForNote = React.useCallback(
    async (sample: SampleData): Promise<null | number> => {
      let note: null | number = null;
      try {
        const ctx = getSharedAudioContext();
        const buffer = await loadSampleAudio(
          {
            kitName,
            sampleSource: sample.source_path,
            slotNumber: sample.slot_number ?? 0,
            voiceNumber: sample.voice_number ?? 1,
          },
          ctx,
        );
        if (buffer) {
          const edit = editOfSample(sample);
          note = await findNote(ctx, buffer, edit, sample.wav_sample_rate);
        }
      } catch (error) {
        console.warn("[useSampleTools] Couldn't find a note:", error);
      }
      const id = noteId(sample);
      setNotes((prev) =>
        prev.get(id) === note && prev.has(id)
          ? prev
          : new Map(prev).set(id, note),
      );
      return note;
    },
    [kitName],
  );
  return { lookForNote, notes };
}

function withDrafts(metadata: Metadata, edits: Drafts["edits"]): Metadata {
  const shown = { ...metadata };
  for (const [slot, edit] of Object.entries(edits)) {
    if (shown[slot]) shown[slot] = { ...shown[slot], ...columnsOfEdit(edit) };
  }
  return shown;
}

/** The drafts without those saved, unless a slot has a newer one */
function withoutDrafts(
  drafts: Drafts | null,
  kitName: string,
  saved: Drafts["edits"],
): Drafts | null {
  if (drafts?.kitName !== kitName) return drafts;
  const left = Object.entries(drafts.edits).filter(
    ([slot, edit]) => saved[slot] !== edit,
  );
  return left.length > 0 ? { edits: Object.fromEntries(left), kitName } : null;
}

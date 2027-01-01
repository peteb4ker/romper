import type { AnyUndoAction } from "@romper/shared/undoTypes";

import {
  columnsOfEdit,
  type SampleEditChange,
} from "@romper/shared/sampleEdit";
import { act, renderHook, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SampleData } from "../../kitTypes";

import { findNote } from "../../../utils/noteFinder";
import { loadSampleAudio } from "../../../utils/sampleAudioCache";
import { noteId, useSampleTools } from "../useSampleTools";

vi.mock("../../../utils/noteFinder", () => ({ findNote: vi.fn() }));
vi.mock("../../../utils/sampleAudioCache", async (original) => ({
  ...(await original<typeof import("../../../utils/sampleAudioCache")>()),
  loadSampleAudio: vi.fn(),
}));

/** Notes by file: MIDI numbers, null for none */
const NOTES: Record<string, null | number> = {
  "hat.wav": null,
  "kick.wav": 41,
  "tom.wav": 45,
};

const row = (voice: number, slot: number, filename: string, over = {}) =>
  ({
    filename,
    slot_number: slot,
    source_path: `/s/${filename}`,
    voice_number: voice,
    wav_sample_rate: 44100,
    ...over,
  }) as SampleData;

const KIT = {
  "1:0": row(1, 0, "kick.wav"),
  "1:1": row(1, 1, "tom.wav"),
  "1:2": row(1, 2, "hat.wav"),
  "2:0": row(2, 0, "hat.wav"),
};

const save = () => vi.mocked(globalThis.electronAPI.updateSampleEdits!);

/** The hook on a kit that takes its saved edits, as the kit editor's does */
function setup(rows: Record<string, SampleData> = KIT, isEditable = true) {
  const undo: AnyUndoAction[] = [];
  const onMessage = vi.fn();
  const onPlay = vi.fn();
  const hook = renderHook(
    ({ kitName }) => {
      const [metadata, setMetadata] = React.useState(rows);
      const onEditsSaved = (_: string, changes: SampleEditChange[]) =>
        setMetadata((prev) => {
          const next = { ...prev };
          for (const { edit, slotNumber, voiceNumber } of changes) {
            const at = `${voiceNumber}:${slotNumber}`;
            next[at] = { ...next[at], ...columnsOfEdit(edit) };
          }
          return next;
        });
      return useSampleTools({
        isEditable,
        kitName,
        metadata,
        onAddUndoAction: (action) => undo.push(action),
        onEditsSaved,
        onMessage,
        onPlay,
        voiceNames: { 1: "Kick" },
      });
    },
    { initialProps: { kitName: "A0" } },
  );
  const tools = () => hook.result.current.tools!;
  const edits = () =>
    Object.values(hook.result.current.metadata).map((s) => s.tune_key ?? null);
  return { edits, hook, onMessage, onPlay, tools, undo };
}

describe("[UC-38] trimming and tuning in the kit editor", () => {
  beforeEach(() => {
    save().mockReset().mockResolvedValue({ success: true });
    vi.mocked(loadSampleAudio).mockImplementation(
      async ({ sampleSource }) =>
        ({ name: sampleSource.replace("/s/", "") }) as unknown as AudioBuffer,
    );
    vi.mocked(findNote).mockImplementation(
      async (_, buffer) => NOTES[(buffer as unknown as { name: string }).name],
    );
  });

  it("tunes every sample with a note, and leaves the others", async () => {
    const { edits, onMessage, tools, undo } = setup();
    await act(() => tools().tuneVoice(1, "C"));

    expect(save()).toHaveBeenCalledTimes(1);
    const [kitName, changes] = save().mock.calls[0];
    expect(kitName).toBe("A0");
    expect(
      changes.map((c) => [c.slotNumber, c.edit.tuneCents, c.edit.tuneKey]),
    ).toEqual([
      [0, -500, "C"],
      [1, 300, "C"],
    ]);
    expect(edits()).toEqual(["C", "C", null, null]);
    expect(onMessage).toHaveBeenCalledWith(
      "Kick: 2 samples tuned to C. 1 without a clear note left as it is.",
      "info",
    );
    expect(tools().voiceTuning(1)).toMatchObject({ key: "C", tuned: true });

    // One undo puts the whole voice back
    expect(undo).toHaveLength(1);
    expect(undo[0]).toMatchObject({
      data: {
        before: [{ edit: { tuneKey: null } }, { edit: { tuneKey: null } }],
      },
      description: "Tune Kick to C",
      type: "EDIT_SAMPLES",
    });
  });

  it("puts a tuned voice back, and tunes it to another key from its own notes", async () => {
    const { edits, onMessage, tools } = setup();
    await act(() => tools().tuneVoice(1, "C"));
    await act(() => tools().tuneVoice(1, "D"));
    expect(save().mock.calls[1][1].map((c) => c.edit.tuneCents)).toEqual([
      -300, 500,
    ]);

    await act(() => tools().untuneVoice(1));
    expect(edits()).toEqual([null, null, null, null]);
    expect(onMessage).toHaveBeenLastCalledWith(
      "Kick is back at its original pitch.",
      "info",
    );
    save().mockClear();
    await act(() => tools().untuneVoice(1));
    expect(save()).not.toHaveBeenCalled();
  });

  it("changes nothing in a voice with no clear note, and says so", async () => {
    const { onMessage, tools } = setup();
    await act(() => tools().tuneVoice(2, "C"));
    expect(save()).not.toHaveBeenCalled();
    expect(onMessage).toHaveBeenCalledWith(
      "No sample in Voice 2 has a clear note, so nothing changed.",
      "info",
    );
  });

  it("counts a voice as tuned only once every sample with a note is", async () => {
    const { hook, tools } = setup({
      ...KIT,
      "1:0": row(1, 0, "kick.wav", { tune_cents: -500, tune_key: "C" }),
    });
    await waitFor(() => expect(hook.result.current.notes.size).toBe(2));
    expect(tools().voiceTuning(1)).toMatchObject({
      atOriginalPitch: false,
      tuned: false,
    });
    expect(tools().voiceTuning(2).atOriginalPitch).toBe(true);
  });

  it("plays a sample after each edit, and saves only a change", async () => {
    const { onPlay, tools, undo } = setup();
    const edit = {
      trimEndFrames: 9000,
      trimStartFrames: null,
      tuneCents: 0,
      tuneKey: null,
    };
    await act(async () => tools().editSample(1, 0, edit));
    await act(async () => tools().editSample(1, 0, edit));
    expect(onPlay).toHaveBeenCalledTimes(2);
    expect(save()).toHaveBeenCalledTimes(1);
    expect(undo.map((u) => u.description)).toEqual(["Trim kick"]);
  });

  it("[Q-01] shows an edit at once, and takes it back if it isn't saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let answer: (r: { error?: string; success: boolean }) => void = () => {};
    save().mockReturnValue(new Promise((r) => (answer = r)) as never);
    const { edits, onMessage, tools, undo } = setup();
    await act(async () =>
      tools().editSample(1, 0, {
        trimEndFrames: null,
        trimStartFrames: null,
        tuneCents: -500,
        tuneKey: "C",
      }),
    );
    expect(edits()[0]).toBe("C");
    await act(async () => answer({ error: "disk full", success: false }));
    expect(edits()[0]).toBeNull();
    expect(undo).toEqual([]);
    expect(onMessage).toHaveBeenCalledWith(
      "Couldn't save the trim or tuning, so nothing changed. Try again.",
      "error",
    );
  });

  it("keeps the key picked until another kit is opened", async () => {
    const { hook, tools } = setup();
    await act(() => tools().tuneVoice(1, "A"));
    expect(hook.result.current.key).toBe("A");
    hook.rerender({ kitName: "A1" });
    expect(hook.result.current.key).toBe("C");
  });

  it("opens one sample's panel, and closes it from the same waveform", () => {
    const { hook, tools } = setup();
    const waveform = document.createElement("button");
    act(() => tools().togglePanel(1, 1, waveform));
    expect(hook.result.current.panel).toMatchObject({ slot: 1, voice: 1 });
    expect(tools().openSlot).toEqual({ slot: 1, voice: 1 });
    act(() => tools().togglePanel(1, 1, waveform));
    expect(hook.result.current.panel).toBeNull();
    act(() => tools().togglePanel(3, 0, waveform));
    expect(hook.result.current.panel).toBeNull();
  });

  it("offers nothing in a kit that can't be edited", () => {
    expect(setup(KIT, false).hook.result.current.tools).toBeNull();
  });

  it("[Q-01] finds no note in a sample that can't be loaded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(loadSampleAudio).mockRejectedValue(new Error("gone"));
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.lookForNote(KIT["1:0"]);
    });
    expect(hook.result.current.notes.get(noteId(KIT["1:0"]))).toBeNull();
  });
});

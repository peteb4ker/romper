import type { Sample } from "@romper/shared/db/schema";

import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../tests/factories/kit.factory";
import { createMockSample } from "../../../../tests/factories/sample.factory";
import { setupElectronAPIMock } from "../../../../tests/mocks/electron/electronAPI";
import { findNote } from "../../utils/noteFinder";
import { createSlotPlaybackStore } from "../hooks/kit-management/slotPlaybackStore";
import KitVoicePanels from "../KitVoicePanels";
import { MockMessageDisplayProvider } from "./MockMessageDisplayProvider";
import { MockSettingsProvider } from "./MockSettingsProvider";

vi.mock("../../utils/noteFinder", () => ({ findNote: vi.fn() }));

const audio = {
  duration: 1,
  getChannelData: () => new Float32Array(44100),
  length: 44100,
  numberOfChannels: 1,
  sampleRate: 44100,
};
vi.mock("../../utils/sampleAudioCache", async (original) => ({
  ...(await original<typeof import("../../utils/sampleAudioCache")>()),
  loadSampleAudio: vi.fn(async () => audio),
}));

const kick = (over: Partial<Sample> = {}) =>
  createMockSample({
    filename: "kick.wav",
    source_path: "/store/A0/kick.wav",
    ...over,
  });

async function show(row: Sample, isEditable = true) {
  const onPlay = vi.fn();
  const onAddUndoAction = vi.fn();
  const onEditsSaved = vi.fn();
  const kit = createMockKitWithRelations({
    editable: isEditable,
    name: "A0",
    samples: [row],
  });
  render(
    <MockSettingsProvider>
      <MockMessageDisplayProvider>
        <KitVoicePanels
          isEditable={isEditable}
          kit={kit}
          kitName="A0"
          onAddUndoAction={onAddUndoAction}
          onEditsSaved={onEditsSaved}
          onPlay={onPlay}
          onSampleSelect={vi.fn()}
          onSaveVoiceName={vi.fn()}
          onStop={vi.fn()}
          onWaveformPlayingChange={vi.fn()}
          samples={{ 1: ["kick.wav"], 2: [], 3: [], 4: [] }}
          selectedSampleIdx={0}
          selectedVoice={1}
          sequencerOpen={false}
          setSelectedSampleIdx={vi.fn()}
          setSelectedVoice={vi.fn()}
          slotPlayback={createSlotPlaybackStore()}
        />
      </MockMessageDisplayProvider>
    </MockSettingsProvider>,
  );
  await act(async () => {});
  return { onAddUndoAction, onEditsSaved, onPlay };
}

const waveform = () => screen.queryByRole("button", { name: /^Trim and tune/ });

describe("[UC-38] trimming and tuning in the voice panels", () => {
  beforeEach(() => {
    setupElectronAPIMock();
    vi.mocked(findNote).mockResolvedValue(41);
  });

  it("opens a sample's panel from its waveform, tunes it and plays it", async () => {
    const { onAddUndoAction, onEditsSaved, onPlay } = await show(kick());
    expect(screen.queryByTestId("sample-tuning-1-0")).not.toBeInTheDocument();
    fireEvent.click(waveform()!);
    await act(async () => {});
    expect(waveform()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("sample-panel-note")).toHaveTextContent(
      "Sounds like F",
    );

    fireEvent.click(screen.getByTestId("tune-sample"));
    await act(async () => {});
    expect(onPlay).toHaveBeenCalled();
    expect(onEditsSaved).toHaveBeenCalledWith("A0", [
      {
        edit: expect.objectContaining({ tuneCents: -500, tuneKey: "C" }),
        slotNumber: 0,
        voiceNumber: 1,
      },
    ]);
    expect(onAddUndoAction).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ tune_cents: -500, tune_key: "C" }, "C", "Tuned to C"],
    [{ tune_cents: 200 }, "+2", "Pitch changed by +2 semitones"],
  ])("labels a tuned row", async (over, label, title) => {
    await show(kick(over));
    const tuning = screen.getByTestId("sample-tuning-1-0");
    expect(tuning).toHaveTextContent(label);
    expect(tuning).toHaveAttribute("title", title);
  });

  it("offers neither in a read-only kit, which still shows the key", async () => {
    await show(kick({ tune_cents: -500, tune_key: "C" }), false);
    expect(waveform()).not.toBeInTheDocument();
    expect(screen.queryByTestId("tune-voice-1")).not.toBeInTheDocument();
    expect(screen.getByTestId("sample-tuning-1-0")).toHaveTextContent("C");
  });

  it("offers a voice's tuning only where it has samples", async () => {
    await show(kick());
    expect(screen.getByTestId("tune-voice-1")).toBeInTheDocument();
    expect(screen.queryByTestId("tune-voice-2")).not.toBeInTheDocument();
  });
});

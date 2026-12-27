import { NO_SAMPLE_EDIT, type SampleEdit } from "@romper/shared/sampleEdit";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { editedAudio, editKey, loadEditedAudio } from "../editedAudio";
import { loadSampleAudio } from "../sampleAudioCache";

vi.mock("../sampleAudioCache", async (original) => ({
  ...(await original<typeof import("../sampleAudioCache")>()),
  loadSampleAudio: vi.fn(),
}));

const edit = (over: Partial<SampleEdit>): SampleEdit => ({
  ...NO_SAMPLE_EDIT,
  ...over,
});

function fakeBuffer(channels: number, length: number, sampleRate: number) {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return {
    duration: length / sampleRate,
    getChannelData: (i: number) => data[i],
    length,
    numberOfChannels: channels,
    sampleRate,
  } as unknown as AudioBuffer;
}

const ctx = { createBuffer: fakeBuffer } as unknown as BaseAudioContext;

function ramp(length: number, sampleRate: number, channels = 1) {
  const buffer = fakeBuffer(channels, length, sampleRate);
  for (let c = 0; c < channels; c++) {
    buffer.getChannelData(c).forEach((_, i, data) => (data[i] = i + 1));
  }
  return buffer;
}

describe("[UC-38] a sample's audio as trimmed and tuned", () => {
  beforeEach(() => vi.mocked(loadSampleAudio).mockReset());

  it("is the same buffer when nothing is edited", () => {
    const buffer = ramp(1000, 1000);
    expect(editedAudio(ctx, buffer, NO_SAMPLE_EDIT)).toBe(buffer);
  });

  it("keeps the trimmed part of every channel", () => {
    const edited = editedAudio(
      ctx,
      ramp(1000, 1000, 2),
      edit({ trimEndFrames: 600, trimStartFrames: 100 }),
    );
    expect(edited.numberOfChannels).toBe(2);
    expect(edited).toHaveLength(500);
    expect(edited.getChannelData(1)[250]).toBe(351);
  });

  it("counts the trim in the file's frames, not the decoded audio's", () => {
    // A 500 Hz file, decoded at 1000 Hz
    const edited = editedAudio(
      ctx,
      ramp(1000, 1000),
      edit({ trimEndFrames: 300, trimStartFrames: 50 }),
      500,
    );
    expect(edited).toHaveLength(500);
    expect(edited.getChannelData(0)[250]).toBe(351);
  });

  it("plays an octave up in half the time", () => {
    const edited = editedAudio(
      ctx,
      ramp(44100, 44100),
      edit({ tuneCents: 1200 }),
    );
    expect(edited.sampleRate).toBe(88200);
    expect(edited.duration).toBeCloseTo(0.5);
  });

  it("makes one buffer for one edit, however often it's asked", () => {
    const buffer = ramp(1000, 1000);
    const first = editedAudio(ctx, buffer, edit({ tuneCents: 100 }));
    expect(
      editedAudio(ctx, buffer, edit({ tuneCents: 100, tuneKey: "C" })),
    ).toBe(first);
    expect(editedAudio(ctx, buffer, edit({ tuneCents: 200 }))).not.toBe(first);
  });

  it("tells edits apart, but not by key", () => {
    expect(editKey(edit({ tuneKey: "C" }))).toBe("");
    expect(editKey(edit({ trimStartFrames: 5 }))).not.toBe(
      editKey(edit({ trimEndFrames: 5 })),
    );
  });

  it("loads a slot's audio edited, and nothing for an empty slot", async () => {
    const slot = {
      kitName: "A0",
      sampleSource: "/kick.wav",
      slotNumber: 0,
      voiceNumber: 1,
    };
    vi.mocked(loadSampleAudio).mockResolvedValueOnce(ramp(1000, 1000));
    const row = { trim_end_frames: 400, wav_sample_rate: 1000 };
    expect((await loadEditedAudio(slot, row, ctx))?.length).toBe(400);
    vi.mocked(loadSampleAudio).mockResolvedValueOnce(null);
    expect(await loadEditedAudio(slot, row, ctx)).toBeNull();
  });
});

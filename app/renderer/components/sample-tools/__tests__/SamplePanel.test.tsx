import type { SampleEdit } from "@romper/shared/sampleEdit";

import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SampleData } from "../../kitTypes";

import { loadSampleAudio } from "../../../utils/sampleAudioCache";
import SamplePanel from "../SamplePanel";
import { TRIM_SAVE_DELAY_MS } from "../TrimWaveform";

vi.mock("../../../utils/sampleAudioCache", async (original) => ({
  ...(await original<typeof import("../../../utils/sampleAudioCache")>()),
  loadSampleAudio: vi.fn(),
}));

const FRAMES = 44100;
const kick = {
  filename: "Kick Boom.wav",
  slot_number: 0,
  source_path: "/s/Kick Boom.wav",
  voice_number: 1,
  wav_sample_rate: 44100,
} as SampleData;

describe("[UC-38] a sample's trim and tune panel", () => {
  let anchor: HTMLButtonElement;
  const onClose = vi.fn();
  const onEdit = vi.fn<(edit: SampleEdit) => void>();
  const onPickKey = vi.fn();
  const onPlay = vi.fn();

  const panel = async (
    over: Partial<SampleData> = {},
    note: null | number | undefined = 41,
  ) => {
    const view = render(
      <SamplePanel
        kitName="A0"
        lookForNote={async () => null}
        note={note}
        onClose={onClose}
        onEdit={onEdit}
        onPickKey={onPickKey}
        onPlay={onPlay}
        panel={{ anchor, slot: 0, source: kick.source_path, voice: 1 }}
        sample={{ ...kick, ...over }}
        tuningKey="C"
      />,
    );
    await act(async () => {});
    return view;
  };
  const noteText = () => screen.getByTestId("sample-panel-note").textContent;
  const lengthText = () =>
    screen.getByTestId("sample-panel-length").textContent;
  const handle = (name: string) => screen.getByRole("slider", { name });

  beforeEach(() => {
    anchor = document.createElement("button");
    document.body.append(anchor);
    vi.mocked(loadSampleAudio).mockResolvedValue({
      duration: 1,
      getChannelData: () => new Float32Array(FRAMES),
      length: FRAMES,
      numberOfChannels: 1,
      sampleRate: 44100,
    } as unknown as AudioBuffer);
  });
  afterEach(() => {
    vi.useRealTimers();
    anchor.remove();
  });

  it("says what it sounds like, and tunes it to the key", async () => {
    await panel();
    expect(noteText()).toBe("Sounds like F");
    expect(lengthText()).toBe("1000 ms");
    fireEvent.click(screen.getByRole("button", { name: "Tune to C" }));
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({ tuneCents: -500, tuneKey: "C" }),
    );
  });

  it("goes back to the original pitch from the same button", async () => {
    // Its note is known from the tuning, even when the trim has none
    await panel({ tune_cents: -500, tune_key: "C" }, null);
    expect(noteText()).toBe("Was F");
    fireEvent.click(screen.getByRole("button", { name: "Tuned to C" }));
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({ tuneCents: 0, tuneKey: null }),
    );
  });

  it("tunes to another key, and keeps it for next time", async () => {
    await panel();
    fireEvent.change(screen.getByLabelText("Key or original pitch"), {
      target: { value: "A" },
    });
    expect(onPickKey).toHaveBeenCalledWith("A");
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({ tuneCents: 400, tuneKey: "A" }),
    );
  });

  it.each([
    ["a key", { tune_cents: -500, tune_key: "C" }, "C"],
    ["a pitch set by hand", { tune_cents: 200 }, "mixed"],
  ])(
    "goes back from %s with the menu, and keeps the trim",
    async (_, tuning, shown) => {
      const view = await panel({ ...tuning, trim_end_frames: 9000 });
      const menu = screen.getByLabelText("Key or original pitch");
      expect(menu).toHaveValue(shown);
      fireEvent.change(menu, { target: { value: "original" } });
      expect(onEdit).toHaveBeenCalledWith({
        trimEndFrames: 9000,
        trimStartFrames: null,
        tuneCents: 0,
        tuneKey: null,
      });
      view.unmount();
      await panel();
      expect(screen.getByLabelText("Key or original pitch")).toHaveValue(
        "original",
      );
    },
  );

  it("offers no key for a sample without a clear note, only semitones", async () => {
    await panel({}, null);
    expect(noteText()).toBe("No clear note");
    expect(screen.queryByTestId("tune-sample")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Raise the pitch"));
    fireEvent.click(screen.getByLabelText("Lower the pitch"), {
      shiftKey: true,
    });
    expect(onEdit.mock.calls.map(([e]) => e.tuneCents)).toEqual([100, -10]);
  });

  it("says it's listening until the note is known", async () => {
    render(
      <SamplePanel
        kitName="A0"
        lookForNote={async () => null}
        note={undefined}
        onClose={onClose}
        onEdit={onEdit}
        onPickKey={onPickKey}
        onPlay={onPlay}
        panel={{ anchor, slot: 0, source: kick.source_path, voice: 1 }}
        sample={kick}
        tuningKey="C"
      />,
    );
    expect(noteText()).toBe("Listening…");
    await act(async () => {});
  });

  it("stops at an octave", async () => {
    await panel({ tune_cents: 1200 });
    expect(screen.getByLabelText("Raise the pitch")).toBeDisabled();
    expect(lengthText()).toBe("500 ms");
  });

  it("saves a run of arrow presses as one trim", async () => {
    await panel();
    vi.useFakeTimers();
    fireEvent.keyDown(handle("End"), { key: "ArrowLeft" });
    fireEvent.keyDown(handle("End"), { key: "ArrowLeft" });
    expect(onEdit).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(TRIM_SAVE_DELAY_MS));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({
        trimEndFrames: FRAMES * 0.98,
        trimStartFrames: null,
      }),
    );
  });

  it("drags a handle, and saves when it's let go", async () => {
    await panel();
    const box = screen.getByTestId("trim-waveform");
    box.getBoundingClientRect = () => ({ left: 100, width: 400 }) as DOMRect;
    const start = handle("Start");
    start.hasPointerCapture = () => true;
    fireEvent.pointerDown(start, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(start, { clientX: 200, pointerId: 1 });
    expect(start).toHaveAttribute("aria-valuetext", "250 ms");
    expect(onEdit).not.toHaveBeenCalled();
    fireEvent.lostPointerCapture(start, { pointerId: 1 });
    expect(onEdit).toHaveBeenCalledWith(
      expect.objectContaining({ trimStartFrames: FRAMES / 4 }),
    );
  });

  it("[Q-02] keeps the 50 ms the Rample needs", async () => {
    await panel();
    fireEvent.keyDown(handle("End"), { key: "Home" });
    expect(handle("End")).toHaveAttribute("aria-valuetext", "50 ms");
  });

  it("[Q-02] can't trim a sample that's already that short", async () => {
    vi.mocked(loadSampleAudio).mockResolvedValue({
      duration: 0.03,
      getChannelData: () => new Float32Array(1323),
      length: 1323,
      numberOfChannels: 1,
      sampleRate: 44100,
    } as unknown as AudioBuffer);
    await panel();
    fireEvent.keyDown(handle("End"), { key: "ArrowLeft" });
    expect(handle("End")).toHaveAttribute("aria-valuetext", "30 ms");
    expect(handle("End")).toHaveAttribute("aria-disabled", "true");
  });

  it("resets the trim and the tuning together", async () => {
    await panel({ trim_end_frames: 9000, tune_cents: 200 });
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(onEdit).toHaveBeenCalledWith({
      trimEndFrames: null,
      trimStartFrames: null,
      tuneCents: 0,
      tuneKey: null,
    });
  });

  it("closes on Escape or a press outside, and gives the focus back", async () => {
    const view = await panel();
    const onKitEscape = vi.fn();
    document.addEventListener("keydown", (e) => {
      if (!e.defaultPrevented) onKitEscape();
    });
    fireEvent.keyDown(screen.getByTestId("sample-panel"), { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onKitEscape).not.toHaveBeenCalled();
    fireEvent.mouseDown(screen.getByTestId("sample-panel"));
    fireEvent.mouseDown(anchor);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(2);
    view.unmount();
    expect(anchor).toHaveFocus();
  });

  it("plays the sample", async () => {
    await panel();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(onPlay).toHaveBeenCalled();
  });
});

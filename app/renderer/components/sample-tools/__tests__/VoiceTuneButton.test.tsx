import { act, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type SampleTools,
  SampleToolsContext,
  type VoiceTuning,
} from "../SampleToolsContext";
import VoiceTuneButton from "../VoiceTuneButton";

describe("[UC-38] tuning a voice from its header", () => {
  const tuneVoice = vi.fn<SampleTools["tuneVoice"]>();
  const untuneVoice = vi.fn<SampleTools["untuneVoice"]>();

  const show = (tuning: Partial<VoiceTuning> = {}) =>
    render(
      <SampleToolsContext.Provider
        value={{
          editSample: vi.fn(),
          openSlot: null,
          togglePanel: vi.fn(),
          tuneVoice,
          untuneVoice,
          voiceTuning: () => ({
            atOriginalPitch: !tuning.tuned,
            hasSamples: true,
            key: "C",
            name: "Kick",
            tuned: false,
            ...tuning,
          }),
        }}
      >
        <VoiceTuneButton voice={1} />
      </SampleToolsContext.Provider>,
    );

  beforeEach(() => {
    tuneVoice.mockReset().mockResolvedValue(undefined);
    untuneVoice.mockReset().mockResolvedValue(undefined);
  });

  it("tunes to the key, and waits while it's working", async () => {
    let finish = () => {};
    tuneVoice.mockReturnValue(new Promise((r) => (finish = r)));
    show();
    const button = screen.getByRole("button", {
      name: "Tune every sample in Kick to C",
    });
    fireEvent.click(button);
    expect(tuneVoice).toHaveBeenCalledWith(1, "C");
    expect(button).toBeDisabled();
    await act(async () => finish());
    expect(button).toBeEnabled();
  });

  it("puts a tuned voice back", async () => {
    show({ tuned: true });
    fireEvent.click(screen.getByRole("button", { name: "Kick is tuned to C" }));
    await act(async () => {});
    expect(untuneVoice).toHaveBeenCalledWith(1);
  });

  it("tunes to a key picked from the menu", async () => {
    show({ tuned: true });
    fireEvent.change(screen.getByLabelText("Key or original pitch"), {
      target: { value: "F♯" },
    });
    await act(async () => {});
    expect(tuneVoice).toHaveBeenCalledWith(1, "F♯");
  });

  it("puts a partly tuned voice back from the menu", async () => {
    show({ atOriginalPitch: false });
    fireEvent.change(screen.getByLabelText("Key or original pitch"), {
      target: { value: "original" },
    });
    await act(async () => {});
    expect(untuneVoice).toHaveBeenCalledWith(1);
  });

  it("isn't there for an empty voice, or a kit that can't be edited", () => {
    show({ hasSamples: false });
    render(<VoiceTuneButton voice={1} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

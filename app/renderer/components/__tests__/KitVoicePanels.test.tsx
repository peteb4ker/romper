import type { FormatValidationResult } from "@romper/shared/audioTypes";
import type { DbResult, Sample, Voice } from "@romper/shared/db/schema";

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../tests/factories/kit.factory";
import { createMockSample } from "../../../../tests/factories/sample.factory";
import { createStoreCheckFinding } from "../../../../tests/factories/storeCheck.factory";
import { createMockVoice } from "../../../../tests/factories/voice.factory";
import { setupElectronAPIMock } from "../../../../tests/mocks/electron/electronAPI";
import { GAIN_SAVE_DELAY_MS } from "../GainKnob";
import { createSlotPlaybackStore } from "../hooks/kit-management/slotPlaybackStore";
import { storeCheckStore } from "../hooks/kit-management/storeCheckStore";
import { MAX_SLOTS_PER_VOICE } from "../hooks/voice-panels/useVoicePanelSlots";
import KitVoicePanels from "../KitVoicePanels";
import { MockMessageDisplayProvider } from "./MockMessageDisplayProvider";
import { MockSettingsProvider } from "./MockSettingsProvider";

type PanelsProps = React.ComponentProps<typeof KitVoicePanels>;

/** A voice as a test describes it: its samples and the voice row's fields */
interface VoiceSpec {
  samples: string[];
  stereo_choice?: Voice["stereo_choice"];
  stereo_mode?: boolean;
  voice: number;
  voiceName: string;
}

const baseProps = {
  kitName: "Kit1",
  onSaveVoiceName: vi.fn(),
  onStop: vi.fn(),
  onWaveformPlayingChange: vi.fn(),
  voices: [
    { samples: ["kick.wav", "snare.wav"], voice: 1, voiceName: "Kick" },
    { samples: ["hat.wav", "clap.wav"], voice: 2, voiceName: "Hat" },
  ] satisfies VoiceSpec[],
};

/**
 * The rows the wrapper's kit is loaded with, for all kits or by kit name.
 * Unset, each sample in `voices` gets a row with no gain.
 */
let kitRows: ((kitName: string) => Sample[]) | Sample[] | undefined;
const setKitRows = (rows: ((kitName: string) => Sample[]) | Sample[]) => {
  kitRows = rows;
};

afterEach(() => {
  vi.clearAllMocks();
  kitRows = undefined;
});

/** The panels for `voices`, holding the selection the way the kit editor does */
function MultiVoicePanelsTestWrapper({
  initialSelectedSampleIdx = 0,
  initialSelectedVoice = 1,
  kitName = baseProps.kitName,
  onGainSaved,
  onPlay = vi.fn(),
  voices = baseProps.voices,
  ...props
}: {
  initialSelectedSampleIdx?: number;
  initialSelectedVoice?: number;
  voices?: VoiceSpec[];
} & Partial<
  Omit<
    PanelsProps,
    | "kit"
    | "samples"
    | "selectedSampleIdx"
    | "selectedVoice"
    | "setSelectedSampleIdx"
    | "setSelectedVoice"
  >
>) {
  const [selectedVoice, setSelectedVoice] = useState(initialSelectedVoice);
  const [selectedSampleIdx, setSelectedSampleIdx] = useState(
    initialSelectedSampleIdx,
  );
  // Gains main saved, put in the loaded kit's rows as the kits store does
  const [savedGains, setSavedGains] = useState<Record<string, number>>({});
  const { kit, samples } = voicesToProps(voices, kitName, savedGains);
  const handleGainSaved = (
    savedKit: string,
    voice: number,
    slot: number,
    gainDb: number,
  ) => {
    setSavedGains((prev) => ({
      ...prev,
      [`${savedKit}:${voice}:${slot}`]: gainDb,
    }));
    onGainSaved?.(savedKit, voice, slot, gainDb);
  };
  return (
    <MockSettingsProvider>
      <MockMessageDisplayProvider>
        <KitVoicePanels
          kit={kit}
          kitName={kitName}
          onGainSaved={handleGainSaved}
          onPlay={onPlay}
          onSampleSelect={() => {}}
          onSaveVoiceName={baseProps.onSaveVoiceName}
          onStop={baseProps.onStop}
          onWaveformPlayingChange={baseProps.onWaveformPlayingChange}
          samples={samples}
          selectedSampleIdx={selectedSampleIdx}
          selectedVoice={selectedVoice}
          sequencerOpen={false}
          setSelectedSampleIdx={setSelectedSampleIdx}
          setSelectedVoice={setSelectedVoice}
          slotPlayback={createSlotPlaybackStore()}
          {...props}
        />
      </MockMessageDisplayProvider>
    </MockSettingsProvider>
  );
}

/**
 * Utility to convert voices array to samples and kit, with the kit's rows
 * and any gains main saved in them
 */
function voicesToProps(
  voices: VoiceSpec[],
  kitName = baseProps.kitName,
  savedGains: Record<string, number> = {},
) {
  const samples: Record<number, string[]> = {};
  for (const { samples: s, voice } of voices) samples[voice] = s;
  const defaultRows = voices.flatMap(({ samples: s, voice }) =>
    s.flatMap((filename, slot) =>
      filename
        ? [
            createMockSample({
              filename,
              kit_name: kitName,
              slot_number: slot,
              source_path: `/src/${filename}`,
              voice_number: voice,
            }),
          ]
        : [],
    ),
  );
  const rows =
    typeof kitRows === "function" ? kitRows(kitName) : (kitRows ?? defaultRows);
  const kit = createMockKitWithRelations({
    alias: kitName,
    name: kitName,
    samples: rows.map((row) => {
      const saved =
        savedGains[`${kitName}:${row.voice_number}:${row.slot_number}`];
      return saved === undefined ? row : { ...row, gain_db: saved };
    }),
    voices: voices.map(({ stereo_choice, stereo_mode, voice, voiceName }) =>
      createMockVoice({
        id: voice,
        kit_name: kitName,
        stereo_choice: stereo_choice ?? null,
        stereo_mode: stereo_mode || false,
        voice_alias: voiceName,
        voice_number: voice,
      }),
    ),
  });
  return { kit, samples };
}

describe("KitVoicePanels", () => {
  beforeEach(() => {
    setupElectronAPIMock();
    vi.clearAllMocks();
  });

  it("renders all voices and samples", () => {
    render(<MultiVoicePanelsTestWrapper />);
    expect(
      screen.getByRole("gridcell", { name: "kick.wav" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("gridcell", { name: "snare.wav" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("gridcell", { name: "hat.wav" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("gridcell", { name: "clap.wav" }),
    ).toBeInTheDocument();
  });

  it("renders global slot numbers on the left side only", () => {
    render(<MultiVoicePanelsTestWrapper />);
    // Check that global slot numbers 1-MAX_SLOTS_PER_VOICE are rendered
    expect(screen.getByTestId("global-slot-number-0")).toHaveTextContent("1");
    expect(screen.getByTestId("global-slot-number-1")).toHaveTextContent("2");
    expect(
      screen.getByTestId(`global-slot-number-${MAX_SLOTS_PER_VOICE - 1}`),
    ).toHaveTextContent(`${MAX_SLOTS_PER_VOICE}`);

    // Verify individual voice panels do not render their own slot numbers
    expect(screen.queryByTestId("slot-number-1-0")).not.toBeInTheDocument();
    expect(screen.queryByTestId("slot-number-2-0")).not.toBeInTheDocument();
  });

  it("renders exactly one drop target per voice when editable", () => {
    render(<MultiVoicePanelsTestWrapper isEditable={true} />);

    // Check that each voice has exactly one drop zone
    expect(screen.getByTestId("drop-zone-voice-1")).toBeInTheDocument();
    expect(screen.getByTestId("drop-zone-voice-2")).toBeInTheDocument();

    // Check that drop zones have proper labels
    expect(screen.getByTestId("drop-zone-voice-1")).toHaveTextContent(
      "Drop WAV files here",
    );
    expect(screen.getByTestId("drop-zone-voice-2")).toHaveTextContent(
      "Drop WAV files here",
    );
  });

  it("does not render drop targets when not editable", () => {
    render(<MultiVoicePanelsTestWrapper isEditable={false} />);

    // No drop zones should be present in read-only mode
    expect(screen.queryByTestId("drop-zone-voice-1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("drop-zone-voice-2")).not.toBeInTheDocument();
  });

  it(`maintains fixed ${MAX_SLOTS_PER_VOICE}-slot height for all voice panels`, () => {
    const voices = [
      { samples: ["sample1.wav"], voice: 1, voiceName: "Voice1" }, // 1 sample
      {
        samples: ["s1.wav", "s2.wav", "s3.wav"],
        voice: 2,
        voiceName: "Voice2",
      }, // 3 samples
      {
        samples: Array.from({ length: 6 }, (_, i) => `sample${i}.wav`),
        voice: 3,
        voiceName: "Voice3",
      }, // 6 samples
      {
        samples: Array.from(
          { length: MAX_SLOTS_PER_VOICE },
          (_, i) => `sample${i}.wav`,
        ),
        voice: 4,
        voiceName: "Voice4",
      }, // MAX_SLOTS_PER_VOICE samples (full)
    ];

    render(<MultiVoicePanelsTestWrapper isEditable={true} voices={voices} />);

    // Each voice panel should have exactly MAX_SLOTS_PER_VOICE rendered slots (samples + empty slots + drop zone)
    const voice1List = screen.getByTestId("sample-list-voice-1");
    const voice2List = screen.getByTestId("sample-list-voice-2");
    const voice3List = screen.getByTestId("sample-list-voice-3");
    const voice4List = screen.getByTestId("sample-list-voice-4");

    // All should have exactly MAX_SLOTS_PER_VOICE list items (slots)
    expect(voice1List.children).toHaveLength(MAX_SLOTS_PER_VOICE);
    expect(voice2List.children).toHaveLength(MAX_SLOTS_PER_VOICE);
    expect(voice3List.children).toHaveLength(MAX_SLOTS_PER_VOICE);
    expect(voice4List.children).toHaveLength(MAX_SLOTS_PER_VOICE);

    // Voice 1-3 should have drop zones (not full)
    expect(screen.getByTestId("drop-zone-voice-1")).toBeInTheDocument();
    expect(screen.getByTestId("drop-zone-voice-2")).toBeInTheDocument();
    expect(screen.getByTestId("drop-zone-voice-3")).toBeInTheDocument();

    // Voice 4 should not have drop zone (full)
    expect(screen.queryByTestId("drop-zone-voice-4")).not.toBeInTheDocument();
  });

  describe("Sample metadata handling", () => {
    it("handles missing electronAPI gracefully", () => {
      vi.stubGlobal("electronAPI", undefined);

      expect(() => {
        render(<MultiVoicePanelsTestWrapper />);
      }).not.toThrow();

      vi.unstubAllGlobals();
    });

    it("[Q-01] reads the details from the kit's rows, without asking main (#452)", () => {
      setKitRows([
        createMockSample({
          filename: "kick.wav",
          gain_db: 4,
          kit_name: "Kit1",
          slot_number: 0,
          source_path: "/src/kick.wav",
          voice_number: 1,
        }),
      ]);

      render(<MultiVoicePanelsTestWrapper isEditable />);

      expect(
        within(screen.getByTestId("voice-panel-1"))
          .getAllByRole("slider")[0]
          .getAttribute("aria-valuenow"),
      ).toBe("4");
      expect(globalThis.electronAPI.getAllSamplesForKit).not.toHaveBeenCalled();
    });
  });

  describe("[UC-24] gain per slot, not per file name (RE-45)", () => {
    // Two files named dup.wav in voice 1 (from different folders) and a
    // third in voice 2, each with its own gain
    const twins = [
      { samples: ["dup.wav", "dup.wav"], voice: 1, voiceName: "One" },
      { samples: ["dup.wav"], voice: 2, voiceName: "Two" },
    ];
    const row = (voice: number, slot: number, gain: number) =>
      createMockSample({
        filename: "dup.wav",
        gain_db: gain,
        kit_name: "Kit1",
        slot_number: slot,
        source_path: `/src${voice}${slot}/dup.wav`,
        voice_number: voice,
      });

    beforeEach(() => {
      setKitRows([row(1, 0, 6), row(1, 1, -3), row(2, 0, 0)]);
    });

    // The gain knob in each sample slot of a voice
    const knobs = (voice: number) =>
      within(screen.getByTestId(`voice-panel-${voice}`))
        .getAllByRole("row", { name: /^Sample / })
        .map((slot) => within(slot).getByRole("slider"));
    const gains = (voice: number) =>
      knobs(voice).map((knob) => knob.getAttribute("aria-valuenow"));

    it("shows each slot's own gain", async () => {
      render(<MultiVoicePanelsTestWrapper isEditable voices={twins} />);

      await waitFor(() => expect(gains(1)).toEqual(["6", "-3"]));
      expect(gains(2)).toEqual(["0"]);
    });

    it("changes only the slot whose gain is set", async () => {
      render(<MultiVoicePanelsTestWrapper isEditable voices={twins} />);
      await waitFor(() => expect(gains(1)).toEqual(["6", "-3"]));

      fireEvent.wheel(knobs(1)[1], { deltaY: -100 });

      // Saved once the wheel stops (RE-88)
      await waitFor(() =>
        expect(globalThis.electronAPI.updateSampleGain).toHaveBeenCalledWith(
          "Kit1",
          1,
          1,
          -2,
        ),
      );
      await waitFor(() => expect(gains(1)).toEqual(["6", "-2"]));
      expect(gains(2)).toEqual(["0"]);
    });
  });

  describe("Voice panel rendering with different kit configurations", () => {
    it("renders with null kit (fallback voice data)", () => {
      const { samples } = voicesToProps(baseProps.voices);
      render(
        <MockSettingsProvider>
          <MockMessageDisplayProvider>
            <KitVoicePanels
              kit={null}
              kitName="TestKit"
              onPlay={vi.fn()}
              onSampleSelect={vi.fn()}
              onSaveVoiceName={vi.fn()}
              onStop={vi.fn()}
              onWaveformPlayingChange={vi.fn()}
              samples={samples}
              selectedSampleIdx={0}
              selectedVoice={1}
              sequencerOpen={false}
              setSelectedSampleIdx={() => {}}
              setSelectedVoice={() => {}}
              slotPlayback={createSlotPlaybackStore()}
            />
          </MockMessageDisplayProvider>
        </MockSettingsProvider>,
      );

      expect(screen.getByTestId("voice-panel-1")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel-2")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel-3")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel-4")).toBeInTheDocument();
    });

    it("renders with kit that has no voices", () => {
      const kit = createMockKitWithRelations({
        alias: "TestKit",
        name: "TestKit",
        voices: [],
      });
      const samples = {};

      render(
        <MockSettingsProvider>
          <MockMessageDisplayProvider>
            <KitVoicePanels
              kit={kit}
              kitName="TestKit"
              onPlay={vi.fn()}
              onSampleSelect={vi.fn()}
              onSaveVoiceName={vi.fn()}
              onStop={vi.fn()}
              onWaveformPlayingChange={vi.fn()}
              samples={samples}
              selectedSampleIdx={0}
              selectedVoice={1}
              sequencerOpen={false}
              setSelectedSampleIdx={() => {}}
              setSelectedVoice={() => {}}
              slotPlayback={createSlotPlaybackStore()}
            />
          </MockMessageDisplayProvider>
        </MockSettingsProvider>,
      );

      expect(screen.getByTestId("voice-panel-1")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel-2")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel-3")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel-4")).toBeInTheDocument();
    });
  });

  describe("Stereo drag handling", () => {
    it("renders with stereo drag info", () => {
      render(<MultiVoicePanelsTestWrapper isEditable={true} />);

      // Component should render successfully with stereo drag handling
      expect(screen.getByTestId("voice-panels-row")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel-1")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel-2")).toBeInTheDocument();
    });
  });

  describe("Props edge cases", () => {
    it("renders with missing optional props", () => {
      const minimalProps = {
        kit: createMockKitWithRelations({
          alias: "TestKit",
          name: "TestKit",
          voices: [],
        }),
        kitName: "TestKit",
        onPlay: vi.fn(),

        onSampleSelect: vi.fn(),
        onSaveVoiceName: vi.fn(),
        onStop: vi.fn(),
        onWaveformPlayingChange: vi.fn(),
        samples: {},
        selectedSampleIdx: 0,
        selectedVoice: 1,
        sequencerOpen: false,
        setSelectedSampleIdx: vi.fn(),
        setSelectedVoice: vi.fn(),
        slotPlayback: createSlotPlaybackStore(),
      };

      expect(() => {
        render(
          <MockSettingsProvider>
            <MockMessageDisplayProvider>
              <KitVoicePanels {...minimalProps} />
            </MockMessageDisplayProvider>
          </MockSettingsProvider>,
        );
      }).not.toThrow();
    });

    it("handles undefined isEditable prop (defaults to false)", () => {
      const { kit, samples } = voicesToProps(baseProps.voices);
      render(
        <MockSettingsProvider>
          <MockMessageDisplayProvider>
            <KitVoicePanels
              kit={kit}
              kitName="TestKit"
              onPlay={vi.fn()}
              onSampleSelect={vi.fn()}
              onSaveVoiceName={vi.fn()}
              onStop={vi.fn()}
              onWaveformPlayingChange={vi.fn()}
              samples={samples}
              selectedSampleIdx={0}
              selectedVoice={1}
              sequencerOpen={false}
              setSelectedSampleIdx={() => {}}
              setSelectedVoice={() => {}}
              slotPlayback={createSlotPlaybackStore()}
            />
          </MockMessageDisplayProvider>
        </MockSettingsProvider>,
      );

      // Should not have drop zones when isEditable is undefined (defaults to false)
      expect(screen.queryByTestId("drop-zone-voice-1")).not.toBeInTheDocument();
    });
  });

  describe("[UC-11] [UC-24] Gain changes (RE-35)", () => {
    it("[Q-01] writes the gain, then shows it and the kit as modified in the loaded kit (#452)", async () => {
      const onGainSaved = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onGainSaved={onGainSaved}
        />,
      );
      // The knob turns once the kit's gains are read (#628)
      await waitFor(() =>
        expect(screen.getAllByRole("slider")[0]).toHaveAttribute(
          "aria-valuenow",
          "0",
        ),
      );

      fireEvent.wheel(screen.getAllByRole("slider")[0], { deltaY: -100 });

      // Saved once the wheel stops (RE-88)
      await waitFor(() =>
        expect(globalThis.electronAPI.updateSampleGain).toHaveBeenCalledWith(
          "Kit1",
          1,
          0,
          1,
        ),
      );
      await waitFor(() =>
        expect(onGainSaved).toHaveBeenCalledWith("Kit1", 1, 0, 1),
      );
      // The knob shows the saved gain from the kit's rows; main isn't asked
      // for the details again
      expect(screen.getAllByRole("slider")[0]).toHaveAttribute(
        "aria-valuenow",
        "1",
      );
      expect(globalThis.electronAPI.getAllSamplesForKit).not.toHaveBeenCalled();
    });
  });

  // RE-88: each wheel notch used to be a database write
  describe("[Q-01] [UC-24] a turn of the gain knob is saved once (RE-88)", () => {
    const voices = [{ samples: ["kick.wav"], voice: 1, voiceName: "Kick" }];
    const knob = () =>
      within(screen.getByTestId("voice-panel-1")).getAllByRole("slider")[0];

    const renderKnob = async () => {
      const view = render(
        <MultiVoicePanelsTestWrapper isEditable voices={voices} />,
      );
      await waitFor(() =>
        expect(knob()).not.toHaveAttribute("aria-disabled", "true"),
      );
      return view;
    };

    it("saves a burst of wheel notches once, with the last gain", async () => {
      await renderKnob();

      for (let i = 0; i < 5; i++) fireEvent.wheel(knob(), { deltaY: -100 });

      // Each notch shows at once; the save waits for the wheel to stop
      expect(knob()).toHaveAttribute("aria-valuenow", "5");
      expect(globalThis.electronAPI.updateSampleGain).not.toHaveBeenCalled();
      await waitFor(() =>
        expect(globalThis.electronAPI.updateSampleGain).toHaveBeenCalledWith(
          "Kit1",
          1,
          0,
          5,
        ),
      );
      await act(
        () => new Promise((resolve) => setTimeout(resolve, GAIN_SAVE_DELAY_MS)),
      );
      expect(globalThis.electronAPI.updateSampleGain).toHaveBeenCalledTimes(1);
    });

    it("saves a turn that's under way when the kit is closed", async () => {
      const { unmount } = await renderKnob();

      fireEvent.wheel(knob(), { deltaY: -100 });
      fireEvent.wheel(knob(), { deltaY: -100 });
      unmount();

      expect(globalThis.electronAPI.updateSampleGain).toHaveBeenCalledTimes(1);
      expect(globalThis.electronAPI.updateSampleGain).toHaveBeenCalledWith(
        "Kit1",
        1,
        0,
        2,
      );
    });
  });

  describe("[UC-24] [UC-36] a gain that isn't saved (RE-91)", () => {
    const voices = [{ samples: ["kick.wav"], voice: 1, voiceName: "Kick" }];

    beforeEach(() => {
      setKitRows([
        createMockSample({
          filename: "kick.wav",
          gain_db: -3,
          kit_name: "Kit1",
          slot_number: 0,
          source_path: "/src/kick.wav",
          voice_number: 1,
        }),
      ]);
    });

    const knob = () =>
      within(screen.getByTestId("voice-panel-1")).getAllByRole("slider")[0];
    const gain = () => knob().getAttribute("aria-valuenow");

    it("puts a refused gain back and says so", async () => {
      vi.mocked(globalThis.electronAPI.updateSampleGain).mockResolvedValue({
        error: "Sample not found: kit=Kit1, voice=1, slot=0",
        success: false,
      });
      const onGainSaved = vi.fn();
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable
          onGainSaved={onGainSaved}
          onMessage={onMessage}
          voices={voices}
        />,
      );
      await waitFor(() => expect(gain()).toBe("-3"));

      fireEvent.wheel(knob(), { deltaY: -100 });

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Couldn't save the gain for kick.wav, so it's back to -3 dB. Try again.",
          "error",
        ),
      );
      // The restore and the message are sent together; the knob shows the
      // restored gain once React renders it
      await waitFor(() => expect(gain()).toBe("-3"));
      expect(onMessage.mock.calls[0][0]).not.toMatch(/not found|Error:/);
      expect(onGainSaved).not.toHaveBeenCalled();
    });

    it("gives one message for a turn whose saves all fail", async () => {
      vi.mocked(globalThis.electronAPI.updateSampleGain).mockRejectedValue(
        new Error("IPC channel closed"),
      );
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable
          onMessage={onMessage}
          voices={voices}
        />,
      );
      await waitFor(() => expect(gain()).toBe("-3"));

      fireEvent.wheel(knob(), { deltaY: -100 });
      fireEvent.wheel(knob(), { deltaY: -100 });
      fireEvent.wheel(knob(), { deltaY: -100 });

      // Only the latest step's failure restores and reports; the knob shows
      // the restored gain once React renders it
      await waitFor(() => expect(onMessage).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(gain()).toBe("-3"));
      expect(onMessage).toHaveBeenCalledTimes(1);
    });

    it("[Q-02] puts the gain back when main gives no answer (#543)", async () => {
      // The preload method is missing, so the optional call gives undefined
      setupElectronAPIMock({
        ...globalThis.electronAPI,
        updateSampleGain: undefined,
      });
      const onGainSaved = vi.fn();
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable
          onGainSaved={onGainSaved}
          onMessage={onMessage}
          voices={voices}
        />,
      );
      await waitFor(() => expect(gain()).toBe("-3"));

      fireEvent.wheel(knob(), { deltaY: -100 });

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Couldn't save the gain for kick.wav, so it's back to -3 dB. Try again.",
          "error",
        ),
      );
      await waitFor(() => expect(gain()).toBe("-3"));
      expect(onGainSaved).not.toHaveBeenCalled();
    });

    it("says nothing when the gain is saved", async () => {
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable
          onMessage={onMessage}
          voices={voices}
        />,
      );
      await waitFor(() => expect(gain()).toBe("-3"));

      fireEvent.wheel(knob(), { deltaY: -100 });

      await waitFor(() =>
        expect(globalThis.electronAPI.updateSampleGain).toHaveBeenCalled(),
      );
      await act(async () => {});
      expect(gain()).toBe("-2");
      expect(onMessage).not.toHaveBeenCalled();
    });
  });

  describe("[UC-18] [UC-24] a gain that fails after you step to another kit (#565)", () => {
    const voices = [{ samples: ["kick.wav"], voice: 1, voiceName: "Kick" }];
    const knob = () =>
      within(screen.getByTestId("voice-panel-1")).getAllByRole("slider")[0];
    const gain = () => knob().getAttribute("aria-valuenow");

    it("isn't put back on the next kit's slot", async () => {
      setKitRows((kitName: string) => [
        createMockSample({
          filename: "kick.wav",
          gain_db: kitName === "Kit1" ? -3 : 2,
          kit_name: kitName,
          slot_number: 0,
          source_path: "/src/kick.wav",
          voice_number: 1,
        }),
      ]);
      let answer: (result: {
        error: string;
        success: false;
      }) => void = () => {};
      vi.mocked(globalThis.electronAPI.updateSampleGain).mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const onMessage = vi.fn();
      const { rerender } = render(
        <MultiVoicePanelsTestWrapper
          isEditable
          kitName="Kit1"
          onMessage={onMessage}
          voices={voices}
        />,
      );
      await waitFor(() => expect(gain()).toBe("-3"));
      fireEvent.wheel(knob(), { deltaY: -100 });

      rerender(
        <MultiVoicePanelsTestWrapper
          isEditable
          kitName="Kit2"
          onMessage={onMessage}
          voices={voices}
        />,
      );
      await waitFor(() => expect(gain()).toBe("2"));
      await act(async () => {
        answer({ error: "disk full", success: false });
      });

      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(gain()).toBe("2");
    });
  });

  describe("[UC-28] Voice linking layout", () => {
    it("should hide secondary voice panel when linked", () => {
      const voices = [
        {
          samples: ["kick.wav"],
          stereo_mode: true,
          voice: 1,
          voiceName: "Kick",
        },
        { samples: [], voice: 2, voiceName: "Hat" },
        { samples: ["tom.wav"], voice: 3, voiceName: "Tom" },
        { samples: [], voice: 4, voiceName: "Perc" },
      ];

      render(<MultiVoicePanelsTestWrapper isEditable={true} voices={voices} />);

      const panel1 = screen.getByTestId("voice-panel-1");
      const panel2 = screen.getByTestId("voice-panel-2");
      expect(panel1.className).toContain("flex-1");
      expect(panel2.className).toContain("hidden");
    });

    it("should not render chain icon between merged pair", () => {
      const voices = [
        {
          samples: ["kick.wav"],
          stereo_mode: true,
          voice: 1,
          voiceName: "Kick",
        },
        { samples: [], voice: 2, voiceName: "Hat" },
        { samples: ["tom.wav"], voice: 3, voiceName: "Tom" },
        { samples: [], voice: 4, voiceName: "Perc" },
      ];

      render(<MultiVoicePanelsTestWrapper isEditable={true} voices={voices} />);

      // Chain icon between voices 1-2 should not exist (voice 1 is primary)
      expect(screen.queryByTestId("chain-icon-1-2")).not.toBeInTheDocument();
      // Chain icon between 2-3 should not exist (voice 2 is secondary in linked pair)
      expect(screen.queryByTestId("chain-icon-2-3")).not.toBeInTheDocument();
      // Chain icon between 3-4 should still exist (neither is linked)
      expect(screen.getByTestId("chain-icon-3-4")).toBeInTheDocument();
    });

    it("should show chain icons when unlinked", () => {
      render(<MultiVoicePanelsTestWrapper isEditable={true} />);

      // Chain icons should exist between all adjacent unlinked voices and be visible
      const linkButton = screen.getByTestId("link-button-1-2");
      expect(linkButton.className).toContain("btn-quiet");
    });

    it("should render stereo badge in header when linked", () => {
      const voices = [
        {
          samples: ["kick.wav"],
          stereo_mode: true,
          voice: 1,
          voiceName: "Kick",
        },
        { samples: [], voice: 2, voiceName: "Hat" },
        { samples: ["tom.wav"], voice: 3, voiceName: "Tom" },
        { samples: [], voice: 4, voiceName: "Perc" },
      ];

      render(<MultiVoicePanelsTestWrapper isEditable={true} voices={voices} />);

      expect(screen.getByTestId("stereo-badge-1")).toBeInTheDocument();
      expect(screen.getByText("Stereo")).toBeInTheDocument();
    });

    it("should render unlinked voices with flex-1", () => {
      render(<MultiVoicePanelsTestWrapper isEditable={true} />);

      const panel1 = screen.getByTestId("voice-panel-1");
      const panel2 = screen.getByTestId("voice-panel-2");
      expect(panel1.className).toContain("flex-1");
      expect(panel2.className).toContain("flex-1");
    });

    it("should call link handler when chain icon clicked with empty secondary voice", async () => {
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);

      const voices = [
        { samples: ["kick.wav"], voice: 1, voiceName: "Kick" },
        { samples: [], voice: 2, voiceName: "Hat" },
        { samples: ["tom.wav"], voice: 3, voiceName: "Tom" },
        { samples: [], voice: 4, voiceName: "Perc" },
      ];

      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={onKitUpdated}
          voices={voices}
        />,
      );

      const linkButton = screen.getByTestId("link-button-1-2");
      await act(async () => {
        fireEvent.click(linkButton);
      });

      await waitFor(() => {
        expect(globalThis.electronAPI.updateVoiceStereoMode).toHaveBeenCalled();
      });
    });

    it("should block linking when secondary voice has samples", async () => {
      const voices = [
        { samples: ["kick.wav"], voice: 1, voiceName: "Kick" },
        { samples: ["hat.wav"], voice: 2, voiceName: "Hat" },
        { samples: ["tom.wav"], voice: 3, voiceName: "Tom" },
        { samples: [], voice: 4, voiceName: "Perc" },
      ];

      render(<MultiVoicePanelsTestWrapper isEditable={true} voices={voices} />);

      const linkButton = screen.getByTestId("link-button-1-2");
      await act(async () => {
        fireEvent.click(linkButton);
      });

      // Should not call updateVoiceStereoMode since secondary has samples
      expect(
        globalThis.electronAPI.updateVoiceStereoMode,
      ).not.toHaveBeenCalled();
    });

    it("should link unlinked voices 3-4 when chain icon clicked", async () => {
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);
      const voices = [
        {
          samples: ["kick.wav"],
          stereo_mode: true,
          voice: 1,
          voiceName: "Kick",
        },
        { samples: [], voice: 2, voiceName: "Hat" },
        { samples: ["tom.wav"], voice: 3, voiceName: "Tom" },
        { samples: [], voice: 4, voiceName: "Perc" },
      ];

      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={onKitUpdated}
          voices={voices}
        />,
      );

      // Chain icon between 3-4 should exist
      const linkButton = screen.getByTestId("link-button-3-4");
      await act(async () => {
        fireEvent.click(linkButton);
      });

      // Should call updateVoiceStereoMode for voice 3 since it's not linked
      await waitFor(() => {
        expect(globalThis.electronAPI.updateVoiceStereoMode).toHaveBeenCalled();
      });
    });

    it("should call unlink handler when stereo badge clicked", async () => {
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);

      const voices = [
        {
          samples: ["kick.wav"],
          stereo_mode: true,
          voice: 1,
          voiceName: "Kick",
        },
        { samples: [], voice: 2, voiceName: "Hat" },
        { samples: ["tom.wav"], voice: 3, voiceName: "Tom" },
        { samples: [], voice: 4, voiceName: "Perc" },
      ];

      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={onKitUpdated}
          voices={voices}
        />,
      );

      const stereoBadge = screen.getByTestId("stereo-badge-1");
      await act(async () => {
        fireEvent.click(stereoBadge);
      });

      await waitFor(() => {
        expect(globalThis.electronAPI.updateVoiceStereoMode).toHaveBeenCalled();
      });
    });
  });
  describe("[UC-28] [UC-36] telling the user about a refused link (RE-40)", () => {
    const voices = (secondary: string[], stereo = false) => [
      { samples: ["kick.wav"], stereo_mode: stereo, voice: 1, voiceName: "A" },
      { samples: secondary, voice: 2, voiceName: "B" },
      { samples: [], voice: 3, voiceName: "C" },
      { samples: [], voice: 4, voiceName: "D" },
    ];

    it("says why when the right-hand voice has samples", async () => {
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onMessage={onMessage}
          voices={voices(["hat.wav"])}
        />,
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId("link-button-1-2"));
      });

      expect(
        globalThis.electronAPI.updateVoiceStereoMode,
      ).not.toHaveBeenCalled();
      expect(onMessage).toHaveBeenCalledWith(
        "Voices 1 and 2 can't be linked: voice 2 has samples.",
        "warning",
      );
    });

    it("reports a link main refuses", async () => {
      const onMessage = vi.fn();
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);
      vi.mocked(globalThis.electronAPI.updateVoiceStereoMode).mockResolvedValue(
        {
          error:
            "Kit Kit1 isn't editable. Make it editable to link or unlink voices.",
          success: false,
        },
      );
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={onKitUpdated}
          onMessage={onMessage}
          voices={voices([])}
        />,
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId("link-button-1-2"));
      });

      // Main's refusal, as main says it
      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Kit Kit1 isn't editable. Make it editable to link or unlink voices.",
          "error",
        ),
      );
      consoleError.mockRestore();
    });

    it("reports a link whose write throws", async () => {
      const onMessage = vi.fn();
      vi.mocked(globalThis.electronAPI.updateVoiceStereoMode).mockRejectedValue(
        new Error("SQLITE_BUSY: database is locked"),
      );
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onMessage={onMessage}
          voices={voices([])}
        />,
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId("link-button-1-2"));
      });

      await waitFor(() => expect(onMessage).toHaveBeenCalledTimes(1));
      expect(onMessage.mock.calls[0][0]).not.toMatch(/SQLITE|Error:/);
      consoleError.mockRestore();
    });

    it("says nothing when the link works", async () => {
      const onMessage = vi.fn();
      vi.mocked(globalThis.electronAPI.updateVoiceStereoMode).mockResolvedValue(
        {
          success: true,
        },
      );
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={vi.fn().mockResolvedValue(undefined)}
          onMessage={onMessage}
          voices={voices([])}
        />,
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId("link-button-1-2"));
      });

      await waitFor(() =>
        expect(globalThis.electronAPI.updateVoiceStereoMode).toHaveBeenCalled(),
      );
      expect(onMessage).not.toHaveBeenCalled();
    });

    it("reports an unlink main refuses, and doesn't reload", async () => {
      const onMessage = vi.fn();
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);
      vi.mocked(globalThis.electronAPI.updateVoiceStereoMode).mockResolvedValue(
        {
          error: "Kit Kit1 isn't editable.",
          success: false,
        },
      );
      const consoleError = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={onKitUpdated}
          onMessage={onMessage}
          voices={voices([], true)}
        />,
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId("stereo-badge-1"));
      });

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Voices 1 and 2 weren't unlinked. Check that the kit is editable, then try again.",
          "error",
        ),
      );
      expect(onKitUpdated).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });
  });

  describe("[Q-02] a link or unlink that gets no answer from main (#543)", () => {
    const voices = (stereo: boolean) => [
      { samples: ["kick.wav"], stereo_mode: stereo, voice: 1, voiceName: "A" },
      { samples: [], voice: 2, voiceName: "B" },
      { samples: [], voice: 3, voiceName: "C" },
      { samples: [], voice: 4, voiceName: "D" },
    ];

    beforeEach(() => {
      // The preload method is missing, so the optional call gives undefined
      setupElectronAPIMock({
        ...globalThis.electronAPI,
        updateVoiceStereoMode: undefined,
      });
      vi.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
      vi.mocked(console.error).mockRestore();
    });

    it("says the link failed", async () => {
      const onMessage = vi.fn();
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={onKitUpdated}
          onMessage={onMessage}
          voices={voices(false)}
        />,
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId("link-button-1-2"));
      });

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Voices 1 and 2 weren't linked. Check that the kit is editable and voice 2 is empty, then try again.",
          "error",
        ),
      );
    });

    it("says the unlink failed, and doesn't reload", async () => {
      const onMessage = vi.fn();
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={onKitUpdated}
          onMessage={onMessage}
          voices={voices(true)}
        />,
      );

      await act(async () => {
        fireEvent.click(screen.getByTestId("stereo-badge-1"));
      });

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Voices 1 and 2 weren't unlinked. Check that the kit is editable, then try again.",
          "error",
        ),
      );
      expect(onKitUpdated).not.toHaveBeenCalled();
    });
  });

  // RE-71: stereo linking is an edit
  describe("[UC-28] on a read-only kit", () => {
    it("offers no link control", () => {
      render(<MultiVoicePanelsTestWrapper isEditable={false} />);
      expect(screen.queryByTestId(/^link-button-/)).toBeNull();
    });

    it("shows the stereo pair without letting it be unlinked", () => {
      const voices = [
        {
          samples: ["kick.wav"],
          stereo_mode: true,
          voice: 1,
          voiceName: "Kick",
        },
        { samples: [], voice: 2, voiceName: "Hat" },
        { samples: [], voice: 3, voiceName: "Tom" },
        { samples: [], voice: 4, voiceName: "Perc" },
      ];
      render(
        <MultiVoicePanelsTestWrapper isEditable={false} voices={voices} />,
      );
      const badge = screen.getByTestId("stereo-badge-1");
      expect(badge.tagName).not.toBe("BUTTON");
      expect(badge).toHaveTextContent("Stereo");
    });
  });

  // #537 final stereo rules v2: drops, unlink, notes, labels, quarantine
  describe("[UC-19] [UC-28] stereo samples", () => {
    const wav = (channels: number): DbResult<FormatValidationResult> => ({
      data: { issues: [], isValid: true, metadata: { channels } },
      success: true,
    });
    const row = (
      voice: number,
      slot: number,
      filename: string,
      channels: number,
    ): Sample =>
      createMockSample({
        filename,
        gain_db: 0,
        id: voice * 100 + slot,
        kit_name: "Kit1",
        slot_number: slot,
        source_path: `/samples/${filename}`,
        voice_number: voice,
        wav_bit_depth: 16,
        wav_bitrate: null,
        wav_channels: channels,
        wav_sample_rate: 44100,
      });
    /** Voice 1 holds a mono kick; the rest as given */
    const kitVoices = ({
      choice3 = null as Voice["stereo_choice"],
      stereo1 = false,
      stereo2 = false,
      v2 = [] as string[],
    } = {}) => [
      { samples: ["kick.wav"], stereo_mode: stereo1, voice: 1, voiceName: "A" },
      { samples: v2, stereo_mode: stereo2, voice: 2, voiceName: "B" },
      { samples: [], stereo_choice: choice3, voice: 3, voiceName: "C" },
      { samples: [], voice: 4, voiceName: "D" },
    ];
    const metadata = (...rows: Sample[]) => setKitRows(rows);

    async function dropOn(voice: number, fileName: string, channels: number) {
      vi.mocked(globalThis.electronAPI.validateSampleFormat).mockResolvedValue(
        wav(channels),
      );
      const file = new File(["x"], fileName, { type: "audio/wav" });
      await act(async () => {
        fireEvent.drop(screen.getByTestId(`drop-zone-voice-${voice}`), {
          dataTransfer: {
            files: [file],
            items: [{ kind: "file" }],
            types: ["Files"],
          },
        });
      });
    }

    beforeEach(() => {
      metadata(row(1, 0, "kick.wav", 1));
      vi.mocked(globalThis.electronAPI.updateVoiceStereoMode).mockResolvedValue(
        {
          success: true,
        },
      );
    });

    it("asks Link or Keep mono for a stereo sample rule 2 would link, and Link links", async () => {
      const onSampleAdd = vi.fn().mockResolvedValue(true);
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={vi.fn().mockResolvedValue(undefined)}
          onMessage={onMessage}
          onSampleAdd={onSampleAdd}
          voices={kitVoices()}
        />,
      );

      void dropOn(3, "pad.wav", 2);
      const prompt = await screen.findByTestId("stereo-drop-prompt");
      expect(screen.getByRole("dialog")).toHaveAccessibleName(
        "pad.wav is stereo. Link voices 3 and 4 as a stereo pair?",
      );
      expect(prompt).toHaveTextContent("Keep mono");
      // Link takes focus as the prompt opens
      await waitFor(() =>
        expect(screen.getByTestId("stereo-drop-link")).toHaveFocus(),
      );
      await act(async () => {
        fireEvent.click(screen.getByTestId("stereo-drop-link"));
      });

      await waitFor(() =>
        expect(
          globalThis.electronAPI.updateVoiceStereoMode,
        ).toHaveBeenCalledWith("Kit1", 3, true),
      );
      expect(onSampleAdd).toHaveBeenCalledWith(3, 0, "pad.wav");
      expect(onMessage).not.toHaveBeenCalled();
    });

    it("remembers Keep mono", async () => {
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={vi.fn().mockResolvedValue(undefined)}
          onSampleAdd={vi.fn().mockResolvedValue(true)}
          voices={kitVoices()}
        />,
      );

      void dropOn(3, "pad.wav", 2);
      await screen.findByTestId("stereo-drop-prompt");
      await act(async () => {
        fireEvent.click(screen.getByTestId("stereo-drop-keep-mono"));
      });

      // Recorded as the user's mono choice: the voice stays unlinked
      await waitFor(() =>
        expect(
          globalThis.electronAPI.updateVoiceStereoMode,
        ).toHaveBeenCalledWith("Kit1", 3, false),
      );
      expect(screen.queryByTestId("stereo-drop-prompt")).toBeNull();
    });

    it("doesn't ask once the user kept the voice mono", async () => {
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onSampleAdd={vi.fn().mockResolvedValue(true)}
          voices={kitVoices({ choice3: "mono" })}
        />,
      );

      await dropOn(3, "pad.wav", 2);

      expect(screen.queryByTestId("stereo-drop-prompt")).toBeNull();
      expect(
        globalThis.electronAPI.updateVoiceStereoMode,
      ).not.toHaveBeenCalled();
    });

    it("doesn't ask for a voice that also holds mono samples (rule 1)", async () => {
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onMessage={onMessage}
          onSampleAdd={vi.fn().mockResolvedValue(true)}
          voices={kitVoices()}
        />,
      );

      await dropOn(1, "pad.wav", 2);

      expect(screen.queryByTestId("stereo-drop-prompt")).toBeNull();
      expect(
        globalThis.electronAPI.updateVoiceStereoMode,
      ).not.toHaveBeenCalled();
      expect(onMessage).not.toHaveBeenCalled();
    });

    it("warns about a mono sample dropped on a stereo pair (#574)", async () => {
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onMessage={onMessage}
          onSampleAdd={vi.fn().mockResolvedValue(true)}
          voices={kitVoices({ stereo1: true })}
        />,
      );

      await dropOn(1, "snare.wav", 1);

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "snare.wav is a mono sample, but voices 1 and 2 are a stereo pair and expect stereo samples.",
          "warning",
        ),
      );
    });

    it("says an unlinked voice's stereo samples will be written as mono", async () => {
      metadata(row(1, 0, "kick.wav", 2));
      const onMessage = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          isEditable={true}
          onKitUpdated={vi.fn().mockResolvedValue(undefined)}
          onMessage={onMessage}
          voices={kitVoices({ stereo1: true })}
        />,
      );
      await act(async () => {
        fireEvent.click(screen.getByTestId("stereo-badge-1"));
      });

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Voices 1 and 2 are unlinked. Voice 1's stereo samples will be written to the card as mono.",
          "warning",
        ),
      );
    });

    it("notes a mono voice whose stereo samples are mixed down", async () => {
      metadata(row(1, 0, "kick.wav", 1), row(1, 1, "pad.wav", 2));
      render(
        <MultiVoicePanelsTestWrapper
          voices={[
            {
              samples: ["kick.wav", "pad.wav"],
              voice: 1,
              voiceName: "A",
            },
            { samples: [], voice: 2, voiceName: "B" },
            { samples: [], voice: 3, voiceName: "C" },
            { samples: [], voice: 4, voiceName: "D" },
          ]}
        />,
      );

      expect(await screen.findByTestId("stereo-note-1")).toHaveTextContent(
        "Mixed down to mono instead of playing across 2 voices",
      );
      expect(screen.queryByTestId("kit-quarantine-notice")).toBeNull();
    });

    it("notes why a voice can't pair when the next voice is in a pair (rule 3)", async () => {
      metadata(row(1, 0, "pad.wav", 2));
      render(
        <MultiVoicePanelsTestWrapper
          voices={[
            { samples: ["pad.wav"], voice: 1, voiceName: "A" },
            { samples: [], stereo_mode: true, voice: 2, voiceName: "B" },
            { samples: [], voice: 3, voiceName: "C" },
            { samples: [], voice: 4, voiceName: "D" },
          ]}
        />,
      );

      expect(await screen.findByTestId("stereo-note-1")).toHaveTextContent(
        "Voice 1 can't pair with voice 2 because voices 2 and 3 are linked. Unlink them to pair voices 1 and 2.",
      );
    });

    it("labels a pair Romper linked, and not one linked by hand", async () => {
      metadata(row(1, 0, "pad.wav", 2), row(3, 0, "pad.wav", 2));
      render(
        <MultiVoicePanelsTestWrapper
          voices={[
            {
              samples: ["pad.wav"],
              stereo_mode: true,
              voice: 1,
              voiceName: "A",
            },
            { samples: [], voice: 2, voiceName: "B" },
            {
              samples: ["pad.wav"],
              stereo_choice: "stereo",
              stereo_mode: true,
              voice: 3,
              voiceName: "C",
            },
            { samples: [], voice: 4, voiceName: "D" },
          ]}
        />,
      );

      expect(
        await screen.findByTestId("auto-linked-label-1"),
      ).toHaveTextContent("Linked automatically");
      expect(screen.queryByTestId("auto-linked-label-3")).toBeNull();
    });

    it("quarantines a kit with a mono sample in a stereo pair, and labels the sample", async () => {
      render(
        <MultiVoicePanelsTestWrapper voices={kitVoices({ stereo1: true })} />,
      );

      const notice = await screen.findByTestId("kit-quarantine-notice");
      expect(
        within(notice).getByTestId("kit-quarantined-label"),
      ).toHaveTextContent("Quarantined");
      expect(notice).toHaveTextContent(
        "This kit is quarantined: it won't be written to the card until this is fixed.",
      );
      expect(notice).toHaveTextContent(
        "kick.wav is a mono sample in the stereo pair on voices 1 and 2. Unlink them, or replace kick.wav with a stereo sample.",
      );
      expect(screen.getByTestId("mono-in-pair-label-1-0")).toHaveTextContent(
        "Mono sample in a stereo pair",
      );
      expect(
        screen.getByRole("row", { name: "Sample kick.wav in slot 1" }),
      ).toHaveAccessibleDescription("Mono sample in a stereo pair");
    });

    it("labels a sample whose file can't be read, and quarantines the kit", async () => {
      metadata({
        ...row(1, 0, "kick.wav", 1),
        source_status: "unreadable",
        wav_channels: null,
      });
      render(<MultiVoicePanelsTestWrapper voices={kitVoices()} />);

      expect(
        await screen.findByTestId("sample-file-label-1-0"),
      ).toHaveTextContent("Can't be read");
      expect(
        screen.getByRole("row", { name: "Sample kick.wav in slot 1" }),
      ).toHaveAccessibleDescription("Can't be read");
      expect(screen.getByTestId("kit-quarantine-notice")).toHaveTextContent(
        "Romper can't read kick.wav. Replace it with a WAV Romper can read, or remove it.",
      );
    });

    it("labels a sample whose file is missing and says how to fix it, without quarantine", async () => {
      metadata({
        ...row(1, 0, "kick.wav", 1),
        source_status: "missing",
      });
      render(<MultiVoicePanelsTestWrapper voices={kitVoices()} />);

      expect(
        await screen.findByTestId("sample-file-label-1-0"),
      ).toHaveTextContent("File not found");
      expect(screen.getByTestId("kit-missing-files-notice")).toHaveTextContent(
        "kick.wav on voice 1 wasn't found: it was moved or deleted. Put it back, or replace or remove the sample. Until then it's skipped when you write to the card.",
      );
      expect(screen.queryByTestId("kit-quarantine-notice")).toBeNull();
    });

    it("[UC-05] offers Scan kit in the missing-files notice when it can rescan, and rescans from it (#821)", async () => {
      metadata({
        ...row(1, 0, "kick.wav", 1),
        source_status: "missing",
      });
      const onRescanKit = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          onRescanKit={onRescanKit}
          voices={kitVoices()}
        />,
      );

      const notice = await screen.findByTestId("kit-missing-files-notice");
      const scan = within(notice).getByRole("button", {
        name: "Scan kit Kit1",
      });
      expect(scan).toHaveTextContent("Scan kit");
      fireEvent.click(scan);

      expect(onRescanKit).toHaveBeenCalledTimes(1);
    });

    it("[UC-05] shows no Scan kit button without a rescan, and none when no file is missing (#821)", async () => {
      metadata({
        ...row(1, 0, "kick.wav", 1),
        source_status: "missing",
      });
      const { unmount } = render(
        <MultiVoicePanelsTestWrapper voices={kitVoices()} />,
      );
      await screen.findByTestId("kit-missing-files-notice");
      expect(screen.queryByRole("button", { name: /^Scan kit/ })).toBeNull();
      unmount();

      metadata({ ...row(1, 0, "kick.wav", 1), source_status: "readable" });
      render(
        <MultiVoicePanelsTestWrapper
          onRescanKit={vi.fn()}
          voices={kitVoices()}
        />,
      );
      await screen.findByRole("row", { name: "Sample kick.wav in slot 1" });
      expect(screen.queryByTestId("kit-missing-files-notice")).toBeNull();
      expect(screen.queryByRole("button", { name: /^Scan kit/ })).toBeNull();
    });

    it("[UC-05] the Scan kit button waits for a rescan that is running, without a new label (#821)", async () => {
      metadata({
        ...row(1, 0, "kick.wav", 1),
        source_status: "missing",
      });
      const onRescanKit = vi.fn();
      render(
        <MultiVoicePanelsTestWrapper
          onRescanKit={onRescanKit}
          scanning
          voices={kitVoices()}
        />,
      );

      const scan = await screen.findByRole("button", { name: "Scan kit Kit1" });
      expect(scan).toHaveAttribute("aria-busy", "true");
      expect(scan).toHaveAttribute("aria-disabled", "true");
      expect(scan).toHaveTextContent("Scan kit");
      fireEvent.click(scan);

      expect(onRescanKit).not.toHaveBeenCalled();
    });

    describe("[UC-05] Remove missing samples in the notice (#822)", () => {
      afterEach(() => {
        act(() => storeCheckStore.reset());
      });

      it("offers it with the count, asks first, and removes the kit's missing samples", async () => {
        metadata(
          { ...row(1, 0, "kick.wav", 1), source_status: "missing" },
          { ...row(2, 0, "hat.wav", 1), source_status: "missing" },
        );
        vi.mocked(
          globalThis.electronAPI.removeMissingSamples,
        ).mockResolvedValue({
          data: { samples: 2, voicesBefore: [] },
          success: true,
        });
        render(
          <MultiVoicePanelsTestWrapper
            voices={kitVoices({ v2: ["hat.wav"] })}
          />,
        );

        const notice = await screen.findByTestId("kit-missing-files-notice");
        fireEvent.click(
          within(notice).getByRole("button", {
            name: "Remove missing samples Kit1",
          }),
        );
        const popover = screen.getByRole("dialog", {
          name: "Remove 2 missing samples from Kit1? You can undo this. Your next write also removes them from the card.",
        });
        await act(async () => {
          fireEvent.click(
            within(popover).getByRole("button", {
              name: "Remove missing samples",
            }),
          );
        });

        expect(
          globalThis.electronAPI.removeMissingSamples,
        ).toHaveBeenCalledWith("Kit1");
      });

      it("doesn't count, or offer, samples on a drive the store check found isn't connected (D6)", async () => {
        metadata(
          { ...row(1, 0, "kick.wav", 1), source_status: "missing" },
          {
            ...row(2, 0, "hat.wav", 1),
            source_path: "/Volumes/Away/hat.wav",
            source_status: "missing",
          },
        );
        act(() =>
          storeCheckStore.apply([
            createStoreCheckFinding({
              kitName: "Kit1",
              missing: 1,
              notConnected: [{ samples: 1, volume: "/Volumes/Away" }],
            }),
          ]),
        );
        const { unmount } = render(
          <MultiVoicePanelsTestWrapper
            voices={kitVoices({ v2: ["hat.wav"] })}
          />,
        );

        fireEvent.click(
          await screen.findByRole("button", {
            name: "Remove missing samples Kit1",
          }),
        );
        expect(
          screen.getByRole("dialog", {
            name: "Remove 1 missing sample from Kit1? You can undo this. Your next write also removes it from the card.",
          }),
        ).toBeInTheDocument();
        unmount();

        // Only the drive's sample is missing: nothing to offer
        metadata({
          ...row(1, 0, "kick.wav", 1),
          source_path: "/Volumes/Away/kick.wav",
          source_status: "missing",
        });
        render(<MultiVoicePanelsTestWrapper voices={kitVoices()} />);
        await screen.findByTestId("kit-missing-files-notice");
        expect(
          screen.queryByRole("button", { name: /^Remove missing samples/ }),
        ).toBeNull();
      });

      it("shows main's own words when the removal fails", async () => {
        metadata({ ...row(1, 0, "kick.wav", 1), source_status: "missing" });
        vi.mocked(
          globalThis.electronAPI.removeMissingSamples,
        ).mockResolvedValue({ error: "Kit Kit1 not found", success: false });
        const onMessage = vi.fn();
        render(
          <MultiVoicePanelsTestWrapper
            onMessage={onMessage}
            voices={kitVoices()}
          />,
        );
        fireEvent.click(
          await screen.findByRole("button", {
            name: "Remove missing samples Kit1",
          }),
        );

        await act(async () => {
          fireEvent.click(
            screen.getByRole("button", { name: "Remove missing samples" }),
          );
        });

        expect(onMessage).toHaveBeenCalledWith("Kit Kit1 not found", "error");
      });
    });

    describe("[UC-05] Find missing files in the notice (#823)", () => {
      afterEach(() => {
        act(() => storeCheckStore.reset());
      });

      it("offers it beside the other fixes, searches, and lists what it found in the notice", async () => {
        metadata({ ...row(1, 0, "kick.wav", 1), source_status: "missing" });
        vi.mocked(globalThis.electronAPI.pickSearchFolder).mockResolvedValue({
          data: "/Samples",
          success: true,
        });
        vi.mocked(globalThis.electronAPI.findMissingFiles).mockResolvedValue({
          data: {
            cancelled: false,
            files: [
              { fileName: "kick.wav", found: [], inStore: true, sampleId: 1 },
            ],
            folderName: "Samples",
            incomplete: null,
            kitEditable: true,
          },
          success: true,
        });
        render(
          <MultiVoicePanelsTestWrapper
            onRescanKit={vi.fn()}
            voices={kitVoices()}
          />,
        );

        const notice = await screen.findByTestId("kit-missing-files-notice");
        await act(async () => {
          fireEvent.click(
            within(notice).getByRole("button", {
              name: "Find missing files… Kit1",
            }),
          );
        });

        expect(globalThis.electronAPI.findMissingFiles).toHaveBeenCalledWith(
          "Kit1",
          "/Samples",
        );
        expect(
          within(notice).getByText("No copy of kick.wav found in Samples."),
        ).toBeInTheDocument();
      });

      it("isn't offered when every missing file is on a drive that isn't connected (D6), and waits for a rescan", async () => {
        metadata({
          ...row(1, 0, "kick.wav", 1),
          source_path: "/Volumes/Away/kick.wav",
          source_status: "missing",
        });
        act(() =>
          storeCheckStore.apply([
            createStoreCheckFinding({
              kitName: "Kit1",
              notConnected: [{ samples: 1, volume: "/Volumes/Away" }],
            }),
          ]),
        );
        const { unmount } = render(
          <MultiVoicePanelsTestWrapper voices={kitVoices()} />,
        );
        await screen.findByTestId("kit-missing-files-notice");
        expect(
          screen.queryByRole("button", { name: /^Find missing files/ }),
        ).toBeNull();
        unmount();
        act(() => storeCheckStore.reset());

        metadata({ ...row(1, 0, "kick.wav", 1), source_status: "missing" });
        render(<MultiVoicePanelsTestWrapper scanning voices={kitVoices()} />);
        const find = await screen.findByRole("button", {
          name: "Find missing files… Kit1",
        });
        expect(find).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(find);
        expect(globalThis.electronAPI.pickSearchFolder).not.toHaveBeenCalled();
      });
    });

    it("asks main to check the kit's files once per kit open, and reloads when something changed", async () => {
      metadata({ ...row(1, 0, "kick.wav", 1), source_status: null });
      vi.mocked(globalThis.electronAPI.checkKitSampleFiles).mockResolvedValue({
        data: { changed: 1, checked: 1 },
        success: true,
      });
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);
      const { rerender } = render(
        <MultiVoicePanelsTestWrapper
          onKitUpdated={onKitUpdated}
          voices={kitVoices()}
        />,
      );

      await waitFor(() => expect(onKitUpdated).toHaveBeenCalledTimes(1));
      expect(globalThis.electronAPI.checkKitSampleFiles).toHaveBeenCalledWith(
        "Kit1",
      );
      rerender(
        <MultiVoicePanelsTestWrapper
          onKitUpdated={onKitUpdated}
          voices={kitVoices()}
        />,
      );
      await act(async () => {});
      expect(globalThis.electronAPI.checkKitSampleFiles).toHaveBeenCalledTimes(
        1,
      );
    });

    it("checks a kit whose files are all known to be readable, since one may be gone, and doesn't reload if none is", async () => {
      metadata({
        ...row(1, 0, "kick.wav", 1),
        source_status: "readable",
      });
      vi.mocked(globalThis.electronAPI.checkKitSampleFiles).mockResolvedValue({
        data: { changed: 0, checked: 1 },
        success: true,
      });
      const onKitUpdated = vi.fn().mockResolvedValue(undefined);
      render(
        <MultiVoicePanelsTestWrapper
          onKitUpdated={onKitUpdated}
          voices={kitVoices()}
        />,
      );

      await waitFor(() =>
        expect(globalThis.electronAPI.checkKitSampleFiles).toHaveBeenCalledWith(
          "Kit1",
        ),
      );
      expect(onKitUpdated).not.toHaveBeenCalled();
    });
  });
});

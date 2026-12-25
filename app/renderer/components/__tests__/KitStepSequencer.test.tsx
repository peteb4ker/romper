import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from "vitest";

import { setupElectronAPIMock } from "../../../../tests/mocks/electron/electronAPI";

// Mock the hook before importing the component
vi.mock("../hooks/kit-management/useKitStepSequencerLogic", () => ({
  useKitStepSequencerLogic: vi.fn(),
}));

const keepBeat = vi.hoisted(() => ({
  keepBeat: false,
  setKeepBeat: vi.fn(async () => true),
}));
vi.mock("../../utils/SettingsContext", () => ({ useKeepBeat: () => keepBeat }));

import { useKitStepSequencerLogic } from "../hooks/kit-management/useKitStepSequencerLogic";
import KitStepSequencer from "../KitStepSequencer";

const mockUseKitStepSequencerLogic = vi.mocked(useKitStepSequencerLogic);

type Logic = ReturnType<typeof useKitStepSequencerLogic>;
type Props = React.ComponentProps<typeof KitStepSequencer>;

// Minimal stub for required props
const defaultSamples = {
  1: ["kick.wav"],
  2: ["snare.wav"],
  3: ["hat.wav"],
  4: ["tom.wav"],
};
const defaultStepPattern: number[][] = Array.from({ length: 4 }, () =>
  Array<number>(16).fill(0),
);

describe("KitStepSequencer", () => {
  let onPlaySample: Mock<Props["onPlaySample"]>;
  let stepPattern: number[][];
  let setStepPattern: Mock<Props["setStepPattern"]>;
  let sequencerOpen: boolean;
  let setSequencerOpen: Mock<Props["setSequencerOpen"]>;
  let mockLogic: Logic;

  function createMockLogic(overrides: Partial<Logic> = {}): Logic {
    return {
      currentSeqStep: 0,
      cycleStrength: vi.fn<Logic["cycleStrength"]>(),
      firingVoices: [false, false, false, false],
      focusedStep: { step: 0, voice: 0 },
      gridRefInternal: React.createRef<HTMLDivElement>(),
      handleStepGridKeyDown: vi.fn<Logic["handleStepGridKeyDown"]>(),
      heldKit: undefined,
      isSeqPlaying: false,
      NUM_STEPS: 16,
      NUM_VOICES: 4,
      paintSteps: vi.fn<Logic["paintSteps"]>(),
      playingBar: { position: 0, sequence: "A" },
      ROW_COLORS: [
        "bg-red-400",
        "bg-yellow-400",
        "bg-green-400",
        "bg-blue-400",
      ],
      safeStepPattern: Array.from({ length: 4 }, () => Array(16).fill(0)),
      setFocusedStep: vi.fn<Logic["setFocusedStep"]>(),
      setIsSeqPlaying: vi.fn<Logic["setIsSeqPlaying"]>(),
      setStepVelocity: vi.fn<Logic["setStepVelocity"]>(),
      toggleStep: vi.fn<Logic["toggleStep"]>(),
      ...overrides,
    };
  }

  beforeEach(() => {
    setupElectronAPIMock();

    onPlaySample = vi.fn<Props["onPlaySample"]>();
    stepPattern = defaultStepPattern.map((row) => [...row]);
    setStepPattern = vi.fn<Props["setStepPattern"]>(async (pattern) => {
      stepPattern = pattern;
      return true;
    });
    sequencerOpen = false;
    setSequencerOpen = vi.fn<Props["setSequencerOpen"]>();

    mockLogic = createMockLogic();
    mockUseKitStepSequencerLogic.mockReturnValue(mockLogic);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders transport controls and grid", () => {
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={sequencerOpen}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    expect(
      screen.getByRole("button", { name: /step sequencer/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("kit-step-sequencer-controls"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("kit-step-sequencer-grid")).toBeInTheDocument();
  });

  it("passes props to the hook correctly", () => {
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={sequencerOpen}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    expect(mockUseKitStepSequencerLogic).toHaveBeenCalledWith(
      expect.objectContaining({
        bpm: 120,
        onPlaySample,
        samples: defaultSamples,
        sequencerOpen,
        setSequencerOpen,
        stepPattern,
      }),
    );
  });

  it("[UC-26] [UC-30] records step edits on the kit's undo stack", async () => {
    const onAddUndoAction = vi.fn();
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onAddUndoAction={onAddUndoAction}
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={sequencerOpen}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    // The logic hook gets a setter that records, then saves
    const { setStepPattern: recordingSetter } =
      mockUseKitStepSequencerLogic.mock.calls.at(-1)![0];
    const original = stepPattern;
    const next = stepPattern.map((row) => row.map(() => 127));
    await recordingSetter(next, { description: "Turn step 1 on voice 1 on" });

    expect(setStepPattern).toHaveBeenCalledWith(next, "A");
    expect(onAddUndoAction).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          after: expect.objectContaining({ stepPattern: next }),
          before: expect.objectContaining({ stepPattern: original }),
        }),
        description: "Turn step 1 on voice 1 on",
        type: "SEQUENCE_EDIT",
      }),
    );
  });

  // #570: the entry used to go on the stack before main answered
  it("[UC-26] [Q-02] leaves a step edit main refused off the undo stack", async () => {
    const onAddUndoAction = vi.fn();
    setStepPattern.mockResolvedValue(false);
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onAddUndoAction={onAddUndoAction}
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={sequencerOpen}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    const { setStepPattern: recordingSetter } =
      mockUseKitStepSequencerLogic.mock.calls.at(-1)![0];
    const next = stepPattern.map((row) => row.map(() => 127));
    await recordingSetter(next, { description: "Turn step 1 on voice 1 on" });

    expect(setStepPattern).toHaveBeenCalledWith(next, "A");
    expect(onAddUndoAction).not.toHaveBeenCalled();
  });

  it("initializes voice state from voice data prop", () => {
    const voices = [
      { sample_mode: "random", voice_number: 1, voice_volume: 80 },
      { sample_mode: "round-robin", voice_number: 2, voice_volume: 60 },
      { sample_mode: "first", voice_number: 3, voice_volume: 100 },
      { sample_mode: "first", voice_number: 4, voice_volume: 50 },
    ];

    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
        voices={voices}
      />,
    );

    // Hook should receive sampleModes and voiceVolumes from managed state
    expect(mockUseKitStepSequencerLogic).toHaveBeenCalledWith(
      expect.objectContaining({
        sampleModes: {
          1: "random",
          2: "round-robin",
          3: "first",
          4: "first",
        },
        voiceVolumes: { 1: 80, 2: 60, 3: 100, 4: 50 },
      }),
    );
  });

  it("handles playback control", () => {
    const mockSetIsSeqPlaying = vi.fn<Logic["setIsSeqPlaying"]>();
    mockUseKitStepSequencerLogic.mockReturnValue({
      ...createMockLogic(),
      isSeqPlaying: false,
      setIsSeqPlaying: mockSetIsSeqPlaying,
    });

    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    const playButton = screen.getByRole("button", { name: "Play sequencer" });
    fireEvent.click(playButton);

    expect(mockSetIsSeqPlaying).toHaveBeenCalled();
  });

  it("allows setting up a custom grid reference", () => {
    const customGridRef = { current: document.createElement("div") };

    render(
      <KitStepSequencer
        bpm={120}
        gridRef={customGridRef}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    expect(mockUseKitStepSequencerLogic).toHaveBeenCalledWith(
      expect.objectContaining({
        gridRef: customGridRef,
      }),
    );
  });

  it("passes drawer state to the logic hook", () => {
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    expect(mockUseKitStepSequencerLogic).toHaveBeenCalledWith(
      expect.objectContaining({
        sequencerOpen: true,
        setSequencerOpen,
      }),
    );
  });

  it("calls updateVoiceVolume IPC when volume changes", () => {
    // Render with sequencer open so voice controls are visible
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
        voices={[
          { sample_mode: "first", voice_number: 1, voice_volume: 100 },
          { sample_mode: "first", voice_number: 2, voice_volume: 100 },
          { sample_mode: "first", voice_number: 3, voice_volume: 100 },
          { sample_mode: "first", voice_number: 4, voice_volume: 100 },
        ]}
      />,
    );

    // Find a volume slider and change it
    const sliders = screen.getAllByRole("slider");
    if (sliders.length > 0) {
      fireEvent.change(sliders[0], { target: { value: "75" } });
      expect(window.electronAPI.updateVoiceVolume).toHaveBeenCalledWith(
        "TestKit",
        1,
        75,
      );
    }
  });

  it("calls updateVoiceSampleMode IPC when sample mode changes", () => {
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
        voices={[
          { sample_mode: "first", voice_number: 1, voice_volume: 100 },
          { sample_mode: "first", voice_number: 2, voice_volume: 100 },
          { sample_mode: "first", voice_number: 3, voice_volume: 100 },
          { sample_mode: "first", voice_number: 4, voice_volume: 100 },
        ]}
      />,
    );

    fireEvent.click(screen.getByTestId("sample-mode-0-random"));
    expect(window.electronAPI.updateVoiceSampleMode).toHaveBeenCalledWith(
      "TestKit",
      1,
      "random",
    );
  });

  it("[Q-01] debounces onVoiceSettingChanged for volume changes, with the kit the last save returned (#452)", async () => {
    vi.useFakeTimers();
    const onVoiceSettingChanged = vi.fn();
    const edited = { name: "TestKit" };
    vi.mocked(globalThis.electronAPI.updateVoiceVolume).mockResolvedValue({
      data: edited as never,
      success: true,
    });

    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        onVoiceSettingChanged={onVoiceSettingChanged}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
        voices={[
          { sample_mode: "first", voice_number: 1, voice_volume: 100 },
          { sample_mode: "first", voice_number: 2, voice_volume: 100 },
          { sample_mode: "first", voice_number: 3, voice_volume: 100 },
          { sample_mode: "first", voice_number: 4, voice_volume: 100 },
        ]}
      />,
    );

    const sliders = screen.getAllByRole("slider");
    if (sliders.length > 0) {
      // Multiple rapid volume changes
      fireEvent.change(sliders[0], { target: { value: "90" } });
      fireEvent.change(sliders[0], { target: { value: "80" } });
      fireEvent.change(sliders[0], { target: { value: "70" } });
      // Main answers the saves
      await act(async () => {});

      // Should not have called yet (debounced)
      expect(onVoiceSettingChanged).not.toHaveBeenCalled();

      // Advance timers past debounce threshold (500ms)
      act(() => {
        vi.advanceTimersByTime(600);
      });

      // Should have called exactly once after debounce
      expect(onVoiceSettingChanged).toHaveBeenCalledTimes(1);
      expect(onVoiceSettingChanged).toHaveBeenCalledWith(edited);
    }

    vi.useRealTimers();
  });

  it("[Q-02] passes on a level that was just saved when it unmounts", async () => {
    vi.useFakeTimers();
    try {
      const onVoiceSettingChanged = vi.fn();
      const edited = { name: "TestKit" };
      vi.mocked(globalThis.electronAPI.updateVoiceVolume).mockResolvedValue({
        data: edited as never,
        success: true,
      });

      const { unmount } = render(
        <KitStepSequencer
          bpm={120}
          kitName="TestKit"
          onPlaySample={onPlaySample}
          onVoiceSettingChanged={onVoiceSettingChanged}
          samples={defaultSamples}
          sequencerOpen={true}
          setSequencerOpen={setSequencerOpen}
          setStepPattern={setStepPattern}
          stepPattern={stepPattern}
          voices={[
            { sample_mode: "first", voice_number: 1, voice_volume: 100 },
            { sample_mode: "first", voice_number: 2, voice_volume: 100 },
            { sample_mode: "first", voice_number: 3, voice_volume: 100 },
            { sample_mode: "first", voice_number: 4, voice_volume: 100 },
          ]}
        />,
      );
      fireEvent.change(screen.getAllByRole("slider")[0], {
        target: { value: "90" },
      });
      // The refresh is scheduled once main saves the level
      await act(async () => {});
      expect(vi.getTimerCount()).toBe(1);

      unmount();

      expect(vi.getTimerCount()).toBe(0);
      expect(onVoiceSettingChanged).toHaveBeenCalledExactlyOnceWith(edited);
    } finally {
      vi.useRealTimers();
    }
  });

  it("passes voiceMutes to the logic hook", () => {
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    // Hook should receive voiceMutes initialized to all false
    expect(mockUseKitStepSequencerLogic).toHaveBeenCalledWith(
      expect.objectContaining({
        voiceMutes: { 1: false, 2: false, 3: false, 4: false },
      }),
    );
  });

  it("renders mute buttons and toggles mute state on click", () => {
    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
      />,
    );

    // Mute buttons should be rendered
    const muteButton = screen.getByTestId("voice-mute-0");
    expect(muteButton).toBeInTheDocument();

    // Click to mute voice 1
    fireEvent.click(muteButton);

    // After click, hook should be re-called with voice 1 muted
    const lastCall =
      mockUseKitStepSequencerLogic.mock.calls[
        mockUseKitStepSequencerLogic.mock.calls.length - 1
      ];
    expect(lastCall[0].voiceMutes?.[1]).toBe(true);
  });

  it("calls onVoiceSettingChanged once the sample mode is saved", async () => {
    const onVoiceSettingChanged = vi.fn();

    render(
      <KitStepSequencer
        bpm={120}
        kitName="TestKit"
        onPlaySample={onPlaySample}
        onVoiceSettingChanged={onVoiceSettingChanged}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
        voices={[
          { sample_mode: "first", voice_number: 1, voice_volume: 100 },
          { sample_mode: "first", voice_number: 2, voice_volume: 100 },
          { sample_mode: "first", voice_number: 3, voice_volume: 100 },
          { sample_mode: "first", voice_number: 4, voice_volume: 100 },
        ]}
      />,
    );

    fireEvent.click(screen.getByTestId("sample-mode-0-random"));
    // No debounce: the kit reloads as soon as main has saved the mode
    await waitFor(() => expect(onVoiceSettingChanged).toHaveBeenCalledTimes(1));
  });

  describe("[UC-32] [UC-36] a level or sample mode that isn't saved (RE-91)", () => {
    const voices = [
      { sample_mode: "first", voice_number: 1, voice_volume: 80 },
      { sample_mode: "first", voice_number: 2, voice_volume: 100 },
      { sample_mode: "first", voice_number: 3, voice_volume: 100 },
      { sample_mode: "first", voice_number: 4, voice_volume: 100 },
    ];
    const renderSequencer = (
      onMessage = vi.fn(),
      onVoiceSettingChanged = vi.fn(),
    ) =>
      render(
        <KitStepSequencer
          bpm={120}
          kitName="TestKit"
          onMessage={onMessage}
          onPlaySample={onPlaySample}
          onVoiceSettingChanged={onVoiceSettingChanged}
          samples={defaultSamples}
          sequencerOpen={true}
          setSequencerOpen={setSequencerOpen}
          setStepPattern={setStepPattern}
          stepPattern={stepPattern}
          voices={voices}
        />,
      );
    const level = () =>
      screen.getByTestId("voice-volume-0") as HTMLInputElement;

    it("puts a refused level back and says so", async () => {
      vi.mocked(window.electronAPI.updateVoiceVolume).mockResolvedValue({
        error: "SQLITE_BUSY: database is locked",
        success: false,
      });
      const onMessage = vi.fn();
      renderSequencer(onMessage);

      fireEvent.change(level(), { target: { value: "40" } });
      expect(level().value).toBe("40");

      await waitFor(() => expect(level().value).toBe("80"));
      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledWith(
        "Couldn't save the level for voice 1, so it's back to 80. Try again.",
        "error",
      );
      expect(onMessage.mock.calls[0][0]).not.toMatch(/SQLITE|Error:/);
    });

    it("gives one message for a drag whose saves all fail", async () => {
      vi.mocked(window.electronAPI.updateVoiceVolume).mockRejectedValue(
        new Error("IPC channel closed"),
      );
      const onMessage = vi.fn();
      renderSequencer(onMessage);

      fireEvent.change(level(), { target: { value: "70" } });
      fireEvent.change(level(), { target: { value: "60" } });
      fireEvent.change(level(), { target: { value: "50" } });

      await waitFor(() => expect(level().value).toBe("80"));
      expect(onMessage).toHaveBeenCalledTimes(1);
    });

    it("keeps the last level main saved when a later step fails", async () => {
      vi.mocked(window.electronAPI.updateVoiceVolume)
        .mockResolvedValueOnce({ success: true })
        .mockResolvedValueOnce({ error: "x", success: false });
      const onMessage = vi.fn();
      renderSequencer(onMessage);

      await act(async () => {
        fireEvent.change(level(), { target: { value: "70" } });
      });
      await act(async () => {
        fireEvent.change(level(), { target: { value: "60" } });
      });

      await waitFor(() => expect(onMessage).toHaveBeenCalledTimes(1));
      // The slider shows the restored level once React renders it
      await waitFor(() => expect(level().value).toBe("70"));
      expect(onMessage).toHaveBeenCalledWith(
        "Couldn't save the level for voice 1, so it's back to 70. Try again.",
        "error",
      );
    });

    it("puts a sample mode that isn't saved back and says so", async () => {
      vi.mocked(window.electronAPI.updateVoiceSampleMode).mockRejectedValue(
        new Error("IPC channel closed"),
      );
      const onMessage = vi.fn();
      const onVoiceSettingChanged = vi.fn();
      renderSequencer(onMessage, onVoiceSettingChanged);

      fireEvent.click(screen.getByTestId("sample-mode-0-random"));
      expect(
        screen.getByTestId("sample-mode-0-random").getAttribute("aria-pressed"),
      ).toBe("true");

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Couldn't save the sample mode for voice 1, so it's back to 1st. Try again.",
          "error",
        ),
      );
      // The switch shows the restored mode once React renders it
      await waitFor(() =>
        expect(
          screen
            .getByTestId("sample-mode-0-first")
            .getAttribute("aria-pressed"),
        ).toBe("true"),
      );
      expect(onVoiceSettingChanged).not.toHaveBeenCalled();
    });

    it("[Q-02] puts a level back when main gives no answer (#543)", async () => {
      // The preload method is missing, so the optional call gives undefined
      vi.stubGlobal("electronAPI", {
        ...globalThis.electronAPI,
        updateVoiceVolume: undefined,
      });
      const onMessage = vi.fn();
      renderSequencer(onMessage);

      fireEvent.change(level(), { target: { value: "40" } });

      await waitFor(() => expect(level().value).toBe("80"));
      expect(onMessage).toHaveBeenCalledWith(
        "Couldn't save the level for voice 1, so it's back to 80. Try again.",
        "error",
      );
    });

    it("[Q-02] puts a sample mode back when main gives no answer (#543)", async () => {
      vi.stubGlobal("electronAPI", {
        ...globalThis.electronAPI,
        updateVoiceSampleMode: undefined,
      });
      const onMessage = vi.fn();
      const onVoiceSettingChanged = vi.fn();
      renderSequencer(onMessage, onVoiceSettingChanged);

      fireEvent.click(screen.getByTestId("sample-mode-0-random"));

      await waitFor(() =>
        expect(onMessage).toHaveBeenCalledWith(
          "Couldn't save the sample mode for voice 1, so it's back to 1st. Try again.",
          "error",
        ),
      );
      await waitFor(() =>
        expect(
          screen
            .getByTestId("sample-mode-0-first")
            .getAttribute("aria-pressed"),
        ).toBe("true"),
      );
      expect(onVoiceSettingChanged).not.toHaveBeenCalled();
    });

    it("says nothing when the level and sample mode are saved", async () => {
      const onMessage = vi.fn();
      renderSequencer(onMessage);

      fireEvent.change(level(), { target: { value: "40" } });
      fireEvent.click(screen.getByTestId("sample-mode-0-random"));

      await waitFor(() =>
        expect(window.electronAPI.updateVoiceSampleMode).toHaveBeenCalled(),
      );
      await act(async () => {});
      expect(level().value).toBe("40");
      expect(onMessage).not.toHaveBeenCalled();
    });
  });

  describe("[UC-18] [UC-30] [UC-32] stepping to another kit (#565)", () => {
    const voicesAt = (volume: number) =>
      [1, 2, 3, 4].map((voice_number) => ({
        sample_mode: "first",
        voice_number,
        voice_volume: volume,
      }));
    const renderKit = (
      kitName: string,
      extra: Partial<React.ComponentProps<typeof KitStepSequencer>> = {},
    ) => (
      <KitStepSequencer
        bpm={120}
        kitName={kitName}
        onPlaySample={onPlaySample}
        samples={defaultSamples}
        sequencerOpen={true}
        setSequencerOpen={setSequencerOpen}
        setStepPattern={setStepPattern}
        stepPattern={stepPattern}
        voices={voicesAt(100)}
        {...extra}
      />
    );
    const lastLogicCall = () =>
      mockUseKitStepSequencerLogic.mock.calls.at(-1)![0];
    const bpmInput = () => screen.getByTestId("bpm-input") as HTMLInputElement;

    it("shows and plays the next kit's own BPM after you change this kit's", async () => {
      // Both kits load at 120; A0 is changed to 130
      const { rerender } = render(renderKit("A0"));
      fireEvent.change(bpmInput(), { target: { value: "130" } });
      await waitFor(() =>
        expect(window.electronAPI.updateKitBpm).toHaveBeenCalledWith("A0", 130),
      );
      expect(lastLogicCall().bpm).toBe(130);

      rerender(renderKit("A1"));

      expect(bpmInput().value).toBe("120");
      expect(lastLogicCall().bpm).toBe(120);
    });

    it("reports a saved BPM with its kit, so the loaded kit can be patched", async () => {
      const onBpmSaved = vi.fn();
      render(renderKit("A0", { onBpmSaved }));

      fireEvent.change(bpmInput(), { target: { value: "130" } });

      await waitFor(() => expect(onBpmSaved).toHaveBeenCalledWith("A0", 130));
    });

    it("doesn't report a BPM main didn't save", async () => {
      vi.mocked(window.electronAPI.updateKitBpm).mockResolvedValue({
        error: "disk full",
        success: false,
      });
      const onBpmSaved = vi.fn();
      render(renderKit("A0", { onBpmSaved }));

      fireEvent.change(bpmInput(), { target: { value: "130" } });

      await waitFor(() => expect(bpmInput().value).toBe("120"));
      expect(onBpmSaved).not.toHaveBeenCalled();
    });

    it("starts the next kit with no voice muted", () => {
      const { rerender } = render(renderKit("A0"));
      fireEvent.click(screen.getByTestId("voice-mute-0"));
      expect(lastLogicCall().voiceMutes?.[1]).toBe(true);

      rerender(renderKit("A1"));

      expect(
        screen.getByTestId("voice-mute-0").getAttribute("aria-pressed"),
      ).toBe("false");
      expect(lastLogicCall().voiceMutes).toEqual({
        1: false,
        2: false,
        3: false,
        4: false,
      });
    });

    it("doesn't put a level that fails after the step onto the next kit", async () => {
      let answer: (result: {
        error: string;
        success: false;
      }) => void = () => {};
      vi.mocked(window.electronAPI.updateVoiceVolume).mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const onMessage = vi.fn();
      const { rerender } = render(
        renderKit("A0", { onMessage, voices: voicesAt(80) }),
      );
      fireEvent.change(screen.getByTestId("voice-volume-0"), {
        target: { value: "40" },
      });

      rerender(renderKit("A1", { onMessage, voices: voicesAt(60) }));
      await act(async () => {
        answer({ error: "disk full", success: false });
      });

      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(
        (screen.getByTestId("voice-volume-0") as HTMLInputElement).value,
      ).toBe("60");
      expect(lastLogicCall().voiceVolumes?.[1]).toBe(60);
    });

    it("doesn't put a sample mode that fails after the step onto the next kit", async () => {
      let answer: (result: {
        error: string;
        success: false;
      }) => void = () => {};
      vi.mocked(window.electronAPI.updateVoiceSampleMode).mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      const onMessage = vi.fn();
      const { rerender } = render(renderKit("A0", { onMessage }));
      fireEvent.click(screen.getByTestId("sample-mode-0-random"));

      const nextKitVoices = voicesAt(100).map((voice) => ({
        ...voice,
        sample_mode: "round-robin",
      }));
      rerender(renderKit("A1", { onMessage, voices: nextKitVoices }));
      await act(async () => {
        answer({ error: "disk full", success: false });
      });

      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(
        screen
          .getByTestId("sample-mode-0-round-robin")
          .getAttribute("aria-pressed"),
      ).toBe("true");
      expect(lastLogicCall().sampleModes?.[1]).toBe("round-robin");
    });
  });

  describe("Stereo linking", () => {
    it("hides secondary voice row when voices are stereo-linked", () => {
      render(
        <KitStepSequencer
          bpm={120}
          kitName="TestKit"
          onPlaySample={onPlaySample}
          samples={defaultSamples}
          sequencerOpen={true}
          setSequencerOpen={setSequencerOpen}
          setStepPattern={setStepPattern}
          stepPattern={stepPattern}
          voices={[
            { stereo_mode: true, voice_number: 1, voice_volume: 100 },
            { voice_number: 2, voice_volume: 100 },
            { voice_number: 3, voice_volume: 100 },
            { voice_number: 4, voice_volume: 100 },
          ]}
        />,
      );

      // Voice 1 (primary) row should be visible
      expect(screen.getByTestId("seq-row-0")).toBeInTheDocument();
      // Voice 2 (secondary) row should be hidden
      expect(screen.queryByTestId("seq-row-1")).not.toBeInTheDocument();
      // Voices 3 and 4 should still be visible
      expect(screen.getByTestId("seq-row-2")).toBeInTheDocument();
      expect(screen.getByTestId("seq-row-3")).toBeInTheDocument();
    });

    it("shows stereo label '1+2' on primary row when linked", () => {
      render(
        <KitStepSequencer
          bpm={120}
          kitName="TestKit"
          onPlaySample={onPlaySample}
          samples={defaultSamples}
          sequencerOpen={true}
          setSequencerOpen={setSequencerOpen}
          setStepPattern={setStepPattern}
          stepPattern={stepPattern}
          voices={[
            { stereo_mode: true, voice_number: 1, voice_volume: 100 },
            { voice_number: 2, voice_volume: 100 },
            { voice_number: 3, voice_volume: 100 },
            { voice_number: 4, voice_volume: 100 },
          ]}
        />,
      );

      const label = screen.getByTestId("seq-voice-label-0");
      expect(label.textContent).toBe("1+2");
    });

    it("shows all 4 rows when no voices are linked", () => {
      render(
        <KitStepSequencer
          bpm={120}
          kitName="TestKit"
          onPlaySample={onPlaySample}
          samples={defaultSamples}
          sequencerOpen={true}
          setSequencerOpen={setSequencerOpen}
          setStepPattern={setStepPattern}
          stepPattern={stepPattern}
          voices={[
            { voice_number: 1, voice_volume: 100 },
            { voice_number: 2, voice_volume: 100 },
            { voice_number: 3, voice_volume: 100 },
            { voice_number: 4, voice_volume: 100 },
          ]}
        />,
      );

      expect(screen.getByTestId("seq-row-0")).toBeInTheDocument();
      expect(screen.getByTestId("seq-row-1")).toBeInTheDocument();
      expect(screen.getByTestId("seq-row-2")).toBeInTheDocument();
      expect(screen.getByTestId("seq-row-3")).toBeInTheDocument();
    });

    it("passes stereoLinks to the logic hook", () => {
      render(
        <KitStepSequencer
          bpm={120}
          kitName="TestKit"
          onPlaySample={onPlaySample}
          samples={defaultSamples}
          sequencerOpen={true}
          setSequencerOpen={setSequencerOpen}
          setStepPattern={setStepPattern}
          stepPattern={stepPattern}
          voices={[
            { stereo_mode: true, voice_number: 1, voice_volume: 100 },
            { voice_number: 2, voice_volume: 100 },
            { voice_number: 3, voice_volume: 100 },
            { voice_number: 4, voice_volume: 100 },
          ]}
        />,
      );

      const lastCall =
        mockUseKitStepSequencerLogic.mock.calls[
          mockUseKitStepSequencerLogic.mock.calls.length - 1
        ];
      const stereoLinks = lastCall[0].stereoLinks;
      expect(stereoLinks?.linkedSecondaries.has(2)).toBe(true);
      expect(stereoLinks?.primaryLabels[1]).toBe("1+2");
    });
  });

  describe("[UC-33] slicer", () => {
    function renderSequencer(extra = {}) {
      return render(
        <KitStepSequencer
          bpm={120}
          kitName="TestKit"
          onPlaySample={onPlaySample}
          samples={defaultSamples}
          sequencerOpen={true}
          setSequencerOpen={setSequencerOpen}
          setStepPattern={setStepPattern}
          stepPattern={stepPattern}
          {...extra}
        />,
      );
    }

    it("shows no slice strip until a voice is in slice mode", () => {
      renderSequencer();
      expect(screen.queryByTestId("slice-strip")).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId("slice-toggle-0"));

      expect(screen.getByTestId("slice-strip")).toBeInTheDocument();
      expect(screen.getByTestId("slice-strip-sample")).toHaveTextContent(
        "kick.wav (slot 1)",
      );
      expect(window.electronAPI.updateVoiceSliceSettings).toHaveBeenCalledWith(
        "TestKit",
        1,
        { enabled: true },
      );
    });

    it("opens with the strip for a voice already in slice mode", () => {
      renderSequencer({
        slicerDivision: 32,
        voices: sliceVoices,
      });
      expect(screen.getByTestId("slice-strip")).toBeInTheDocument();
      expect(screen.getByTestId("slice-division")).toHaveValue("32");
      expect(screen.getByTestId("slice-hint")).toHaveTextContent(
        /Click a step/,
      );
    });

    it("wires the strip's controls to persistence and the slicer", async () => {
      renderSequencer({ voices: sliceVoices });

      fireEvent.change(screen.getByTestId("slice-division"), {
        target: { value: "8" },
      });
      await act(async () => {});
      expect(window.electronAPI.updateKitSlicerDivision).toHaveBeenCalledWith(
        "TestKit",
        8,
      );

      fireEvent.click(screen.getByTestId("slice-roll-options"));
      fireEvent.change(screen.getByTestId("slice-roll-amount"), {
        target: { value: "50" },
      });
      expect(window.electronAPI.updateVoiceSliceSettings).toHaveBeenCalledWith(
        "TestKit",
        3,
        { rollAmount: 50 },
      );

      // No steps are on, so the roll explains what to do instead
      fireEvent.click(screen.getByTestId("slice-roll"));
      expect(screen.getByTestId("slice-hint")).toHaveTextContent(
        /Nothing to roll/,
      );
      fireEvent.click(screen.getByTestId("slice-undo-roll"));
    });

    it("previews a slice when one is clicked with the sequencer stopped", () => {
      renderSequencer({ voices: sliceVoices });
      fireEvent.click(screen.getByTestId("slice-4"));
      expect(onPlaySample).toHaveBeenCalledWith(3, 0, 100, {
        region: { length: 1 / 16, start: 4 / 16 },
      });
    });

    it("passes slicer data to the sequencer logic", () => {
      renderSequencer({ voices: sliceVoices });
      const lastCall = mockUseKitStepSequencerLogic.mock.calls.at(-1)![0];
      expect(lastCall.sliceSettings?.[3].enabled).toBe(true);
      expect(lastCall.slicerDivision).toBe(16);
      expect(typeof lastCall.onGridKeyDown).toBe("function");
      expect(typeof lastCall.onSliceTriggered).toBe("function");
    });
  });

  describe("[UC-30] changing the whole beat", () => {
    const lit = (voice: number, step: number): number[][] =>
      defaultStepPattern.map((row, v) =>
        row.map((_, s) => (v === voice && s === step ? 84 : 0)),
      );
    const show = (overrides: Partial<Props> = {}) => {
      const props: Props = {
        bpm: 120,
        kitName: "A0",
        onPlaySample,
        samples: defaultSamples,
        sequencerOpen: true,
        setSequencerOpen,
        setStepPattern,
        stepPattern: lit(0, 0),
        ...overrides,
      };
      const view = render(<KitStepSequencer {...props} />);
      return {
        update: (change: Partial<Props>) =>
          view.rerender(<KitStepSequencer {...props} {...change} />),
      };
    };
    const saved = () =>
      vi.mocked(globalThis.electronAPI.restoreKitSequence).mock.lastCall;
    const fromBeatMenu = async (testId: string) => {
      fireEvent.click(screen.getByTestId("beat-menu-button"));
      await act(async () => {
        fireEvent.click(screen.getByTestId(testId));
      });
    };
    const played = () => mockUseKitStepSequencerLogic.mock.lastCall![0];

    beforeEach(() => {
      vi.mocked(globalThis.electronAPI.restoreKitSequence)
        .mockReset()
        .mockResolvedValue({ success: true });
    });

    it("clears every step as one undo step", async () => {
      const onAddUndoAction = vi.fn();
      show({ onAddUndoAction });
      await fromBeatMenu("clear-beat");
      expect(saved()).toEqual(["A0", { stepPattern: defaultStepPattern }]);
      expect(onAddUndoAction).toHaveBeenCalledTimes(1);
      expect(onAddUndoAction.mock.calls[0][0].data.before.stepPattern).toEqual(
        lit(0, 0),
      );
    });

    it("lays a starter beat out by the voices' names", async () => {
      show({
        voices: ["Hats", "Snare", "Kick", "Perc"].map((voice_alias, i) => ({
          voice_alias,
          voice_number: i + 1,
        })) as Props["voices"],
      });
      await fromBeatMenu("starter-beat-four-on-the-floor");
      const pattern = saved()![1].stepPattern!;
      expect(pattern[2].filter(Boolean)).toHaveLength(4);
      expect(pattern[2][0]).toBe(127);
      expect(pattern[0][2]).toBe(84);
    });

    it("says so when the change isn't saved, and adds no undo step", async () => {
      vi.mocked(globalThis.electronAPI.restoreKitSequence).mockResolvedValue({
        error: "locked",
        success: false,
      });
      const onAddUndoAction = vi.fn();
      const onMessage = vi.fn();
      show({ onAddUndoAction, onMessage });
      await fromBeatMenu("clear-beat");
      expect(onMessage).toHaveBeenCalledWith(
        "Couldn't change the beat. Try again.",
        "error",
      );
      expect(onAddUndoAction).not.toHaveBeenCalled();
    });

    it("plays each kit's own beat with Keep this beat off", () => {
      const { update } = show();
      update({ kitName: "A1", stepPattern: lit(1, 1) });
      expect(played()).toMatchObject({ stepPattern: lit(1, 1) });
    });

    describe("with Keep this beat on", () => {
      beforeEach(() => {
        keepBeat.keepBeat = true;
      });
      afterEach(() => {
        keepBeat.keepBeat = false;
      });

      it("plays the last kit's beat in the next kit without saving it", () => {
        const { update } = show({ swing: 60 });
        update({ bpm: 90, kitName: "A1", stepPattern: lit(1, 1), swing: 50 });
        expect(played()).toMatchObject({
          bpm: 120,
          stepPattern: lit(0, 0),
          swing: 60,
        });
        expect(screen.getByTestId("carried-beat-bar")).toHaveTextContent(
          "This is A0's beat. A1's own beat hasn't changed.",
        );
        expect(saved()).toBeUndefined();
      });

      it("won't change its steps, and says what to do", async () => {
        const { update } = show();
        update({ kitName: "A1", stepPattern: lit(1, 1) });
        await fromBeatMenu("clear-beat");
        expect(saved()).toBeUndefined();
        expect(screen.getByTestId("carried-beat-bar")).toHaveTextContent(
          "To change its steps here, use it in A1 first.",
        );
      });

      it("saves it in the new kit when asked, with its tempo", async () => {
        const updateBpm = vi
          .mocked(globalThis.electronAPI.updateKitBpm)
          .mockResolvedValue({ success: true });
        const { update } = show();
        update({ bpm: 90, kitName: "A1", stepPattern: lit(1, 1) });
        await act(async () => {
          fireEvent.click(screen.getByTestId("use-carried-beat"));
        });
        expect(saved()).toEqual(["A1", { stepPattern: lit(0, 0) }]);
        expect(updateBpm).toHaveBeenCalledWith("A1", 120);
        expect(screen.queryByTestId("carried-beat-bar")).toBeNull();
      });

      it("goes back to the kit's own beat when asked", () => {
        const { update } = show();
        update({ kitName: "A1", stepPattern: lit(1, 1) });
        fireEvent.click(screen.getByTestId("show-own-beat"));
        expect(played().stepPattern).toEqual(lit(1, 1));
      });
    });
  });

  describe("[UC-31] sequences A and B", () => {
    const lit = (step: number): number[][] =>
      defaultStepPattern.map((row, v) =>
        row.map((_, s) => (v === 0 && s === step ? 84 : 0)),
      );
    const show = (overrides: Partial<Props> = {}) => {
      const props: Props = {
        bpm: 120,
        kitName: "A0",
        onMessage: vi.fn(),
        onPlaySample,
        samples: { 1: ["kick.wav", "boom.wav"], 2: ["snare.wav"] },
        sequencerOpen: true,
        setSequencerOpen,
        setStepPattern,
        stepPattern: lit(0),
        ...overrides,
      };
      const view = render(<KitStepSequencer {...props} />);
      return {
        props,
        update: (change: Partial<Props>) =>
          view.rerender(<KitStepSequencer {...props} {...change} />),
      };
    };
    const click = (testId: string) =>
      act(async () => {
        fireEvent.click(screen.getByTestId(testId));
      });
    const restore = () => vi.mocked(globalThis.electronAPI.restoreKitSequence);
    const played = () => mockUseKitStepSequencerLogic.mock.lastCall![0];

    beforeEach(() => {
      restore().mockReset().mockResolvedValue({ success: true });
      vi.mocked(globalThis.electronAPI.updateKitSequenceOrder)
        .mockReset()
        .mockResolvedValue({ success: true });
    });

    it("starts B as a copy of A when it's first shown, with no undo step", async () => {
      const onAddUndoAction = vi.fn();
      show({ onAddUndoAction });
      await click("show-sequence-B");
      expect(restore().mock.lastCall).toEqual([
        "A0",
        expect.objectContaining({ stepPatternB: lit(0) }),
      ]);
      expect(onAddUndoAction).not.toHaveBeenCalled();
    });

    it("shows and edits B, leaving A alone", async () => {
      show({ stepPatternB: lit(4) });
      await click("show-sequence-B");
      expect(restore()).not.toHaveBeenCalled();
      expect(played().stepPattern).toEqual(lit(4));
      await played().setStepPattern(lit(5), {});
      expect(setStepPattern).toHaveBeenLastCalledWith(lit(5), "B");
      expect(
        screen.getByRole("grid", { name: "Step sequencer grid, sequence B" }),
      ).toBeInTheDocument();
    });

    it("shows A and B with the 1 and 2 keys", () => {
      show({ stepPatternB: lit(4) });
      const press = (key: string) =>
        act(
          () =>
            void played().onGridKeyDown!({ key } as never, {
              step: 0,
              voice: 0,
            }),
        );
      press("2");
      expect(played().stepPattern).toEqual(lit(4));
      press("1");
      expect(played().stepPattern).toEqual(lit(0));
    });

    it("copies A to B as one undo step", async () => {
      const onAddUndoAction = vi.fn();
      show({ onAddUndoAction, stepPatternB: lit(4) });
      await click("copy-sequence");
      expect(restore().mock.lastCall![1]).toMatchObject({
        stepPatternB: lit(0),
      });
      expect(onAddUndoAction).toHaveBeenCalledTimes(1);
      expect(onAddUndoAction.mock.calls[0][0]).toMatchObject({
        data: { sequence: "B" },
        description: "Copy sequence A to B",
      });
    });

    it("saves an order that plays B once B is there", async () => {
      show();
      await click("sequence-order-AAAB");
      expect(restore()).toHaveBeenCalledTimes(1);
      expect(
        globalThis.electronAPI.updateKitSequenceOrder,
      ).toHaveBeenCalledWith("A0", "AAAB");
      expect(played().order).toBe("AAAB");
    });

    it("[Q-02] keeps the order when B can't be started, and says so", async () => {
      restore().mockResolvedValue({ error: "locked", success: false });
      const { props } = show();
      await click("sequence-order-ABAB");
      expect(
        globalThis.electronAPI.updateKitSequenceOrder,
      ).not.toHaveBeenCalled();
      expect(played().order).toBe("A");
      expect(props.onMessage).toHaveBeenCalledWith(
        "Couldn't start sequence B. Try again.",
        "error",
      );
    });

    it("follows the sequence that plays, until you pick one", async () => {
      const { update } = show({ stepPatternB: lit(4) });
      await click("follow-sequence");
      mockUseKitStepSequencerLogic.mockReturnValue(
        createMockLogic({
          isSeqPlaying: true,
          playingBar: { position: 1, sequence: "B" },
        }),
      );
      update({ stepPatternB: lit(4) });
      expect(played().stepPattern).toEqual(lit(4));
      await click("show-sequence-A");
      expect(played().stepPattern).toEqual(lit(0));
      expect(screen.getByTestId("follow-sequence")).not.toBeChecked();
    });

    it("has a playhead in the grid only while the sequence on screen plays", async () => {
      const playB = (heldKit?: string) =>
        mockUseKitStepSequencerLogic.mockReturnValue(
          createMockLogic({
            heldKit,
            isSeqPlaying: true,
            playingBar: { position: 1, sequence: "B" },
          }),
        );
      const column = () => screen.queryByTestId("seq-playhead-column");
      playB();
      const { update } = show({ stepPatternB: lit(4) });
      expect(column()).not.toBeInTheDocument();
      expect(screen.getByTestId("show-sequence-B")).toContainElement(
        screen.getByTestId("sequence-playhead"),
      );
      await click("show-sequence-B");
      expect(column()).toBeInTheDocument();

      // The kit before this one is still playing its own B
      playB("A1");
      update({ stepPatternB: lit(4) });
      expect(column()).not.toBeInTheDocument();
      expect(screen.queryByTestId("sequence-playhead")).not.toBeInTheDocument();
    });

    it("[UC-26] shows the sequence an undo changed", () => {
      show({ stepPatternB: lit(4) });
      const restored = (kitName: string) =>
        act(
          () =>
            void document.dispatchEvent(
              new CustomEvent("romper:sequence-restored", {
                detail: { kitName, sequence: "B" },
              }),
            ),
        );
      restored("A1");
      expect(played().stepPattern).toEqual(lit(0));
      restored("A0");
      expect(played().stepPattern).toEqual(lit(4));
    });

    it("opens the next kit on A", async () => {
      const { update } = show({ stepPatternB: lit(4) });
      await click("show-sequence-B");
      update({ kitName: "A1", stepPattern: lit(1), stepPatternB: lit(2) });
      expect(played().stepPattern).toEqual(lit(1));
    });

    it("says an old beat's loop conditions didn't fit, until it's dismissed", async () => {
      vi.mocked(globalThis.electronAPI.dismissSequenceNote).mockResolvedValue({
        success: true,
      });
      const onVoiceSettingChanged = vi.fn();
      show({ onVoiceSettingChanged, wasApproximated: true });
      expect(screen.getByTestId("sequence-note")).toHaveTextContent(
        "This beat used loop conditions.",
      );
      await click("dismiss-sequence-note");
      expect(globalThis.electronAPI.dismissSequenceNote).toHaveBeenCalledWith(
        "A0",
      );
      expect(onVoiceSettingChanged).toHaveBeenCalled();
    });

    it("[UC-30] silences the other voices on solo, over mute", async () => {
      show();
      await click("voice-mute-0");
      await click("voice-solo-0");
      expect(played().voiceMutes).toEqual({
        1: false,
        2: true,
        3: true,
        4: true,
      });
      await click("voice-solo-0");
      expect(played().voiceMutes).toMatchObject({ 1: true, 2: false });
    });

    it("[UC-30] tries samples in turn, playing them while stopped", async () => {
      const onMakeFirst = vi.fn(async () => true);
      show({ onMakeFirst });
      await click("try-next-0");
      expect(played().triedSlots).toEqual({ 1: 1 });
      expect(onPlaySample).toHaveBeenLastCalledWith(1, 1, 100);

      await click("seq-voice-label-0");
      await click("make-first");
      expect(onMakeFirst).toHaveBeenCalledWith(1, 1);
      expect(played().triedSlots?.[1]).toBeUndefined();

      await click("try-next-0");
      await click("try-next-0");
      expect(played().triedSlots).toMatchObject({ 1: 0 });
      await click("sample-mode-0-random");
      expect(played().triedSlots?.[1]).toBeUndefined();
    });
  });
});

// Hoisted: voice data from the kit is stable between renders
const sliceVoices = [
  { slice_enabled: true, voice_number: 3, voice_volume: 100 },
];

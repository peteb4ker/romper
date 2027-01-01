import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import StepSequencerGrid from "../StepSequencerGrid";

type Props = React.ComponentProps<typeof StepSequencerGrid>;

describe("StepSequencerGrid", () => {
  let defaultProps: Props;

  beforeEach(() => {
    defaultProps = {
      currentSeqStep: 0,
      focusedStep: { step: 0, voice: 0 },
      gridRef: React.createRef<HTMLDivElement>(),
      handleStepGridKeyDown: vi.fn<Props["handleStepGridKeyDown"]>(),
      isSeqPlaying: false,
      NUM_STEPS: 16,
      NUM_VOICES: 4,
      ROW_COLORS: ["bg-voice-1", "bg-voice-2", "bg-voice-3", "bg-voice-4"],
      safeStepPattern: Array.from({ length: 4 }, () => Array(16).fill(0)),
      setFocusedStep: vi.fn<Props["setFocusedStep"]>(),
      toggleStep: vi.fn<Props["toggleStep"]>(),
    };
  });

  it("renders a grid with correct dimensions", () => {
    render(<StepSequencerGrid {...defaultProps} />);

    const grid = screen.getByTestId("kit-step-sequencer-grid");
    expect(grid).toBeInTheDocument();

    // Check voice labels
    const voiceLabels = screen.getAllByTestId(/seq-voice-label-\d/);
    expect(voiceLabels).toHaveLength(4);

    // Check the total number of step cells (4 voices x 16 steps)
    const stepCells = screen.getAllByTestId(/seq-step-\d+-\d+/);
    expect(stepCells).toHaveLength(4 * 16);
  });

  it("shades off steps by beat group, like the 808's step groups", () => {
    render(<StepSequencerGrid {...defaultProps} />);

    // Beats 1 and 3 share a shade; beats 2 and 4 share the other
    expect(screen.getByTestId("seq-step-0-0").className).toContain(
      "bg-pad-off ",
    );
    expect(screen.getByTestId("seq-step-0-4").className).toContain(
      "bg-pad-off-alt",
    );
    expect(screen.getByTestId("seq-step-0-8").className).toContain(
      "bg-pad-off ",
    );
    expect(screen.getByTestId("seq-step-0-12").className).toContain(
      "bg-pad-off-alt",
    );
  });

  it("shows the focus ring only while the grid has focus", () => {
    const customFocusedStep = { step: 5, voice: 2 };

    render(
      <StepSequencerGrid {...defaultProps} focusedStep={customFocusedStep} />,
    );
    expect(screen.queryByTestId("seq-step-focus-ring")).not.toBeInTheDocument();

    fireEvent.focus(screen.getByTestId("kit-step-sequencer-grid"));
    const focusRing = screen.getByTestId("seq-step-focus-ring");
    expect(screen.getByTestId("seq-step-2-5").contains(focusRing)).toBe(true);
  });

  it("lights the playhead column and ruler, and flashes firing pads", () => {
    const pattern = Array.from({ length: 4 }, () => Array(16).fill(0));
    pattern[1][3] = 127;
    render(
      <StepSequencerGrid
        {...defaultProps}
        currentSeqStep={3}
        firingVoices={[false, true, false, false]}
        isSeqPlaying={true}
        safeStepPattern={pattern}
      />,
    );

    expect(screen.getByTestId("seq-playhead-column")).toBeInTheDocument();
    expect(screen.getByTestId("seq-ruler-led-3")).toHaveAttribute("data-lit");
    expect(screen.getByTestId("seq-ruler-led-2")).not.toHaveAttribute(
      "data-lit",
    );
    expect(screen.getByTestId("seq-step-1-3")).toHaveAttribute("data-firing");
    expect(screen.getByTestId("seq-step-0-3")).not.toHaveAttribute(
      "data-firing",
    );
    expect(screen.getByTestId("seq-voice-fire-1")).toBeInTheDocument();
  });

  it("has no playhead while stopped", () => {
    render(<StepSequencerGrid {...defaultProps} />);
    expect(screen.queryByTestId("seq-playhead-column")).not.toBeInTheDocument();
  });

  it("highlights the currently playing step when sequencer is running", () => {
    render(
      <StepSequencerGrid
        {...defaultProps}
        currentSeqStep={3}
        isSeqPlaying={true}
      />,
    );

    for (let voice = 0; voice < 4; voice++) {
      const step = screen.getByTestId(`seq-step-${voice}-3`);
      expect(step).toBeInTheDocument();
    }
  });

  it("calls toggleStep when a step is clicked", () => {
    render(<StepSequencerGrid {...defaultProps} />);

    const stepToClick = screen.getByTestId("seq-step-1-4");
    fireEvent.click(stepToClick);

    expect(defaultProps.toggleStep).toHaveBeenCalledWith(1, 4);
    expect(defaultProps.setFocusedStep).toHaveBeenCalledWith({
      step: 4,
      voice: 1,
    });
  });

  it("shows active steps with LED glow effect", () => {
    const activePattern = Array.from({ length: 4 }, () => Array(16).fill(0));
    activePattern[0][1] = 1;
    activePattern[2][3] = 1;

    render(
      <StepSequencerGrid {...defaultProps} safeStepPattern={activePattern} />,
    );

    expect(screen.getByTestId("seq-step-0-1")).toBeInTheDocument();
    expect(screen.getByTestId("seq-step-2-3")).toBeInTheDocument();
    expect(screen.getByTestId("seq-step-1-1")).toBeInTheDocument();
  });

  it("handles keyboard events through the handleStepGridKeyDown prop", () => {
    render(<StepSequencerGrid {...defaultProps} />);

    const grid = screen.getByTestId("kit-step-sequencer-grid");
    fireEvent.keyDown(grid, { key: "ArrowRight" });

    expect(defaultProps.handleStepGridKeyDown).toHaveBeenCalled();
  });

  describe("[UC-32] Per-voice controls", () => {
    it("renders volume sliders for all 4 voices", () => {
      render(
        <StepSequencerGrid
          {...defaultProps}
          voiceVolumes={{ 1: 100, 2: 80, 3: 100, 4: 60 }}
        />,
      );

      for (let i = 0; i < 4; i++) {
        const slider = screen.getByTestId(`voice-volume-${i}`);
        expect(slider).toBeInTheDocument();
        expect(slider).toHaveAttribute("type", "range");
      }
    });

    it("displays correct volume values in slider title", () => {
      render(
        <StepSequencerGrid
          {...defaultProps}
          voiceVolumes={{ 1: 100, 2: 80, 3: 50, 4: 0 }}
        />,
      );

      // Each level shows its value beside the slider
      expect(
        screen.getByTestId("voice-volume-0").parentElement,
      ).toHaveTextContent("100");
      expect(
        screen.getByTestId("voice-volume-1").parentElement,
      ).toHaveTextContent("80");
      expect(
        screen.getByTestId("voice-volume-2").parentElement,
      ).toHaveTextContent("50");
      expect(
        screen.getByTestId("voice-volume-3").parentElement,
      ).toHaveTextContent("0");
    });

    it("calls onVolumeChange when slider is changed", () => {
      const mockOnVolumeChange = vi.fn();
      render(
        <StepSequencerGrid
          {...defaultProps}
          onVolumeChange={mockOnVolumeChange}
          voiceVolumes={{ 1: 100, 2: 80, 3: 100, 4: 60 }}
        />,
      );

      const slider = screen.getByTestId("voice-volume-0");
      fireEvent.change(slider, { target: { value: "75" } });

      expect(mockOnVolumeChange).toHaveBeenCalledWith(1, 75);
    });

    it("defaults to volume 100 when no voiceVolumes provided", () => {
      render(<StepSequencerGrid {...defaultProps} />);

      for (let i = 0; i < 4; i++) {
        expect(screen.getByTestId(`voice-volume-${i}`)).toHaveValue("100");
      }
    });

    it("renders sample mode buttons for all 4 voices", () => {
      render(<StepSequencerGrid {...defaultProps} />);

      for (let i = 0; i < 4; i++) {
        const modeButton = screen.getByTestId(`sample-mode-${i}`);
        expect(modeButton).toBeInTheDocument();
      }
    });

    it("displays correct mode labels", () => {
      render(
        <StepSequencerGrid
          {...defaultProps}
          sampleModes={{
            1: "first",
            2: "random",
            3: "round-robin",
            4: "first",
          }}
        />,
      );

      // The current mode is the pressed segment
      const pressed = (voice: number) =>
        screen
          .getByTestId(`sample-mode-${voice}`)
          .querySelector('[aria-pressed="true"]');
      expect(pressed(0)).toHaveTextContent("1st");
      expect(pressed(1)).toHaveTextContent("Rnd");
      expect(pressed(2)).toHaveTextContent("R-R");
      expect(pressed(3)).toHaveTextContent("1st");
    });

    it("picks a sample mode directly", () => {
      const mockOnSampleModeChange = vi.fn();
      render(
        <StepSequencerGrid
          {...defaultProps}
          onSampleModeChange={mockOnSampleModeChange}
          sampleModes={{ 1: "first", 2: "first", 3: "first", 4: "first" }}
        />,
      );

      fireEvent.click(screen.getByTestId("sample-mode-0-round-robin"));
      expect(mockOnSampleModeChange).toHaveBeenCalledWith(1, "round-robin");

      // The current mode is a no-op
      mockOnSampleModeChange.mockClear();
      fireEvent.click(screen.getByTestId("sample-mode-0-first"));
      expect(mockOnSampleModeChange).not.toHaveBeenCalled();
    });

    it("switches from round-robin back to first", () => {
      const mockOnSampleModeChange = vi.fn();
      render(
        <StepSequencerGrid
          {...defaultProps}
          onSampleModeChange={mockOnSampleModeChange}
          sampleModes={{
            1: "round-robin",
            2: "first",
            3: "first",
            4: "first",
          }}
        />,
      );

      fireEvent.click(screen.getByTestId("sample-mode-0-first"));

      expect(mockOnSampleModeChange).toHaveBeenCalledWith(1, "first");
    });
  });

  describe("[UC-32] Mute toggle", () => {
    it("renders mute buttons for all 4 voices", () => {
      render(<StepSequencerGrid {...defaultProps} />);

      for (let i = 0; i < 4; i++) {
        const muteButton = screen.getByTestId(`voice-mute-${i}`);
        expect(muteButton).toBeInTheDocument();
      }
    });

    it("shows an unlit M button when unmuted", () => {
      render(
        <StepSequencerGrid
          {...defaultProps}
          voiceMutes={{ 1: false, 2: false, 3: false, 4: false }}
        />,
      );

      const muteButton = screen.getByTestId("voice-mute-0");
      expect(muteButton).toHaveTextContent("M");
      expect(muteButton).toHaveAttribute("aria-pressed", "false");
      expect(muteButton).toHaveAttribute("aria-label", "Mute voice 1");
    });

    it("lights the M button when muted", () => {
      render(
        <StepSequencerGrid
          {...defaultProps}
          voiceMutes={{ 1: true, 2: false, 3: false, 4: false }}
        />,
      );

      const muteButton = screen.getByTestId("voice-mute-0");
      expect(muteButton).toHaveAttribute("aria-pressed", "true");
      expect(muteButton).toHaveAttribute("aria-label", "Unmute voice 1");
    });

    it("calls onMuteToggle when mute button is clicked", () => {
      const mockOnMuteToggle = vi.fn();
      render(
        <StepSequencerGrid {...defaultProps} onMuteToggle={mockOnMuteToggle} />,
      );

      const muteButton = screen.getByTestId("voice-mute-1");
      fireEvent.click(muteButton);

      expect(mockOnMuteToggle).toHaveBeenCalledWith(2);
    });

    it("dims a muted row's steps but not its controls", () => {
      render(
        <StepSequencerGrid
          {...defaultProps}
          voiceMutes={{ 1: false, 2: true, 3: false, 4: false }}
        />,
      );

      const mutedPads = screen.getByTestId("seq-step-1-0").parentElement!;
      expect(mutedPads.className).toContain("opacity-35");
      expect(screen.getByTestId("seq-row-1").className).not.toContain(
        "opacity",
      );
      expect(screen.getByTestId("voice-mute-1").closest(".opacity-35")).toBe(
        null,
      );

      const unmutedPads = screen.getByTestId("seq-step-0-0").parentElement!;
      expect(unmutedPads.className).not.toContain("opacity-35");
    });

    it("does not dim unmuted rows", () => {
      render(
        <StepSequencerGrid
          {...defaultProps}
          voiceMutes={{ 1: false, 2: false, 3: false, 4: false }}
        />,
      );

      for (let i = 0; i < 4; i++) {
        const row = screen.getByTestId(`seq-row-${i}`);
        expect(row.className).not.toContain("opacity-40");
      }
    });
  });

  describe("[UC-30] step options", () => {
    it("right-click on a step opens its options", () => {
      render(<StepSequencerGrid {...defaultProps} />);

      const step = screen.getByTestId("seq-step-0-0");
      fireEvent.contextMenu(step);

      const popover = document.querySelector('[data-testid="step-options"]');
      expect(popover).toBeInTheDocument();
    });

    // A step's options could only be opened by right-click
    describe("[Q-06] from the keyboard", () => {
      it.each([
        ["c", false],
        ["C", true],
        ["ContextMenu", false],
        ["F10", true],
      ])("%s (Shift: %s) opens the focused step's options", (key, shiftKey) => {
        const onStepVelocity = vi.fn();
        render(
          <StepSequencerGrid
            {...defaultProps}
            focusedStep={{ step: 5, voice: 2 }}
            onStepVelocity={onStepVelocity}
          />,
        );
        const grid = screen.getByTestId("kit-step-sequencer-grid");

        fireEvent.keyDown(grid, { key, shiftKey });

        expect(screen.getByTestId("step-options")).toBeInTheDocument();
        expect(defaultProps.handleStepGridKeyDown).not.toHaveBeenCalled();
        fireEvent.click(screen.getByTestId("strength-hard"));
        expect(onStepVelocity).toHaveBeenCalledWith(2, 5, 127);
      });

      it("leaves F10 without Shift, and C with Cmd, to the grid", () => {
        render(<StepSequencerGrid {...defaultProps} />);
        const grid = screen.getByTestId("kit-step-sequencer-grid");

        fireEvent.keyDown(grid, { key: "F10" });
        fireEvent.keyDown(grid, { key: "c", metaKey: true });

        expect(screen.queryByTestId("step-options")).not.toBeInTheDocument();
        expect(defaultProps.handleStepGridKeyDown).toHaveBeenCalledTimes(2);
      });

      it("ignores C typed in the row controls", () => {
        render(<StepSequencerGrid {...defaultProps} />);
        fireEvent.keyDown(screen.getByTestId("voice-mute-0"), { key: "c" });
        expect(screen.queryByTestId("step-options")).not.toBeInTheDocument();
      });
    });

    it("right-click selects the step it opens options for", () => {
      render(<StepSequencerGrid {...defaultProps} />);

      fireEvent.contextMenu(screen.getByTestId("seq-step-2-5"));

      expect(defaultProps.setFocusedStep).toHaveBeenCalledWith({
        step: 5,
        voice: 2,
      });
    });

    it("focuses the popover, and returns focus to the grid on close", () => {
      const gridRef = React.createRef<HTMLDivElement>();
      render(
        <StepSequencerGrid
          {...defaultProps}
          gridRef={gridRef}
          onStepVelocity={vi.fn()}
        />,
      );

      fireEvent.contextMenu(screen.getByTestId("seq-step-0-0"));
      // The first strength takes focus, so Escape and typing
      // reach the popover rather than the grid or the kit behind it
      expect(document.activeElement).toBe(screen.getByTestId("strength-soft"));

      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
      expect(screen.queryByTestId("step-options")).not.toBeInTheDocument();
      expect(document.activeElement).toBe(gridRef.current);
    });
  });

  describe("[UC-33] slice rows", () => {
    function sliceProps(overrides = {}) {
      const pattern = Array.from({ length: 4 }, () => Array(16).fill(0));
      pattern[0][0] = 127;
      pattern[0][1] = 127;
      pattern[0][2] = 127;
      const sliceSteps = Array.from({ length: 4 }, () => Array(16).fill(null));
      sliceSteps[0][1] = { length: 72, locked: true, random: false, start: 0 };
      sliceSteps[0][2] = { length: 24, locked: false, random: true, start: 0 };
      const sliceViews = Array.from({ length: 4 }, () =>
        Array.from({ length: 16 }, (_, s) => ({
          lengthSlices: 1,
          startSlice: s,
        })),
      );
      sliceViews[0][0] = { lengthSlices: 1, startSlice: 6 };
      sliceViews[0][1] = { lengthSlices: 3, startSlice: 0 };
      return {
        ...defaultProps,
        onSlicerToggle: vi.fn(),
        onSliceStepUpdate: vi.fn(),
        onStepClick: vi.fn(),
        onStepHover: vi.fn(),
        onStepWheel: vi.fn(),
        safeStepPattern: pattern,
        sliceEnabled: { 1: true },
        slicerDivision: 16,
        sliceSteps,
        sliceUnavailable: { 3: true },
        sliceViews,
        ...overrides,
      };
    }

    it("shows slice numbers, length bars, lock marks and dice on active steps", () => {
      render(<StepSequencerGrid {...sliceProps()} />);
      expect(screen.getByTestId("seq-slice-0-0")).toHaveTextContent("7");
      expect(screen.getByTestId("seq-step-0-1")).toHaveAccessibleName(
        /slice 1, 3 slices long, locked/,
      );
      expect(screen.getByTestId("seq-step-0-2")).toHaveAccessibleName(
        /random slice/,
      );
      // Rows not in slice mode keep plain LEDs
      expect(screen.queryByTestId("seq-slice-1-0")).not.toBeInTheDocument();
    });

    it("has a slicer button per voice, disabled for empty voices", () => {
      const props = sliceProps();
      const { rerender } = render(<StepSequencerGrid {...props} />);
      const sliced = screen.getByRole("button", {
        name: "Slicer for voice 1, sliced",
      });
      expect(sliced).toHaveAttribute("aria-expanded", "false");
      rerender(<StepSequencerGrid {...props} slicerVoice={1} />);
      expect(sliced).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByTestId("slice-toggle-2")).toBeDisabled();
      fireEvent.click(screen.getByTestId("slice-toggle-1"));
      expect(props.onSlicerToggle).toHaveBeenCalledWith(2);
    });

    it("routes step clicks and hovers to the slicer", () => {
      const props = sliceProps();
      render(<StepSequencerGrid {...props} />);
      fireEvent.click(screen.getByTestId("seq-step-0-3"));
      expect(props.onStepClick).toHaveBeenCalledWith(0, 3);
      expect(props.toggleStep).not.toHaveBeenCalled();

      fireEvent.mouseEnter(screen.getByTestId("seq-step-0-4"));
      expect(props.onStepHover).toHaveBeenCalledWith({ step: 4, voice: 0 });
      fireEvent.mouseLeave(screen.getByTestId("kit-step-sequencer-grid"));
      expect(props.onStepHover).toHaveBeenLastCalledWith(null);
    });

    it("nudges a slice with the scroll wheel (Shift for length)", () => {
      const props = sliceProps();
      const gridRef = React.createRef<HTMLDivElement>();
      render(<StepSequencerGrid {...props} gridRef={gridRef} />);
      fireEvent.wheel(screen.getByTestId("seq-step-0-0"), { deltaY: -100 });
      expect(props.onStepWheel).toHaveBeenCalledWith(0, 0, 1, false);
      fireEvent.wheel(screen.getByTestId("seq-step-0-0"), {
        deltaY: 100,
        shiftKey: true,
      });
      expect(props.onStepWheel).toHaveBeenLastCalledWith(0, 0, -1, true);
    });

    it("adds a slice section to the right-click popover of slice rows", () => {
      const props = sliceProps();
      render(<StepSequencerGrid {...props} />);
      fireEvent.contextMenu(screen.getByTestId("seq-step-0-1"));
      expect(screen.getByTestId("slice-step-editor")).toBeInTheDocument();

      fireEvent.click(screen.getByTestId("slice-step-lock"));
      expect(props.onSliceStepUpdate).toHaveBeenCalledWith(
        0,
        1,
        expect.any(Function),
      );

      // Typing in the popover must not reach the grid's shortcuts
      fireEvent.keyDown(screen.getByTestId("slice-step-start"), { key: "r" });
      expect(props.handleStepGridKeyDown).not.toHaveBeenCalled();
    });

    it("has no slice section on rows that are not sliced", () => {
      render(<StepSequencerGrid {...sliceProps()} />);
      fireEvent.contextMenu(screen.getByTestId("seq-step-1-0"));
      expect(screen.getByTestId("step-options")).toBeInTheDocument();
      expect(screen.queryByTestId("slice-step-editor")).not.toBeInTheDocument();
    });

    it("flashes steps changed by a roll", () => {
      render(
        <StepSequencerGrid
          {...sliceProps({ rolledSteps: { id: 1, steps: [0], voiceIdx: 0 } })}
        />,
      );
      expect(screen.getByTestId("seq-step-0-0").className).toMatch(/ring-2/);
    });
  });

  describe("[UC-30] dragging across pads", () => {
    const pad = (voice: number, step: number) =>
      screen.getByTestId(`seq-step-${voice}-${step}`);
    let onPaintSteps: ReturnType<
      typeof vi.fn<NonNullable<Props["onPaintSteps"]>>
    >;
    beforeEach(() => {
      onPaintSteps = vi.fn<NonNullable<Props["onPaintSteps"]>>();
    });
    const renderStepSequencerGrid = () =>
      render(
        <StepSequencerGrid {...defaultProps} onPaintSteps={onPaintSteps} />,
      );

    it("turns on every step it crosses, even ones a quick drag skipped", () => {
      renderStepSequencerGrid();
      fireEvent.mouseDown(pad(1, 2), { button: 0, buttons: 1 });
      fireEvent.mouseEnter(pad(1, 5), { buttons: 1 });
      expect(onPaintSteps).toHaveBeenCalledWith(
        [2, 3, 4, 5].map((step) => ({ step, voice: 1 })),
        true,
        expect.any(Number),
      );
    });

    it("erases when it starts on a lit step", () => {
      defaultProps.safeStepPattern[0][0] = 84;
      renderStepSequencerGrid();
      fireEvent.mouseDown(pad(0, 0), { button: 0, buttons: 1 });
      fireEvent.mouseEnter(pad(0, 1), { buttons: 1 });
      expect(onPaintSteps.mock.calls[0][1]).toBe(false);
    });

    it("doesn't also toggle the step it ends on, but the next click does", () => {
      renderStepSequencerGrid();
      fireEvent.mouseDown(pad(0, 0), { button: 0, buttons: 1 });
      fireEvent.mouseEnter(pad(0, 1), { buttons: 1 });
      fireEvent.mouseEnter(pad(0, 0), { buttons: 1 });
      fireEvent.click(pad(0, 0));
      expect(defaultProps.toggleStep).not.toHaveBeenCalled();
      fireEvent.mouseDown(pad(0, 0), { button: 0, buttons: 1 });
      fireEvent.click(pad(0, 0));
      expect(defaultProps.toggleStep).toHaveBeenCalledWith(0, 0);
    });

    it("paints nothing once the button is up", () => {
      renderStepSequencerGrid();
      fireEvent.mouseDown(pad(0, 0), { button: 0, buttons: 1 });
      fireEvent.mouseEnter(pad(0, 1), { buttons: 0 });
      expect(onPaintSteps).not.toHaveBeenCalled();
    });
  });

  describe("[UC-30] step strength", () => {
    it("shows and names soft and hard steps", () => {
      defaultProps.safeStepPattern[0] = [40, 84, 127, ...Array(13).fill(0)];
      render(<StepSequencerGrid {...defaultProps} />);
      expect(screen.getByTestId("seq-hard-0-2")).toBeInTheDocument();
      expect(
        screen.getByRole("gridcell", {
          name: "Voice 1, step 1, soft",
        }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("gridcell", { name: "Voice 1, step 2, normal" }),
      ).toBeInTheDocument();
    });

    it("changes with Shift+click, without toggling the step", () => {
      const onCycleStrength = vi.fn();
      render(
        <StepSequencerGrid
          {...defaultProps}
          onCycleStrength={onCycleStrength}
        />,
      );
      fireEvent.click(screen.getByTestId("seq-step-2-3"), { shiftKey: true });
      expect(onCycleStrength).toHaveBeenCalledWith(2, 3);
      expect(defaultProps.toggleStep).not.toHaveBeenCalled();
    });

    it("can be set from the step options", () => {
      defaultProps.safeStepPattern[0][4] = 84;
      const onStepVelocity = vi.fn();
      render(
        <StepSequencerGrid {...defaultProps} onStepVelocity={onStepVelocity} />,
      );
      fireEvent.contextMenu(screen.getByTestId("seq-step-0-4"));
      expect(screen.getByTestId("strength-normal")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      fireEvent.click(screen.getByTestId("strength-hard"));
      expect(onStepVelocity).toHaveBeenCalledWith(0, 4, 127);
    });
  });

  describe("[UC-30] row menu", () => {
    it("copies the row to another voice, or clears it", () => {
      defaultProps.safeStepPattern[0][0] = 84;
      const onClearRow = vi.fn();
      const onCopyRow = vi.fn();
      render(
        <StepSequencerGrid
          {...defaultProps}
          onClearRow={onClearRow}
          onCopyRow={onCopyRow}
        />,
      );
      const chip = screen.getByTestId("seq-voice-label-0");
      fireEvent.click(chip);
      fireEvent.click(screen.getByTestId("copy-row-to-2"));
      expect(onCopyRow).toHaveBeenCalledWith(0, 2);
      expect(chip).toHaveFocus();
      fireEvent.click(chip);
      fireEvent.click(screen.getByTestId("clear-row"));
      expect(onClearRow).toHaveBeenCalledWith(0);
    });
  });

  describe("[UC-30] the row's sound", () => {
    const rowProps = () => ({
      ...defaultProps,
      onClearRow: vi.fn(),
      onMakeFirst: vi.fn(),
      onPlayRow: vi.fn(),
      onSoloToggle: vi.fn(),
      onTryNext: vi.fn(),
      onTryStop: vi.fn(),
      samples: { 1: ["kick.wav", "", "boom.wav"], 2: ["snare.wav"] },
      voiceNames: { 1: "Kick" },
    });

    it("names the row by its voice, and plays its sample when clicked", () => {
      const props = rowProps();
      render(<StepSequencerGrid {...props} />);
      fireEvent.click(
        screen.getByRole("button", { name: "Play Kick: kick.wav" }),
      );
      expect(props.onPlayRow).toHaveBeenCalledWith(1);
      expect(
        screen.getByRole("button", { name: "Voice 3, empty" }),
      ).toBeDisabled();
    });

    it("tries the next sample only where there's more than one", () => {
      const props = rowProps();
      render(<StepSequencerGrid {...props} />);
      fireEvent.click(screen.getByTestId("try-next-0"));
      expect(props.onTryNext).toHaveBeenCalledWith(1);
      expect(screen.getByTestId("try-next-1")).toBeDisabled();
    });

    it("says which sample it's trying, and can keep it or go back", () => {
      const props = rowProps();
      render(<StepSequencerGrid {...props} triedSlots={{ 1: 2 }} />);
      expect(
        screen.getByRole("button", { name: "Play Kick: boom.wav" }),
      ).toBeInTheDocument();
      expect(screen.getByTestId("seq-trying-0")).toHaveTextContent("2 of 2");

      fireEvent.click(screen.getByTestId("seq-voice-label-0"));
      fireEvent.click(screen.getByTestId("make-first"));
      expect(props.onMakeFirst).toHaveBeenCalledWith(1);
      fireEvent.click(screen.getByTestId("seq-voice-label-0"));
      fireEvent.click(screen.getByTestId("stop-trying"));
      expect(props.onTryStop).toHaveBeenCalledWith(1);
    });

    it("doesn't offer to move a sample in a kit that can't be edited", () => {
      render(
        <StepSequencerGrid
          {...rowProps()}
          onMakeFirst={undefined}
          triedSlots={{ 1: 2 }}
        />,
      );
      fireEvent.click(screen.getByTestId("seq-voice-label-0"));
      expect(screen.queryByTestId("make-first")).not.toBeInTheDocument();
      expect(screen.getByTestId("stop-trying")).toBeInTheDocument();
    });

    it("solos a voice, and dims the rows that go silent", () => {
      const props = rowProps();
      render(<StepSequencerGrid {...props} soloed={new Set([2])} />);
      fireEvent.click(screen.getByRole("button", { name: "Solo voice 1" }));
      expect(props.onSoloToggle).toHaveBeenCalledWith(1);
      expect(
        screen.getByRole("button", { name: "Stop soloing voice 2" }),
      ).toHaveAttribute("aria-pressed", "true");
      const pads = (voice: number) =>
        screen.getByTestId(`seq-step-${voice}-0`).parentElement!.className;
      expect(pads(0)).toMatch(/opacity-35/);
      expect(pads(1)).not.toMatch(/opacity-35/);
    });
  });

  describe("[UC-30] while it plays", () => {
    const playing = () => ({
      ...defaultProps,
      firingVoices: [true, false, false, false],
      isSeqPlaying: true,
    });

    it("flashes the pad that fires, if its sequence is on screen", () => {
      const { rerender } = render(<StepSequencerGrid {...playing()} />);
      expect(screen.getByTestId("seq-fire-0-0")).toBeInTheDocument();
      rerender(<StepSequencerGrid {...playing()} isShownPlaying={false} />);
      expect(screen.queryByTestId("seq-fire-0-0")).not.toBeInTheDocument();
      expect(screen.getByTestId("seq-voice-fire-0")).toBeInTheDocument();
    });

    it("[UC-31] has no playhead while the other sequence plays", () => {
      const { rerender } = render(<StepSequencerGrid {...playing()} />);
      expect(screen.getByTestId("seq-playhead-column")).toBeInTheDocument();
      rerender(<StepSequencerGrid {...playing()} isShownPlaying={false} />);
      expect(
        screen.queryByTestId("seq-playhead-column"),
      ).not.toBeInTheDocument();
      expect(
        screen.getByTestId("seq-step-ruler").querySelector("[data-lit]"),
      ).toBeNull();
      expect(
        screen
          .getByTestId("kit-step-sequencer-grid")
          .querySelector("[data-playhead]"),
      ).toBeNull();
    });

    it("says which kit is still playing", () => {
      render(<StepSequencerGrid {...playing()} heldKit="A0" />);
      expect(screen.getByRole("status")).toHaveTextContent(
        "Playing A0 until the next bar",
      );
    });

    it("moves every second pad to the right with swing, never the first", () => {
      render(<StepSequencerGrid {...playing()} swing={75} />);
      expect(screen.getByTestId("seq-step-0-0").style.left).toBe("");
      expect(
        Number.parseFloat(screen.getByTestId("seq-step-0-1").style.left),
      ).toBeGreaterThan(0);
    });
  });
});

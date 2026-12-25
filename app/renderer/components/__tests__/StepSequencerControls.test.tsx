import { fireEvent, render, screen } from "@testing-library/react";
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

import StepSequencerControls from "../StepSequencerControls";

type BpmLogic = Props["bpmLogic"];

/** The BPM logic the controls receive, with each function a mock. */
interface MockBpmLogic extends BpmLogic {
  setBpm: Mock<BpmLogic["setBpm"]>;
  setIsEditing: Mock<BpmLogic["setIsEditing"]>;
  validateBpm: Mock<BpmLogic["validateBpm"]>;
}

type Props = React.ComponentProps<typeof StepSequencerControls>;

describe("StepSequencerControls", () => {
  let setIsSeqPlaying: Mock<Props["setIsSeqPlaying"]>;
  let mockBpmLogic: MockBpmLogic;

  beforeEach(() => {
    setIsSeqPlaying = vi.fn<Props["setIsSeqPlaying"]>();
    mockBpmLogic = {
      bpm: 120,
      isEditing: false,
      setBpm: vi.fn<BpmLogic["setBpm"]>(),
      setIsEditing: vi.fn<BpmLogic["setIsEditing"]>(),
      validateBpm: vi.fn<BpmLogic["validateBpm"]>(
        (value) => value >= 30 && value <= 180,
      ),
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders play button when sequencer is stopped", () => {
    render(
      <StepSequencerControls
        bpmLogic={mockBpmLogic}
        isSeqPlaying={false}
        kitName="TestKit"
        setIsSeqPlaying={setIsSeqPlaying}
      />,
    );

    const playButton = screen.getByTestId("play-step-sequencer");
    expect(playButton).toBeInTheDocument();
    expect(
      screen.getByTestId("kit-step-sequencer-controls"),
    ).toBeInTheDocument();
  });

  it("renders stop button when sequencer is playing", () => {
    render(
      <StepSequencerControls
        bpmLogic={mockBpmLogic}
        isSeqPlaying={true}
        kitName="TestKit"
        setIsSeqPlaying={setIsSeqPlaying}
      />,
    );

    const stopButton = screen.getByTestId("stop-step-sequencer");
    expect(stopButton).toBeInTheDocument();
  });

  it("calls setIsSeqPlaying when play button is clicked", () => {
    render(
      <StepSequencerControls
        bpmLogic={mockBpmLogic}
        isSeqPlaying={false}
        kitName="TestKit"
        setIsSeqPlaying={setIsSeqPlaying}
      />,
    );

    const playButton = screen.getByTestId("play-step-sequencer");
    fireEvent.click(playButton);

    expect(setIsSeqPlaying).toHaveBeenCalledWith(true);
  });

  it("calls setIsSeqPlaying when stop button is clicked", () => {
    render(
      <StepSequencerControls
        bpmLogic={mockBpmLogic}
        isSeqPlaying={true}
        kitName="TestKit"
        setIsSeqPlaying={setIsSeqPlaying}
      />,
    );

    const stopButton = screen.getByTestId("stop-step-sequencer");
    fireEvent.click(stopButton);

    expect(setIsSeqPlaying).toHaveBeenCalledWith(false);
  });

  it("displays the current BPM value in input field", () => {
    const customBpmLogic = { ...mockBpmLogic, bpm: 140 };
    render(
      <StepSequencerControls
        bpmLogic={customBpmLogic}
        isSeqPlaying={false}
        kitName="TestKit"
        setIsSeqPlaying={setIsSeqPlaying}
      />,
    );

    const bpmInput = screen.getByTestId("bpm-input");
    expect(bpmInput).toBeInTheDocument();
    expect(bpmInput).toHaveValue(140);
    expect(screen.getByText("BPM")).toBeInTheDocument();
    // [Q-06] RE-48: the field had no label
    expect(screen.getByRole("spinbutton", { name: "Tempo (BPM)" })).toBe(
      bpmInput,
    );
  });

  it("displays BPM input field with correct attributes", () => {
    render(
      <StepSequencerControls
        bpmLogic={mockBpmLogic}
        isSeqPlaying={false}
        kitName="TestKit"
        setIsSeqPlaying={setIsSeqPlaying}
      />,
    );

    const bpmInput = screen.getByTestId("bpm-input");
    expect(bpmInput).toHaveAttribute("type", "number");
    expect(bpmInput).toHaveAttribute("min", "30");
    expect(bpmInput).toHaveAttribute("max", "180");
  });

  it("handles arrow key BPM changes", () => {
    mockBpmLogic.validateBpm.mockReturnValue(true);

    render(
      <StepSequencerControls
        bpmLogic={mockBpmLogic}
        isSeqPlaying={false}
        kitName="TestKit"
        setIsSeqPlaying={setIsSeqPlaying}
      />,
    );

    const bpmInput = screen.getByTestId("bpm-input");

    // Test arrow up
    fireEvent.keyDown(bpmInput, { key: "ArrowUp" });
    expect(mockBpmLogic.setBpm).toHaveBeenCalledWith(121);

    // Test arrow down
    fireEvent.keyDown(bpmInput, { key: "ArrowDown" });
    expect(mockBpmLogic.setBpm).toHaveBeenCalledWith(119);
  });

  it("validates BPM range on arrow key changes", () => {
    mockBpmLogic.validateBpm.mockReturnValue(false);

    render(
      <StepSequencerControls
        bpmLogic={mockBpmLogic}
        isSeqPlaying={false}
        kitName="TestKit"
        setIsSeqPlaying={setIsSeqPlaying}
      />,
    );

    const bpmInput = screen.getByTestId("bpm-input");

    // Test invalid BPM - should not call setBpm
    fireEvent.keyDown(bpmInput, { key: "ArrowUp" });
    expect(mockBpmLogic.setBpm).not.toHaveBeenCalled();
  });

  describe("Keyboard shortcuts button", () => {
    it("sits under the transport and opens the shortcut list", () => {
      const onShowKeys = vi.fn();
      render(
        <StepSequencerControls
          bpmLogic={mockBpmLogic}
          isSeqPlaying={false}
          kitName="TestKit"
          onShowKeys={onShowKeys}
          setIsSeqPlaying={setIsSeqPlaying}
        />,
      );
      const button = screen.getByTestId("sequencer-keys-button");
      // Styled from the palette as a secondary button, not a label
      expect(button.className).toContain("btn-secondary");
      fireEvent.click(button);
      expect(onShowKeys).toHaveBeenCalled();
    });
  });

  describe("BPM scrubbing", () => {
    it("scrolls the BPM up and down, by 10 with Shift", () => {
      render(
        <StepSequencerControls
          bpmLogic={mockBpmLogic}
          isSeqPlaying={false}
          kitName="TestKit"
          setIsSeqPlaying={setIsSeqPlaying}
        />,
      );
      const bpm = screen.getByTestId("bpm-input");

      fireEvent.wheel(bpm, { deltaY: -100 });
      expect(mockBpmLogic.setBpm).toHaveBeenLastCalledWith(121);

      fireEvent.wheel(bpm, { deltaY: 100, shiftKey: true });
      expect(mockBpmLogic.setBpm).toHaveBeenLastCalledWith(110);
    });

    it("stays within 30–180", () => {
      mockBpmLogic.bpm = 180;
      render(
        <StepSequencerControls
          bpmLogic={mockBpmLogic}
          isSeqPlaying={false}
          kitName="TestKit"
          setIsSeqPlaying={setIsSeqPlaying}
        />,
      );

      fireEvent.wheel(screen.getByTestId("bpm-input"), { deltaY: -100 });
      expect(mockBpmLogic.setBpm).not.toHaveBeenCalled();
    });
  });

  describe("[UC-30] Dragging the BPM", () => {
    const Dial = ({ start }: { start: number }) => {
      const [bpm, setBpm] = React.useState(start);
      mockBpmLogic.setBpm.mockImplementation(setBpm);
      return (
        <StepSequencerControls
          bpmLogic={{ ...mockBpmLogic, bpm }}
          isSeqPlaying={false}
          kitName="TestKit"
          setIsSeqPlaying={setIsSeqPlaying}
        />
      );
    };
    const press = (start: number) => {
      render(<Dial start={start} />);
      const field = screen.getByTestId("bpm-input");
      fireEvent.pointerDown(field, { button: 0, clientY: 100 });
      return field;
    };

    it("goes up as you drag up and down as you drag down", () => {
      const field = press(120);
      fireEvent.pointerMove(field, { clientY: 80 });
      expect(field).toHaveValue(130);
      fireEvent.pointerMove(field, { clientY: 110 });
      expect(field).toHaveValue(115);
      fireEvent.pointerUp(field, { clientY: 110 });
      fireEvent.pointerMove(field, { clientY: 50 });
      expect(field).toHaveValue(115);
      expect(field).not.toHaveFocus();
    });

    it("stops at the ends, and comes back at once", () => {
      const field = press(175);
      fireEvent.pointerMove(field, { clientY: 0 });
      expect(field).toHaveValue(180);
      fireEvent.pointerMove(field, { clientY: 4 });
      expect(field).toHaveValue(178);
    });

    it("lets go of a field you were typing in", () => {
      render(<Dial start={120} />);
      const field = screen.getByTestId("bpm-input");
      field.focus();
      fireEvent.pointerDown(field, { button: 0, clientY: 100 });
      fireEvent.pointerMove(field, { clientY: 90 });
      expect(field).not.toHaveFocus();
    });

    it("takes a press that hardly moves as a click, to type", () => {
      const field = press(120);
      const select = vi.spyOn(field as HTMLInputElement, "select");
      fireEvent.pointerMove(field, { clientY: 98 });
      fireEvent.pointerUp(field, { clientY: 98 });
      expect(select).toHaveBeenCalled();
      expect(mockBpmLogic.setBpm).not.toHaveBeenCalled();
    });

    it("ignores other buttons and a cancelled drag", () => {
      render(<Dial start={120} />);
      const field = screen.getByTestId("bpm-input");
      fireEvent.pointerDown(field, { button: 2, clientY: 100 });
      fireEvent.pointerMove(field, { clientY: 50 });
      fireEvent.pointerDown(field, { button: 0, clientY: 100 });
      fireEvent.pointerCancel(field);
      fireEvent.pointerMove(field, { clientY: 50 });
      expect(mockBpmLogic.setBpm).not.toHaveBeenCalled();
    });
  });
});

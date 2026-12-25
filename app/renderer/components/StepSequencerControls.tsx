import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import {
  KIT_BPM_MAX,
  KIT_BPM_MIN,
  KIT_SWING_MAX,
  KIT_SWING_MIN,
} from "@romper/shared/kitSettingLimits";
import React from "react";

import BeatMenu, { type BeatMenuProps } from "./BeatMenu";
import { useDragNumber } from "./hooks/shared/useDragNumber";
import { SequencerKeysButton } from "./SequencerHelp";

interface BpmLogic {
  bpm: number;
  isEditing: boolean;
  setBpm: (bpm: number) => void;
  setIsEditing: (editing: boolean) => void;
  validateBpm: (bpm: number) => boolean;
}

interface StepSequencerControlsProps {
  /** What the Beat menu does; no menu without it */
  beatMenu?: Omit<BeatMenuProps, "className">;
  bpmLogic: BpmLogic;
  isSeqPlaying: boolean;
  kitName: string;
  /** Opens the keyboard shortcut list. */
  onShowKeys?: () => void;
  setIsSeqPlaying: (playing: boolean) => void;
  swingLogic?: SwingLogic;
}

interface SwingLogic {
  setSwing: (swing: number) => void;
  swing: number;
  validateSwing: (swing: number) => boolean;
}

const LABEL_CLASS =
  "text-[10px] font-semibold uppercase tracking-wide text-text-tertiary";

interface NumberDialProps {
  /** Said to assistive technology */
  label: string;
  max: number;
  min: number;
  /** Shown beside it */
  name: string;
  onChange: (value: number) => void;
  testId: string;
  title: string;
  validate: (value: number) => boolean;
  value: number;
}

/**
 * A number you drag up and down, scroll, nudge with the arrow keys (Shift:
 * by 10), or click and type, like a hardware encoder.
 */
const NumberDial: React.FC<NumberDialProps> = ({
  label,
  max,
  min,
  name,
  onChange,
  testId,
  title,
  validate,
  value,
}) => {
  const [text, setText] = React.useState(value.toString());
  const inputRef = React.useRef<HTMLInputElement>(null);

  const drag = useDragNumber({ max, min, onChange, value });

  // Show the value whenever it changes
  const [shown, setShown] = React.useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value.toString());
  }

  const nudge = React.useCallback(
    (delta: number) => {
      if (validate(value + delta)) onChange(value + delta);
    },
    [onChange, validate, value],
  );

  // A native non-passive listener so the page doesn't scroll meanwhile
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const delta = e.deltaY || e.deltaX;
      if (!delta) return;
      e.preventDefault();
      nudge((delta < 0 ? 1 : -1) * (e.shiftKey ? 10 : 1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [nudge]);

  return (
    <label className="flex items-center gap-1.5">
      <span aria-hidden className={LABEL_CLASS}>
        {name}
      </span>
      <input
        {...drag}
        aria-label={label}
        className="w-14 h-8 rounded-md text-sm font-semibold text-center border border-border-strong bg-surface-2 tabular-nums cursor-ns-resize focus:cursor-text focus:outline-none focus:ring-2 focus:ring-accent-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        data-testid={testId}
        max={max}
        min={min}
        onChange={(e) => {
          setText(e.target.value);
          const next = Number.parseInt(e.target.value, 10);
          if (validate(next)) onChange(next);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          nudge((e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1));
        }}
        ref={inputRef}
        title={title}
        type="number"
        value={text}
      />
    </label>
  );
};

/** The transport line: Play/Stop, BPM, swing, the Beat menu and the keys */
const StepSequencerControls: React.FC<StepSequencerControlsProps> = ({
  beatMenu,
  bpmLogic,
  isSeqPlaying,
  kitName: _kitName,
  onShowKeys,
  setIsSeqPlaying,
  swingLogic,
}) => (
  <div
    className="flex items-center gap-3 shrink-0"
    data-testid="kit-step-sequencer-controls"
  >
    <button
      aria-label={isSeqPlaying ? "Stop sequencer" : "Play sequencer"}
      className={`flex items-center justify-center w-20 h-10 rounded-lg border-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-all ${
        isSeqPlaying
          ? "bg-transport-play/25 border-transport-play text-transport-play shadow-[0_0_14px_-2px_var(--transport-play)]"
          : "bg-surface-2 border-border-strong hover:bg-surface-3 text-text-primary"
      }`}
      data-testid={isSeqPlaying ? "stop-step-sequencer" : "play-step-sequencer"}
      onClick={() => setIsSeqPlaying(!isSeqPlaying)}
      title={isSeqPlaying ? "Stop (Space)" : "Play (Space)"}
      type="button"
    >
      {isSeqPlaying ? (
        <StopIcon size={20} weight="fill" />
      ) : (
        <PlayIcon size={20} weight="fill" />
      )}
    </button>
    <NumberDial
      label="Tempo (BPM)"
      max={KIT_BPM_MAX}
      min={KIT_BPM_MIN}
      name="BPM"
      onChange={bpmLogic.setBpm}
      testId="bpm-input"
      title="Tempo, 30–180 BPM. Drag up or down, scroll, or use the arrow keys to change it (Shift with scroll or arrows: by 10)."
      validate={bpmLogic.validateBpm}
      value={bpmLogic.bpm}
    />
    {swingLogic && (
      <NumberDial
        label="Swing (percent)"
        max={KIT_SWING_MAX}
        min={KIT_SWING_MIN}
        name="Swing"
        onChange={swingLogic.setSwing}
        testId="swing-input"
        title="Swing: how late every second step plays, from 50 (straight) to 75. Drag up or down, scroll, or use the arrow keys to change it (Shift with scroll or arrows: by 10)."
        validate={swingLogic.validateSwing}
        value={swingLogic.swing}
      />
    )}
    {beatMenu && <BeatMenu className="h-8 px-2.5" {...beatMenu} />}
    {onShowKeys && (
      <SequencerKeysButton className="h-8 px-2" onClick={onShowKeys} />
    )}
  </div>
);

export default StepSequencerControls;

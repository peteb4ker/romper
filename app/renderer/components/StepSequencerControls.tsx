import { PlayIcon, StopIcon } from "@phosphor-icons/react";
import {
  KIT_BPM_MAX,
  KIT_BPM_MIN,
  KIT_SWING_MAX,
  KIT_SWING_MIN,
} from "@romper/shared/kitSettingLimits";
import React from "react";

import BeatMenu, { type BeatMenuProps } from "./BeatMenu";
import { SequencerKeysButton } from "./SequencerHelp";
import { HEADER_HEIGHT, ROW_GAP, TRANSPORT_WIDTH } from "./sequencerLayout";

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
  cycleCount?: number;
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

/** Size and shape shared by the column's small blocks (BPM, loop, keys). */
const BLOCK_CLASS = "w-full h-8 rounded-md";

/** A transport block with its small-caps label underneath, if any. */
const TransportBlock: React.FC<{
  children: React.ReactNode;
  className?: string;
  label?: string;
}> = ({ children, className = "", label }) => (
  <div className={`flex flex-col items-stretch min-w-0 ${className}`}>
    {children}
    {label && (
      <span className="mt-1 text-center text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">
        {label}
      </span>
    )}
  </div>
);

interface NumberDialProps {
  label: string;
  max: number;
  min: number;
  onChange: (value: number) => void;
  testId: string;
  title: string;
  validate: (value: number) => boolean;
  value: number;
}

/**
 * A number you type, scroll or nudge with the arrow keys (Shift: by 10),
 * like a hardware encoder.
 */
const NumberDial: React.FC<NumberDialProps> = ({
  label,
  max,
  min,
  onChange,
  testId,
  title,
  validate,
  value,
}) => {
  const [text, setText] = React.useState(value.toString());
  const inputRef = React.useRef<HTMLInputElement>(null);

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
    <input
      aria-label={label}
      className={`${BLOCK_CLASS} text-sm font-semibold text-center border border-border-strong bg-surface-2 tabular-nums cursor-ns-resize focus:cursor-text focus:outline-none focus:ring-2 focus:ring-accent-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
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
  );
};

/** Loops shown by the loop indicator: the longest trigger condition cycle. */
const LOOP_PIPS = 4;

/**
 * Transport column: Play/Stop, BPM and swing, which of the four loops is
 * playing (what A:B trigger conditions count), and the Beat menu.
 */
const StepSequencerControls: React.FC<StepSequencerControlsProps> = ({
  beatMenu,
  bpmLogic,
  cycleCount = 0,
  isSeqPlaying,
  kitName: _kitName,
  onShowKeys,
  setIsSeqPlaying,
  swingLogic,
}) => {
  const loop = cycleCount % LOOP_PIPS;

  return (
    <div
      className="grid grid-cols-2 gap-2 shrink-0"
      data-testid="kit-step-sequencer-controls"
      // Start level with row 1, below the grid's step-number header
      style={{ marginTop: HEADER_HEIGHT + ROW_GAP, width: TRANSPORT_WIDTH }}
    >
      {/* Small blocks share a height, with a label underneath */}
      <button
        aria-label={isSeqPlaying ? "Stop sequencer" : "Play sequencer"}
        className={`col-span-2 flex items-center justify-center h-12 rounded-lg border-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-all ${
          isSeqPlaying
            ? "bg-transport-play/25 border-transport-play text-transport-play shadow-[0_0_14px_-2px_var(--transport-play)]"
            : "bg-surface-2 border-border-strong hover:bg-surface-3 text-text-primary"
        }`}
        data-testid={
          isSeqPlaying ? "stop-step-sequencer" : "play-step-sequencer"
        }
        onClick={() => setIsSeqPlaying(!isSeqPlaying)}
        title={isSeqPlaying ? "Stop (Space)" : "Play (Space)"}
        type="button"
      >
        {isSeqPlaying ? (
          <StopIcon size={22} weight="fill" />
        ) : (
          <PlayIcon size={22} weight="fill" />
        )}
      </button>

      <TransportBlock className={swingLogic ? "" : "col-span-2"} label="BPM">
        <NumberDial
          label="Tempo (BPM)"
          max={KIT_BPM_MAX}
          min={KIT_BPM_MIN}
          onChange={bpmLogic.setBpm}
          testId="bpm-input"
          title="Tempo, 30–180 BPM. Scroll or use the arrow keys to change it (Shift: by 10)."
          validate={bpmLogic.validateBpm}
          value={bpmLogic.bpm}
        />
      </TransportBlock>

      {swingLogic && (
        <TransportBlock label="Swing">
          <NumberDial
            label="Swing (percent)"
            max={KIT_SWING_MAX}
            min={KIT_SWING_MIN}
            onChange={swingLogic.setSwing}
            testId="swing-input"
            title="Swing: how late every second step plays, from 50 (straight) to 75. Scroll or use the arrow keys to change it (Shift: by 10)."
            validate={swingLogic.validateSwing}
            value={swingLogic.swing}
          />
        </TransportBlock>
      )}

      {/* Which loop of four is playing; A:B conditions count these */}
      <TransportBlock className="col-span-2">
        <div
          aria-label={
            isSeqPlaying
              ? `Loop ${loop + 1} of ${LOOP_PIPS}`
              : `Loop counter, ${LOOP_PIPS} loops`
          }
          className={
            "flex items-center justify-center gap-1.5 h-3.5 rounded-md bg-surface-3"
          }
          data-testid="cycle-counter"
          role="status"
          title="Trigger conditions like 2:4 play on one loop of every 2 or 4"
        >
          {Array.from({ length: LOOP_PIPS }, (_, i) => {
            const lit = isSeqPlaying && i === loop;
            return (
              <span
                className={`block w-2 h-2 rounded-full ${lit ? "bg-transport-play" : "bg-border-strong"}`}
                data-lit={lit || undefined}
                data-testid={`loop-pip-${i}`}
                key={i}
              />
            );
          })}
        </div>
      </TransportBlock>

      {beatMenu && (
        <TransportBlock>
          <BeatMenu className={BLOCK_CLASS} {...beatMenu} />
        </TransportBlock>
      )}
      {onShowKeys && (
        <TransportBlock className={beatMenu ? "" : "col-span-2"}>
          <SequencerKeysButton className={BLOCK_CLASS} onClick={onShowKeys} />
        </TransportBlock>
      )}
    </div>
  );
};

export default StepSequencerControls;

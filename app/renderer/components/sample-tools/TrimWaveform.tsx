import React from "react";

import { useLatestRef } from "../hooks/shared/useLatestRef";
import { useWaveformPainter } from "../waveformDrawing";

/** A run of arrow presses is saved once, this long after the last */
export const TRIM_SAVE_DELAY_MS = 300;

const HEIGHT = 84;
/** The panel's width inside its padding and border */
const CANVAS_WIDTH = 426;

type Side = "end" | "start";

interface TrimWaveformProps {
  /** The whole file; null until it has loaded */
  buffer: AudioBuffer | null;
  color: string;
  /** The frame the kept part stops before */
  end: number;
  /** The file's length, in its own frames */
  frames: number;
  /** The fewest frames that can be kept */
  minFrames: number;
  /** A handle was let go, or its keys have stopped */
  onChange: (start: number, end: number) => void;
  sampleRate: number;
  start: number;
}

/** A sample's whole waveform, with a handle at each end of what's kept */
const TrimWaveform: React.FC<TrimWaveformProps> = ({
  buffer,
  color,
  end,
  frames,
  minFrames,
  onChange,
  sampleRate,
  start,
}) => {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const paint = useWaveformPainter(canvasRef, color);
  React.useEffect(() => {
    if (buffer) paint(buffer, null);
  }, [buffer, paint]);

  // Where the handles are while they move; null once it's saved
  const [moving, setMoving] = React.useState<{
    end: number;
    start: number;
  } | null>(null);
  const shown = moving ?? { end, start };
  const shownRef = useLatestRef(shown);
  const movingRef = React.useRef(moving);
  const onChangeRef = useLatestRef(onChange);
  const saveTimer = React.useRef<ReturnType<typeof setTimeout>>(undefined);

  const commit = React.useCallback(() => {
    clearTimeout(saveTimer.current);
    const moved = movingRef.current;
    movingRef.current = null;
    setMoving(null);
    if (moved) onChangeRef.current(moved.start, moved.end);
  }, [onChangeRef]);
  // Keep a move that's under way when the panel closes
  React.useEffect(() => commit, [commit]);

  // A sample that's already as short as the Rample takes can't be trimmed
  const canTrim = frames > minFrames;
  const move = (side: Side, frame: number) => {
    if (!canTrim) return;
    const from = shownRef.current;
    const next =
      side === "start"
        ? {
            ...from,
            start: clamp(frame, 0, Math.max(0, from.end - minFrames)),
          }
        : {
            ...from,
            end: clamp(frame, Math.min(frames, from.start + minFrames), frames),
          };
    if (next.start === from.start && next.end === from.end) return;
    shownRef.current = next;
    movingRef.current = next;
    setMoving(next);
  };

  const handle = (side: Side, label: string) => {
    const at = shown[side];
    const ms = Math.round((at / sampleRate) * 1000);
    const left = `${frames > 0 ? (at / frames) * 100 : side === "end" ? 100 : 0}%`;
    return (
      <div
        aria-disabled={!canTrim || undefined}
        aria-label={label}
        aria-valuemax={Math.round((frames / sampleRate) * 1000)}
        aria-valuemin={0}
        aria-valuenow={ms}
        aria-valuetext={`${ms} ms`}
        className="group/handle absolute inset-y-0 w-[22px] -ml-[11px] cursor-ew-resize touch-none focus:outline-none aria-disabled:cursor-not-allowed"
        data-testid={`trim-${side}`}
        onBlur={commit}
        onKeyDown={(e) => {
          const step = Math.max(
            1,
            Math.round(frames * (e.shiftKey ? 0.001 : 0.01)),
          );
          const target = {
            ArrowDown: at - step,
            ArrowLeft: at - step,
            ArrowRight: at + step,
            ArrowUp: at + step,
            End: frames,
            Home: 0,
          }[e.key];
          if (target === undefined) return;
          e.preventDefault();
          move(side, target);
          clearTimeout(saveTimer.current);
          saveTimer.current = setTimeout(commit, TRIM_SAVE_DELAY_MS);
        }}
        onLostPointerCapture={commit}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
          const box = boxRef.current?.getBoundingClientRect();
          if (!box?.width) return;
          move(side, ((e.clientX - box.left) / box.width) * frames);
        }}
        role="slider"
        style={{ left }}
        tabIndex={0}
      >
        <span className="block w-1 h-full mx-auto rounded-sm bg-accent-primary group-focus-visible/handle:outline-2 group-focus-visible/handle:outline-offset-2 group-focus-visible/handle:outline-accent-primary" />
      </div>
    );
  };

  const cut = "absolute inset-y-0 bg-surface-1/80 pointer-events-none";
  return (
    <div
      className="relative rounded-md bg-surface-1"
      data-testid="trim-waveform"
      ref={boxRef}
      style={{ height: HEIGHT }}
    >
      <canvas
        aria-hidden="true"
        className="block w-full h-full"
        height={HEIGHT * 2}
        ref={canvasRef}
        width={CANVAS_WIDTH * 2}
      />
      {frames > 0 && (
        <>
          <div
            className={`${cut} left-0`}
            style={{ width: `${(shown.start / frames) * 100}%` }}
          />
          <div
            className={`${cut} right-0`}
            style={{ width: `${(1 - shown.end / frames) * 100}%` }}
          />
          {handle("start", "Start")}
          {handle("end", "End")}
        </>
      )}
    </div>
  );
};

function clamp(value: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(max, value)));
}

export default TrimWaveform;

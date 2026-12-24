import {
  SEQUENCE_ORDERS,
  type SequenceId,
  type SequenceOrder,
} from "@romper/shared/sequenceTypes";
import React from "react";

import type { PlayingBar } from "./sequencerEngine";

interface SequenceBarProps {
  /** Show the sequence that's playing */
  follow: boolean;
  onCopy: () => void;
  onFollowChange: (follow: boolean) => void;
  onOrderChange: (order: SequenceOrder) => void;
  onShow: (sequence: SequenceId) => void;
  order: SequenceOrder;
  /** Each sequence's steps, for its picture */
  patterns: Record<SequenceId, number[][]>;
  /** Unset while stopped */
  playing?: Pick<PlayingBar, "position" | "sequence">;
  shown: SequenceId;
}

const SEQUENCES: SequenceId[] = ["A", "B"];

const ORDER_TITLES: Record<SequenceOrder, string> = {
  A: "Play A every bar",
  AAAB: "Play A three times, then B",
  AABB: "Play A twice, then B twice",
  ABAB: "Play A and B in turn",
  B: "Play B every bar",
};

const FOCUS_CLASS =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary";

/** A sequence's steps, small: a dot per step in its voice's color */
const StepPicture = React.memo<{ pattern: number[][] }>(({ pattern }) => (
  <svg
    aria-hidden
    className="block w-20 h-5"
    preserveAspectRatio="none"
    viewBox="0 0 160 40"
  >
    {pattern.flatMap((row, voice) =>
      row.map((velocity, step) =>
        velocity > 0 ? (
          <rect
            fill={`var(--voice-${voice + 1})`}
            height={7}
            key={`${voice}-${step}`}
            rx={1.5}
            width={8}
            x={step * 10 + 1}
            y={voice * 10 + 1}
          />
        ) : null,
      ),
    )}
  </svg>
));
StepPicture.displayName = "StepPicture";

/** Which sequence shows, the order they play in, copying and Follow */
const SequenceBar: React.FC<SequenceBarProps> = ({
  follow,
  onCopy,
  onFollowChange,
  onOrderChange,
  onShow,
  order,
  patterns,
  playing,
  shown,
}) => (
  <div className="flex items-center gap-3" data-testid="sequence-bar">
    <div
      aria-label="Sequence shown in the grid"
      className="flex items-center gap-1.5"
      role="group"
    >
      {SEQUENCES.map((id) => {
        const isShown = id === shown;
        const isPlaying = playing?.sequence === id;
        return (
          <button
            aria-label={`Show sequence ${id}${isPlaying ? ", playing" : ""}`}
            aria-pressed={isShown}
            className={`flex items-center gap-2 h-10 px-2.5 rounded-lg border-2 transition-colors ${FOCUS_CLASS} ${isShown ? "bg-surface-3 border-text-primary" : "bg-surface-1 border-border-subtle hover:bg-surface-3"}`}
            data-playing={isPlaying || undefined}
            data-testid={`show-sequence-${id}`}
            key={id}
            onClick={() => onShow(id)}
            title={`Show and edit sequence ${id} (${id === "A" ? 1 : 2})`}
            type="button"
          >
            <span
              className={`text-lg font-bold leading-none ${isPlaying ? "text-transport-play" : "text-text-primary"}`}
            >
              {id}
            </span>
            <StepPicture pattern={patterns[id]} />
          </button>
        );
      })}
      <button
        className={`btn-secondary h-8 px-2 text-xs whitespace-nowrap ${FOCUS_CLASS}`}
        data-testid="copy-sequence"
        onClick={onCopy}
        title={`Replace sequence ${other(shown)} with a copy of ${shown}`}
        type="button"
      >
        Copy {shown} to {other(shown)}
      </button>
    </div>
    <div
      aria-label="Play order"
      className="flex items-center gap-1"
      role="group"
    >
      <span
        aria-hidden
        className="mr-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-tertiary"
      >
        Order
      </span>
      {SEQUENCE_ORDERS.map((option) => {
        const isChosen = option === order;
        return (
          <button
            aria-label={ORDER_TITLES[option]}
            aria-pressed={isChosen}
            className={`flex items-center h-8 px-1.5 rounded-md border-2 font-mono text-xs font-bold transition-colors ${FOCUS_CLASS} ${isChosen ? "bg-surface-3 border-text-primary text-text-primary" : "bg-surface-1 border-border-subtle text-text-secondary hover:bg-surface-3"}`}
            data-testid={`sequence-order-${option}`}
            key={option}
            onClick={() => {
              if (!isChosen) onOrderChange(option);
            }}
            title={ORDER_TITLES[option]}
            type="button"
          >
            {[...option].map((letter, bar) => {
              const isLit = isChosen && playing?.position === bar;
              return (
                <span
                  className={`px-0.5 rounded-sm ${isLit ? "bg-transport-play text-text-inverse" : ""}`}
                  data-lit={isLit || undefined}
                  key={option.slice(0, bar + 1)}
                >
                  {letter}
                </span>
              );
            })}
          </button>
        );
      })}
    </div>
    <label
      className="flex items-center gap-1.5 text-xs text-text-secondary cursor-pointer"
      title="Show whichever sequence is playing"
    >
      <input
        checked={follow}
        className="accent-accent-primary"
        data-testid="follow-sequence"
        onChange={(e) => onFollowChange(e.target.checked)}
        type="checkbox"
      />
      <span>Follow</span>
    </label>
  </div>
);

function other(id: SequenceId): SequenceId {
  return id === "A" ? "B" : "A";
}

export default SequenceBar;

import {
  SEQUENCE_ORDERS,
  type SequenceId,
  type SequenceOrder,
} from "@romper/shared/sequenceTypes";
import React from "react";

import type { PlayingBar } from "./sequencerEngine";

import { NUM_STEPS } from "./hooks/shared/stepPatternConstants";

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
  playing?: { step: number } & Pick<PlayingBar, "position" | "sequence">;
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

/** The raised half of a segmented control */
const SELECTED =
  "bg-surface-2 dark:bg-border-strong/60 shadow-[0_0_0_1px_var(--border-subtle),0_1px_2px_rgba(0,0,0,0.06)]";

const FOCUS_CLASS =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary";

/** A sequence's steps, small: a dot per step in its voice's color */
const StepPicture = React.memo<{ pattern: number[][] }>(({ pattern }) => (
  <svg
    aria-hidden
    className="block w-16 h-4"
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

/** Where the beat is, over the picture of the sequence that's playing */
const PicturePlayhead: React.FC<{ step: number }> = ({ step }) => (
  <span
    aria-hidden
    className="absolute -inset-y-0.5 rounded-[1px] bg-transport-play/45 pointer-events-none"
    data-testid="sequence-playhead"
    style={{
      left: `${(step / NUM_STEPS) * 100}%`,
      width: `${100 / NUM_STEPS}%`,
    }}
  />
);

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
      className="flex items-center gap-0.5 rounded-md bg-surface-3 p-0.5"
      role="group"
    >
      {SEQUENCES.map((id) => {
        const isShown = id === shown;
        const isPlaying = playing?.sequence === id;
        return (
          <button
            aria-label={`Show sequence ${id}${isPlaying ? ", playing" : ""}`}
            aria-pressed={isShown}
            className={`flex items-center gap-2 h-7 px-2.5 rounded-[5px] transition-colors ${FOCUS_CLASS} ${buttonTone(isShown, isPlaying)}`}
            data-playing={isPlaying || undefined}
            data-testid={`show-sequence-${id}`}
            key={id}
            onClick={() => onShow(id)}
            title={`Show and edit sequence ${id} (${id === "A" ? 1 : 2})`}
            type="button"
          >
            <span
              className={`text-[13px] font-semibold leading-none ${isPlaying ? "text-transport-play" : "text-text-primary"}`}
            >
              {id}
            </span>
            <span className="relative">
              <StepPicture pattern={patterns[id]} />
              {isPlaying && <PicturePlayhead step={playing.step} />}
            </span>
          </button>
        );
      })}
    </div>
    <button
      className={`btn-quiet h-8 px-2 -ml-2 text-[13px] whitespace-nowrap ${FOCUS_CLASS}`}
      data-testid="copy-sequence"
      onClick={onCopy}
      title={`Replace sequence ${other(shown)} with a copy of ${shown}`}
      type="button"
    >
      Copy {shown} to {other(shown)}
    </button>
    <div
      aria-label="Play order"
      className="flex items-center gap-1"
      role="group"
    >
      <span aria-hidden className="mr-1.5 text-xs text-text-tertiary">
        Order
      </span>
      <span className="flex items-center gap-0.5 rounded-md bg-surface-3 p-0.5">
        {SEQUENCE_ORDERS.map((option) => {
          const isChosen = option === order;
          const tone = isChosen
            ? `${SELECTED} text-text-primary`
            : "text-text-tertiary hover:text-text-primary";
          return (
            <button
              aria-label={ORDER_TITLES[option]}
              aria-pressed={isChosen}
              className={`flex items-center h-7 px-1.5 rounded-[5px] text-xs font-medium transition-colors ${FOCUS_CLASS} ${tone}`}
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
                    className={`px-px rounded-sm ${isLit ? "bg-transport-play text-text-inverse" : ""}`}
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
      </span>
    </div>
    <label
      className="flex items-center gap-1.5 text-[13px] text-text-secondary"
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

/** Raised if it's on screen; dimmed if it's neither that nor playing */
function buttonTone(isShown: boolean, isPlaying: boolean): string {
  if (isShown) return SELECTED;
  return isPlaying ? "" : "opacity-60 hover:opacity-100";
}

function other(id: SequenceId): SequenceId {
  return id === "A" ? "B" : "A";
}

export default SequenceBar;

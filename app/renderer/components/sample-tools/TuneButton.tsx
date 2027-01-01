import { CaretDownIcon } from "@phosphor-icons/react";
import { NOTE_NAMES, type NoteName } from "@romper/shared/sampleEdit";
import React from "react";

/** Menu choices that aren't a key */
const ORIGINAL = "original";
const MIXED = "mixed";

interface TuneButtonProps {
  /** What pressing it does, when "Tune to C" alone doesn't say to what */
  ariaLabel?: string;
  /** Nothing is tuned or moved by hand: the menu's Original pitch is ticked */
  atOriginalPitch: boolean;
  className?: string;
  /** Color of the button once tuned */
  color: string;
  disabled?: boolean;
  noteKey: NoteName;
  onTune: (key: NoteName) => void;
  /** Back to the original pitch */
  onUntune: () => void;
  testId: string;
  tuned: boolean;
}

/**
 * "Tune to C", with a menu of the original pitch and every key: for a sample
 * and for a voice
 */
const TuneButton: React.FC<TuneButtonProps> = ({
  ariaLabel,
  atOriginalPitch,
  className = "",
  color,
  disabled = false,
  noteKey,
  onTune,
  onUntune,
  testId,
  tuned,
}) => (
  <div
    className={`flex shrink-0 rounded-md border border-border-default text-xs font-medium text-text-primary ${className}`}
  >
    <button
      aria-label={ariaLabel ?? `${tuned ? "Tuned" : "Tune"} to ${noteKey}`}
      aria-pressed={tuned}
      className="h-full px-2 whitespace-nowrap rounded-l-md hover:bg-surface-4 disabled:opacity-50"
      data-testid={testId}
      disabled={disabled}
      onClick={() => (tuned ? onUntune() : onTune(noteKey))}
      style={
        tuned
          ? { color: `color-mix(in oklab, ${color} 78%, var(--text-primary))` }
          : undefined
      }
      title={tuned ? "Back to the original pitch" : `Tune to ${noteKey}`}
      type="button"
    >
      {/* In a narrow voice, only the key: its name says the rest */}
      <span className="@max-[17rem]/voice:hidden">
        {tuned ? "Tuned to" : "Tune to"}{" "}
      </span>
      {noteKey}
    </button>
    <div className="relative w-6 border-l border-border-default rounded-r-md hover:bg-surface-4 focus-within:outline-2 focus-within:outline-accent-primary">
      <CaretDownIcon
        aria-hidden="true"
        className="absolute inset-0 m-auto pointer-events-none"
        size={10}
      />
      <select
        aria-label="Key or original pitch"
        // The open menu takes its colors from here, on Windows and Linux
        className="absolute inset-0 w-full h-full opacity-0 bg-surface-2 text-text-primary"
        data-testid={`${testId}-key`}
        disabled={disabled}
        onChange={(e) =>
          e.target.value === ORIGINAL
            ? onUntune()
            : onTune(e.target.value as NoteName)
        }
        title="Key or original pitch"
        value={menuValue(tuned, atOriginalPitch, noteKey)}
      >
        {/* Ticks nothing, so that anything in the menu can be picked */}
        <option hidden value={MIXED} />
        <option value={ORIGINAL}>Original pitch</option>
        <hr />
        {NOTE_NAMES.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </div>
  </div>
);

function menuValue(
  tuned: boolean,
  atOriginalPitch: boolean,
  noteKey: NoteName,
): string {
  if (tuned) return noteKey;
  return atOriginalPitch ? ORIGINAL : MIXED;
}

export default TuneButton;

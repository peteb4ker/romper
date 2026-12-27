import { CaretDownIcon } from "@phosphor-icons/react";
import { NOTE_NAMES, type NoteName } from "@romper/shared/sampleEdit";
import React from "react";

interface TuneButtonProps {
  /** What pressing it does, when "Tune to C" alone doesn't say to what */
  ariaLabel?: string;
  className?: string;
  /** Color of the button once tuned */
  color: string;
  disabled?: boolean;
  noteKey: NoteName;
  /** Another key picked from the menu: tune to it */
  onPickKey: (key: NoteName) => void;
  /** Tune to the key, or back to the original pitch */
  onToggle: () => void;
  testId: string;
  tuned: boolean;
}

/** "Tune to C", with a menu of the other keys: for a sample and for a voice */
const TuneButton: React.FC<TuneButtonProps> = ({
  ariaLabel,
  className = "",
  color,
  disabled = false,
  noteKey,
  onPickKey,
  onToggle,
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
      onClick={onToggle}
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
        aria-label="Tune to another key"
        className="absolute inset-0 w-full h-full opacity-0"
        data-testid={`${testId}-key`}
        disabled={disabled}
        onChange={(e) => onPickKey(e.target.value as NoteName)}
        title="Tune to another key"
        value={noteKey}
      >
        {NOTE_NAMES.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </div>
  </div>
);

export default TuneButton;

import { CaretDownIcon } from "@phosphor-icons/react";
import React from "react";

import { STARTER_BEATS, type StarterBeat } from "./hooks/shared/starterBeats";
import SequencerMenu, {
  SequencerMenuHeading,
  SequencerMenuItem,
} from "./SequencerMenu";

export interface BeatMenuProps {
  className?: string;
  keepBeat: boolean;
  onClear: () => void;
  /** Unset where the setting can't be saved */
  onKeepBeatChange?: (keep: boolean) => void;
  onStarterBeat: (beat: StarterBeat) => void;
}

/** The transport's Beat button: starter beats, clear, and Keep this beat */
const BeatMenu: React.FC<BeatMenuProps> = ({
  className = "",
  keepBeat,
  onClear,
  onKeepBeatChange,
  onStarterBeat,
}) => {
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const [position, setPosition] = React.useState<{
    x: number;
    y: number;
  } | null>(null);
  const close = React.useCallback(() => {
    setPosition(null);
    buttonRef.current?.focus();
  }, []);
  const toggle = () => {
    if (position) return close();
    const rect = buttonRef.current?.getBoundingClientRect();
    setPosition({ x: rect?.left ?? 0, y: (rect?.bottom ?? 0) + 4 });
  };
  const choose = (act: () => void) => () => {
    act();
    close();
  };

  return (
    <>
      <button
        aria-expanded={position !== null}
        aria-haspopup="dialog"
        className={`btn-secondary text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary ${className}`}
        data-testid="beat-menu-button"
        onClick={toggle}
        // Closing is this button's job, not the outside click's
        onMouseDown={(e) => {
          if (position) e.nativeEvent.stopPropagation();
        }}
        ref={buttonRef}
        title="Starter beats, clear, and keeping the beat between kits"
        type="button"
      >
        Beat
        <CaretDownIcon size={12} weight="bold" />
      </button>
      {position && (
        <SequencerMenu
          label="Beat"
          onClose={close}
          position={position}
          testId="beat-menu"
        >
          <SequencerMenuHeading>Starter beats</SequencerMenuHeading>
          {STARTER_BEATS.map((beat) => (
            <SequencerMenuItem
              key={beat.id}
              onClick={choose(() => onStarterBeat(beat))}
              testId={`starter-beat-${beat.id}`}
            >
              {beat.name}
            </SequencerMenuItem>
          ))}
          <div className="my-1 border-t border-border-subtle" />
          <SequencerMenuItem onClick={choose(onClear)} testId="clear-beat">
            Clear all steps
          </SequencerMenuItem>
          {onKeepBeatChange && (
            <>
              <div className="my-1 border-t border-border-subtle" />
              <label
                className="flex items-start gap-2 px-3 py-1 max-w-[260px] cursor-pointer"
                title="Best between kits with the same instruments on the same voices"
              >
                <input
                  checked={keepBeat}
                  className="mt-0.5"
                  data-testid="keep-beat"
                  onChange={(e) => onKeepBeatChange(e.target.checked)}
                  type="checkbox"
                />
                <span>
                  Keep this beat when I change kits{" "}
                  <span className="block text-text-tertiary">
                    Best when each kit has the same instruments on the same
                    voices
                  </span>
                </span>
              </label>
            </>
          )}
        </SequencerMenu>
      )}
    </>
  );
};

export default BeatMenu;

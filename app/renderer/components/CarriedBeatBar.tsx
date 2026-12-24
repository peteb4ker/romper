import React from "react";

interface CarriedBeatBarProps {
  /** An edit was just refused: say what to do instead */
  editRefused: boolean;
  from: string;
  kitName: string;
  onShowOwn: () => void;
  onUse: () => void;
}

/** Says whose beat is playing while one is carried over from another kit */
const CarriedBeatBar: React.FC<CarriedBeatBarProps> = ({
  editRefused,
  from,
  kitName,
  onShowOwn,
  onUse,
}) => (
  <div
    className="flex items-center gap-3 mb-2 px-3 py-1.5 rounded-md border border-border-strong bg-surface-2 text-xs text-text-primary"
    data-testid="carried-beat-bar"
    role="status"
  >
    <span className="flex-1">
      {editRefused
        ? `This is ${from}'s beat. To change its steps here, use it in ${kitName} first.`
        : `This is ${from}'s beat. ${kitName}'s own beat hasn't changed.`}
    </span>
    <button
      className="btn-secondary h-6 px-2"
      data-testid="use-carried-beat"
      onClick={onUse}
      title={`Save this beat in ${kitName}, in place of its own`}
      type="button"
    >
      Use in {kitName}
    </button>
    <button
      className="btn-secondary h-6 px-2"
      data-testid="show-own-beat"
      onClick={onShowOwn}
      type="button"
    >
      Show {kitName}&apos;s beat
    </button>
  </div>
);

export default CarriedBeatBar;

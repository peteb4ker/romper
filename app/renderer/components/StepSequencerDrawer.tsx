import { CaretDownIcon } from "@phosphor-icons/react";
import React from "react";

import { Kbd } from "./SequencerHelp";

interface StepSequencerDrawerProps {
  children: React.ReactNode;
  sequencerOpen: boolean;
  setSequencerOpen: (open: boolean) => void;
}

const StepSequencerDrawer: React.FC<StepSequencerDrawerProps> = ({
  children,
  sequencerOpen,
  setSequencerOpen,
}) => {
  return (
    <div
      className="relative w-full flex flex-col items-center"
      style={{ zIndex: 19 }}
    >
      {/* Drawer handle/edge */}
      <button
        aria-label={
          sequencerOpen ? "Hide step sequencer" : "Show step sequencer"
        }
        className={`z-10 flex items-center justify-center gap-2 text-text-secondary hover:text-text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-primary ${sequencerOpen ? "absolute right-3 top-3.5 w-8 h-8 rounded-md hover:bg-surface-3" : "w-full h-9 bg-surface-1 border-t border-border-subtle"}`}
        data-testid="kit-step-sequencer-handle"
        onClick={() => setSequencerOpen(!sequencerOpen)}
      >
        <CaretDownIcon
          className={sequencerOpen ? "" : "rotate-180"}
          size={13}
          weight="bold"
        />
        <span className={sequencerOpen ? "sr-only" : "text-[13px] font-medium"}>
          {sequencerOpen ? "Hide" : "Show"} Sequencer
        </span>
        <span className={sequencerOpen ? "hidden" : ""}>
          <Kbd>S</Kbd>
        </span>
      </button>

      {/* Drawer body with animation */}
      <div
        className={`transition-all duration-300 ease-out overflow-hidden w-full flex justify-center pointer-events-auto ${sequencerOpen ? "max-h-[640px] opacity-100 translate-y-0" : "max-h-0 opacity-0 translate-y-8 pointer-events-none"}`}
        data-testid="kit-step-sequencer-drawer"
        // Closed, it's only hidden from sight: keep Tab and keys out too
        inert={!sequencerOpen}
        style={{
          background: "var(--color-surface-1)",
          borderTop: sequencerOpen
            ? "1px solid var(--color-border-subtle)"
            : undefined,
          position: "relative",
        }}
      >
        <div
          className="mt-3.5 mb-3.5 w-full flex flex-col items-center"
          data-testid="kit-step-sequencer"
        >
          {children}
        </div>
      </div>
    </div>
  );
};

export default StepSequencerDrawer;

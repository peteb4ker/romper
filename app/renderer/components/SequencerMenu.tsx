import React from "react";
import ReactDOM from "react-dom";

import { usePopoverDismiss } from "./hooks/shared/usePopoverDismiss";

interface SequencerMenuProps {
  children: React.ReactNode;
  label: string;
  onClose: () => void;
  /** Where its top left corner goes; moved to stay inside the window */
  position: { x: number; y: number };
  testId: string;
}

const MARGIN = 8;

/**
 * A small menu over the sequencer. It takes focus, Up and Down move between
 * its controls, and Escape or a click elsewhere closes it. A portal, since
 * the drawer clips what overflows it.
 */
const SequencerMenu: React.FC<SequencerMenuProps> = ({
  children,
  label,
  onClose,
  position,
  testId,
}) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const [at, setAt] = React.useState(position);
  usePopoverDismiss(ref, onClose);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    controls(el)[0]?.focus();
    const { height, width } = el.getBoundingClientRect();
    setAt({
      x: Math.max(
        MARGIN,
        Math.min(position.x, window.innerWidth - width - MARGIN),
      ),
      y: Math.max(
        MARGIN,
        Math.min(position.y, window.innerHeight - height - MARGIN),
      ),
    });
  }, [position]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Escape goes on to the dismiss hook; the rest stays out of the grid
    if (e.key === "Escape") return;
    e.stopPropagation();
    if (!ref.current || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    const items = controls(ref.current);
    const from = items.indexOf(document.activeElement as HTMLElement);
    const by = e.key === "ArrowDown" ? 1 : -1;
    e.preventDefault();
    items[(from + by + items.length) % items.length]?.focus();
  };

  return ReactDOM.createPortal(
    <div
      aria-label={label}
      className="fixed z-50 bg-surface-2 border border-border-strong rounded-lg shadow-lg py-1 min-w-[200px] text-xs text-text-primary"
      data-testid={testId}
      onKeyDown={onKeyDown}
      ref={ref}
      role="dialog"
      style={{ left: at.x, top: at.y }}
    >
      {children}
    </div>,
    document.body,
  );
};

/** One action in a sequencer menu */
export const SequencerMenuItem: React.FC<{
  children: React.ReactNode;
  disabled?: boolean;
  onClick: () => void;
  testId?: string;
}> = ({ children, disabled, onClick, testId }) => (
  <button
    className="flex w-full items-center text-left px-3 py-1 hover:bg-surface-3 focus:outline-none focus-visible:bg-surface-3 transition-colors disabled:opacity-40 disabled:hover:bg-transparent"
    data-testid={testId}
    disabled={disabled}
    onClick={onClick}
    type="button"
  >
    {children}
  </button>
);

/** A small-caps title over a group of menu items */
export const SequencerMenuHeading: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <div className="px-3 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wide text-text-tertiary">
    {children}
  </div>
);

function controls(el: HTMLElement): HTMLElement[] {
  return Array.from(
    el.querySelectorAll<HTMLElement>("button:not(:disabled), input"),
  );
}

export default SequencerMenu;

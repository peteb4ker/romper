import React from "react";

import { useLatestRef } from "./useLatestRef";

/** How far the pointer moves per whole number, as on the gain knobs */
export const DRAG_PX_PER_STEP = 2;
/** A press that moves less than this is a click, to type in the field */
const DRAG_THRESHOLD_PX = 3;

interface UseDragNumberParams {
  max: number;
  min: number;
  onChange: (value: number) => void;
  value: number;
}

/**
 * Handlers that change a number field as you drag it up and down. A click
 * still selects the number for typing. A drag leaves the field unfocused, so
 * Space and the other sequencer keys keep working after it.
 */
export function useDragNumber({
  max,
  min,
  onChange,
  value,
}: UseDragNumberParams) {
  const valueRef = useLatestRef(value);
  // Where the last whole step was, while the button is down
  const press = React.useRef<{ dragging: boolean; y: number } | null>(null);

  const onPointerMove = (e: React.PointerEvent<HTMLInputElement>) => {
    const now = press.current;
    if (!now) return;
    if (!now.dragging) {
      if (Math.abs(now.y - e.clientY) < DRAG_THRESHOLD_PX) return;
      now.dragging = true;
      e.currentTarget.blur();
    }
    const steps = Math.trunc((now.y - e.clientY) / DRAG_PX_PER_STEP);
    // Taken from the current value, so past either end turning back
    // changes it straight away
    now.y -= steps * DRAG_PX_PER_STEP;
    const next = Math.max(min, Math.min(max, valueRef.current + steps));
    if (next === valueRef.current) return;
    valueRef.current = next;
    onChange(next);
  };

  return {
    // The browser would focus the field and select its text as you drag
    onMouseDown: (e: React.MouseEvent<HTMLInputElement>) => {
      if (e.button === 0 && document.activeElement !== e.currentTarget) {
        e.preventDefault();
      }
    },
    onPointerCancel: () => {
      press.current = null;
    },
    onPointerDown: (e: React.PointerEvent<HTMLInputElement>) => {
      if (e.button !== 0) return;
      press.current = { dragging: false, y: e.clientY };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove,
    onPointerUp: (e: React.PointerEvent<HTMLInputElement>) => {
      const wasClick = press.current && !press.current.dragging;
      press.current = null;
      if (wasClick && document.activeElement !== e.currentTarget) {
        e.currentTarget.select();
      }
    },
  };
}

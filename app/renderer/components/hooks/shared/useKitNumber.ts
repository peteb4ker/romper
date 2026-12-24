import type { DbResult } from "@romper/shared/db/schema";

import React from "react";

import { useLatestRef } from "./useLatestRef";
import { useSettingSave } from "./useSettingSave";

export interface UseKitNumberParams {
  initial: number;
  kitName: string;
  max: number;
  min: number;
  /** The message when a save failed; `saved` is back on screen */
  notSaved: (saved: number) => string;
  onMessage?: (text: string, type?: string, duration?: number) => void;
  /**
   * Called once main has saved a kit's value, so the kit's loaded copy can
   * be patched: a save doesn't reload the kit (#565)
   */
  onSaved?: (kitName: string, value: number) => void;
  /** Main's save, or undefined where there's nothing to save to (#543) */
  send: () =>
    | ((kitName: string, value: number) => Promise<DbResult>)
    | undefined;
  /** What it is, for the log */
  what: string;
}

/**
 * A whole number saved per kit (the sequencer's BPM and swing): it changes on
 * screen at once and is then saved. A failed save goes back and says so
 * (#511).
 */
export function useKitNumber(params: UseKitNumberParams) {
  const { initial, kitName, max, min } = params;
  // S6754 NOSONAR: already destructured as [value, setter]
  const [value, setValueState] = React.useState(initial); // NOSONAR

  // The value on screen, so wheel nudges each see the one before
  const latestRef = useLatestRef(value);
  const kitRef = useLatestRef(kitName);
  const paramsRef = useLatestRef(params);

  // main resolves with success: false on a database failure rather than
  // rejecting; either way the last saved value goes back
  const { reset, save } = useSettingSave<string, number>();

  // Show the kit's own value when it's reloaded or patched, and when you
  // step to another kit: two kits can have the same value, so a kit change
  // alone must reset it too (#565)
  const [shown, setShown] = React.useState({ initial, kitName });
  if (shown.initial !== initial || shown.kitName !== kitName) {
    setShown({ initial, kitName });
    setValueState(initial);
  }
  React.useEffect(() => {
    reset();
  }, [initial, kitName, reset]);

  const setValue = React.useCallback(
    async (next: number) => {
      const { notSaved, onMessage, onSaved, send, what } = paramsRef.current;
      const saveValue = send();
      // Nothing to save to, so nothing changes on screen (#543)
      if (!kitName || !saveValue) return;

      const clamped = Math.max(min, Math.min(max, Math.round(next)));
      const current = latestRef.current;
      latestRef.current = clamped;
      setValueState(clamped);

      await save({
        current,
        key: kitName,
        onSaved: () => onSaved?.(kitName, clamped),
        report: (saved) => onMessage?.(notSaved(saved), "error"),
        restore: (saved) => {
          // The kit changed while this was saving; its value is on screen
          if (kitRef.current !== kitName) return;
          latestRef.current = saved;
          setValueState(saved);
        },
        send: () => saveValue(kitName, clamped),
        value: clamped,
        what: `${what} for kit ${kitName}`,
      });
    },
    [kitName, kitRef, latestRef, max, min, paramsRef, save],
  );

  const validate = React.useCallback(
    (candidate: number): boolean =>
      candidate >= min && candidate <= max && Number.isInteger(candidate),
    [max, min],
  );

  return { setValue, validate, value };
}

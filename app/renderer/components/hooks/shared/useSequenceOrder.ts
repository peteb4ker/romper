import type { KitEdit } from "@romper/shared/db/schema";
import type { SequenceOrder } from "@romper/shared/sequenceTypes";

import {
  DEFAULT_SEQUENCE_ORDER,
  isSequenceOrder,
} from "@romper/shared/sequenceTypes";
import React from "react";

import { useLatestRef } from "./useLatestRef";
import { useSettingSave } from "./useSettingSave";

interface UseSequenceOrderParams {
  initialOrder?: string;
  kitName: string;
  onMessage?: (text: string, type?: string, duration?: number) => void;
  /** Called once main saved the order, with the kit it returned (#452) */
  onSaved?: (edited?: KitEdit) => Promise<void> | void;
}

/**
 * The order the kit's sequences A and B play in: it changes on screen at
 * once and is then saved. A failed save goes back and says so (#511).
 */
export function useSequenceOrder({
  initialOrder,
  kitName,
  onMessage,
  onSaved,
}: UseSequenceOrderParams) {
  // S6754 NOSONAR: already destructured as [value, setter]
  const [order, setOrderState] = React.useState(() => toOrder(initialOrder)); // NOSONAR
  const orderRef = useLatestRef(order);
  const kitRef = useLatestRef(kitName);
  const { pending, reset, save } = useSettingSave<
    string,
    SequenceOrder,
    KitEdit
  >();

  // The loaded kit's order, unless a change to it is still saving (#778)
  const [shown, setShown] = React.useState({ initialOrder, kitName });
  if (shown.initialOrder !== initialOrder || shown.kitName !== kitName) {
    setShown({ initialOrder, kitName });
    setOrderState(pending(kitName)?.value ?? toOrder(initialOrder));
  }
  React.useEffect(() => {
    reset();
  }, [initialOrder, kitName, reset]);

  const setOrder = React.useCallback(
    async (next: SequenceOrder): Promise<boolean> => {
      const current = orderRef.current;
      orderRef.current = next;
      setOrderState(next);
      return save({
        current,
        key: kitName,
        onSaved: (edited) => void onSaved?.(edited),
        report: (saved) =>
          onMessage?.(
            `Couldn't save the play order, so it's back to ${saved}. Try again.`,
            "error",
          ),
        restore: (saved) => {
          if (kitRef.current !== kitName) return;
          orderRef.current = saved;
          setOrderState(saved);
        },
        send: () =>
          globalThis.electronAPI?.updateKitSequenceOrder?.(kitName, next),
        value: next,
        what: `the play order for kit ${kitName}`,
      });
    },
    [kitName, kitRef, onMessage, onSaved, orderRef, save],
  );

  return { order, setOrder };
}

function toOrder(value: string | undefined): SequenceOrder {
  return isSequenceOrder(value) ? value : DEFAULT_SEQUENCE_ORDER;
}

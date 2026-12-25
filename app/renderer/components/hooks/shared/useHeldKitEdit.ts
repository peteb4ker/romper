import type { KitEdit } from "@romper/shared/db/schema";

import { useCallback, useEffect, useRef } from "react";

type OnSaved = (edited?: KitEdit) => Promise<void> | void;

/**
 * Holds the kit a save returned until a burst of saves has paused for
 * `delay` ms, then passes on the last one, so the screen doesn't go back to
 * an older save while later edits are saving (#452).
 *
 * The loaded kit doesn't show the save until then, so a held kit is never
 * dropped: it's passed on at once when the component unmounts, when a save
 * for another kit arrives, and when a save finishes after the unmount.
 */
export function useHeldKitEdit(onSaved: OnSaved | undefined, delay: number) {
  const held = useRef<{
    edited?: KitEdit;
    onSaved?: OnSaved;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const mounted = useRef(false);

  const passOn = useCallback(() => {
    const last = held.current;
    if (!last) return;
    held.current = null;
    clearTimeout(last.timer);
    void last.onSaved?.(last.edited);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      passOn();
    };
  }, [passOn]);

  return useCallback(
    (edited?: KitEdit) => {
      const last = held.current;
      if (last && last.edited?.name !== edited?.name) passOn();
      else if (last) clearTimeout(last.timer);
      held.current = { edited, onSaved, timer: setTimeout(passOn, delay) };
      if (!mounted.current) passOn();
    },
    [delay, onSaved, passOn],
  );
}

import type { KitWithRelations } from "@romper/shared/db/schema";

import { useCallback, useEffect, useRef, useState } from "react";

import { isModalDialogOpen } from "../../../utils/modalDialog";
import { startKitPreview } from "../../kitPreview";
import { useLatestRef } from "../shared/useLatestRef";

interface UseKitPreviewParams {
  /** The kits the browser shows */
  kits: KitWithRelations[];
  localStorePath: null | string;
  onMessage?: (text: string, type?: string, duration?: number) => void;
}

/**
 * Plays one kit's beat from the kit browser, until it's stopped: with its
 * button or Escape, by previewing or opening another kit, or when its card
 * goes (a filter, a search or a delete).
 */
export function useKitPreview({
  kits,
  localStorePath,
  onMessage,
}: UseKitPreviewParams) {
  const [previewingKit, setPreviewingKit] = useState<null | string>(null);
  const playingRef = useRef<{ kitName: string; stop: () => void } | null>(null);
  const kitsRef = useLatestRef(kits);
  const onMessageRef = useLatestRef(onMessage);

  const stopPreview = useCallback(() => {
    playingRef.current?.stop();
    playingRef.current = null;
    setPreviewingKit(null);
  }, []);

  /** Play the kit's beat, or stop it if it's playing */
  const togglePreview = useCallback(
    (kitName: string) => {
      const wasPlaying = playingRef.current?.kitName === kitName;
      stopPreview();
      if (wasPlaying) return;
      const kit = kitsRef.current.find(({ name }) => name === kitName);
      if (!kit) return;
      const stop = startKitPreview(kit, {
        onFailed: () => {
          stopPreview();
          onMessageRef.current?.(
            `Couldn't preview ${kitName}: its samples couldn't be loaded.`,
            "error",
          );
        },
      });
      playingRef.current = { kitName, stop };
      setPreviewingKit(kitName);
    },
    [kitsRef, onMessageRef, stopPreview],
  );

  // Leaving the browser, or switching to another store, stops it
  useEffect(() => stopPreview, [localStorePath, stopPreview]);

  // Its card, and so its stop button, is gone
  if (previewingKit && !kits.some(({ name }) => name === previewingKit)) {
    setPreviewingKit(null);
  }
  useEffect(() => {
    if (previewingKit !== null) return;
    playingRef.current?.stop();
    playingRef.current = null;
  }, [previewingKit]);

  // Its card can be scrolled out of view, so a key stops it too
  useEffect(() => {
    if (previewingKit === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || isModalDialogOpen()) {
        return;
      }
      const target = e.target as Element | null;
      // In a field, Escape cancels the typing
      if (target?.tagName === "INPUT" || target?.tagName === "TEXTAREA") return;
      stopPreview();
    };
    globalThis.addEventListener("keydown", onKeyDown);
    return () => globalThis.removeEventListener("keydown", onKeyDown);
  }, [previewingKit, stopPreview]);

  return { previewingKit, togglePreview };
}

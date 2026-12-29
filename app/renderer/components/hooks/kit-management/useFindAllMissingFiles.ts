import type { FindMissingFilesResult } from "@romper/shared/electronApi";

import {
  describeFixedSamples,
  describeFixingSamples,
  describeSearchIncomplete,
} from "@romper/shared/storeCheckWording";
import { useCallback, useEffect, useRef, useState } from "react";

import { restoreClearMatches } from "./findMissingFiles";

export type FindAllPhase = "fixing" | "idle" | "picking" | "searching";

/** What the last search across kits left for the user */
export interface LeftToFind {
  /** By kit, as that kit's own search would list it */
  byKit: ReadonlyMap<string, FindMissingFilesResult>;
  /** Counts searches, so a kit's entry starts afresh with each */
  search: number;
}

const NOTHING_LEFT: LeftToFind = { byKit: new Map(), search: 0 };

/**
 * "Find all missing files…" in the Library check: one folder, one search
 * for every kit's missing files. The clear matches main names are put back
 * at once, with one undo entry; the rest are listed under their kits, for
 * the user to choose as after a kit's own search. Closing the dialog stops
 * a search, but not a fix that has begun: it finishes, and can be undone.
 */
export function useFindAllMissingFiles({
  isOpen,
  onError,
}: {
  isOpen: boolean;
  /** Main's error, shown as the caller shows main's other errors */
  onError: (error: string) => void;
}) {
  const [phase, setPhase] = useState<FindAllPhase>("idle");
  const [status, setStatus] = useState<string[]>([]);
  const [left, setLeft] = useState<LeftToFind>(NOTHING_LEFT);
  const searching = useRef(false);
  /** Changes when the dialog opens or closes, so a run begun before shows nothing */
  const opening = useRef(0);

  // The dialog closed (or the view went): stop looking, forget the results
  useEffect(() => {
    opening.current++;
    if (!isOpen) return;
    return () => {
      if (searching.current) {
        void globalThis.electronAPI?.cancelFindMissingFiles?.();
      }
      setStatus([]);
      setLeft(NOTHING_LEFT);
    };
  }, [isOpen]);

  const run = async () => {
    const openedAt = opening.current;
    const isCurrent = () => opening.current === openedAt;
    const picked = await globalThis.electronAPI?.pickSearchFolder?.(null);
    if (!picked?.success) {
      if (picked?.error) onError(picked.error);
      return;
    }
    if (!picked.data || !isCurrent()) return;
    setStatus([]);
    setPhase("searching");
    searching.current = true;
    const result = await globalThis.electronAPI?.findAllMissingFiles?.(
      picked.data,
    );
    searching.current = false;
    if (!result?.success || !result.data) {
      if (result?.error) onError(result.error);
      return;
    }
    if (result.data.cancelled || !isCurrent()) return;
    const { folderName, incomplete, kits } = result.data;
    const clear = kits
      .flatMap((kit) => kit.files)
      .filter((file) => file.clearMatch !== null).length;
    if (clear > 0) {
      setPhase("fixing");
      setStatus([describeFixingSamples(clear)]);
    }
    const restored = await restoreClearMatches(kits);
    if (restored.error) onError(restored.error);
    if (!isCurrent()) return;
    const files = restored.left.flatMap((kit) => kit.files);
    setStatus([
      describeFixedSamples({
        fixed: restored.fixed,
        folderName,
        found: files.some((file) => file.found.length > 0),
        kits: restored.fixedKits,
        left: files.length,
      }),
      ...(incomplete ? [describeSearchIncomplete(incomplete, folderName)] : []),
    ]);
    setLeft((before) => ({
      byKit: new Map(
        restored.left.map((kit) => [
          kit.kitName,
          {
            cancelled: false,
            files: kit.files,
            folderName,
            // Said once, above the kits
            incomplete: null,
            kitEditable: kit.kitEditable,
          },
        ]),
      ),
      search: before.search + 1,
    }));
  };

  const findAll = async () => {
    if (phase !== "idle") return;
    setPhase("picking");
    try {
      await run();
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      searching.current = false;
      setPhase("idle");
    }
  };

  const cancel = useCallback(
    () => void globalThis.electronAPI?.cancelFindMissingFiles?.(),
    [],
  );

  return { cancel, findAll, left, phase, status };
}

import { MinusIcon, PlayIcon, PlusIcon, XIcon } from "@phosphor-icons/react";
import { minKeptFrames } from "@romper/shared/rampleFormat";
import {
  centsToKey,
  editOfSample,
  keptFrames,
  NO_SAMPLE_EDIT,
  type NoteName,
  noteNameOf,
  originalNote,
  type SampleEdit,
  TUNE_CENTS_MAX,
  TUNE_CENTS_MIN,
} from "@romper/shared/sampleEdit";
import { withoutSampleExtension } from "@romper/shared/sampleFiles";
import React from "react";
import { createPortal } from "react-dom";

import type { SampleData } from "../kitTypes";
import type { OpenPanel } from "./useSampleTools";

import { loadSampleAudio } from "../../utils/sampleAudioCache";
import TrimWaveform from "./TrimWaveform";
import TuneButton from "./TuneButton";
import { semitonesText } from "./tuningText";

const WIDTH = 456;
const GAP = 8;

interface SamplePanelProps {
  kitName: string;
  /** Finds the sample's note; `note` then has it */
  lookForNote: (sample: SampleData) => Promise<null | number>;
  /** The sample's note at its original pitch, null for none, undefined until known */
  note: null | number | undefined;
  onClose: () => void;
  onEdit: (edit: SampleEdit) => void;
  onPickKey: (key: NoteName) => void;
  onPlay: () => void;
  panel: OpenPanel;
  sample: SampleData;
  /** The key offered: the default, or the one last picked */
  tuningKey: NoteName;
}

/** Trims and tunes one sample, beside its row */
const SamplePanel: React.FC<SamplePanelProps> = ({
  kitName,
  lookForNote,
  note: foundNote,
  onClose,
  onEdit,
  onPickKey,
  onPlay,
  panel,
  sample,
  tuningKey,
}) => {
  const { anchor, slot, source, voice } = panel;
  const boxRef = React.useRef<HTMLDivElement>(null);
  const place = usePlaceBeside(anchor, boxRef);
  usePanelDismiss(boxRef, anchor, onClose);
  const buffer = useSlotAudio(kitName, voice, slot, source);

  React.useEffect(() => {
    void lookForNote(sample);
  }, [lookForNote, sample]);

  const edit = editOfSample(sample);
  const note = originalNote(edit) ?? foundNote;
  const name = withoutSampleExtension(sample.filename);
  const color = `var(--voice-${voice})`;
  const fileRate = sample.wav_sample_rate || buffer?.sampleRate || 44100;
  const frames = buffer ? Math.round(buffer.duration * fileRate) : 0;
  const kept = keptFrames(edit, frames);
  const seconds =
    (kept.end - kept.start) / fileRate / 2 ** (edit.tuneCents / 1200);

  const shownKey = edit.tuneKey ?? tuningKey;
  const tuneTo = (key: NoteName) => {
    if (note == null) return;
    onEdit({ ...edit, tuneCents: centsToKey(note, key), tuneKey: key });
  };
  const nudge = (direction: -1 | 1, fine: boolean) => {
    const cents = edit.tuneCents + direction * (fine ? 10 : 100);
    onEdit({
      ...edit,
      tuneCents: Math.max(TUNE_CENTS_MIN, Math.min(TUNE_CENTS_MAX, cents)),
      tuneKey: null,
    });
  };

  return createPortal(
    <div
      aria-label={`Trim and tune ${name}`}
      className="fixed z-50 p-3.5 bg-surface-2 border border-border-default rounded-lg shadow-[0_8px_24px_rgba(0,0,0,0.3)] text-[13px] text-text-primary outline-none"
      data-testid="sample-panel"
      onKeyDown={(e) => {
        // Arrows, Space and letters are the panel's while it has focus, not
        // the kit editor's. Escape and Cmd+Z go on.
        const isCommand = e.metaKey || e.ctrlKey;
        if (e.key !== "Escape" && !isCommand) e.stopPropagation();
      }}
      ref={boxRef}
      role="dialog"
      style={{ ...place, width: WIDTH }}
      tabIndex={-1}
    >
      <div className="flex items-center gap-2 mb-2.5">
        <button
          aria-label="Play"
          className="btn-secondary w-7 h-7 shrink-0"
          onClick={onPlay}
          type="button"
        >
          <PlayIcon size={12} weight="fill" />
        </button>
        <span className="font-semibold truncate" title={sample.filename}>
          {name}
        </span>
        <span
          className="shrink-0 text-text-secondary tabular-nums"
          data-testid="sample-panel-length"
        >
          {buffer ? `${Math.round(seconds * 1000)} ms` : ""}
        </span>
        <button
          className="btn-quiet h-7 px-2 ml-auto"
          onClick={() => onEdit(NO_SAMPLE_EDIT)}
          title="Undo the trim and tuning of this sample"
          type="button"
        >
          Reset
        </button>
        <button
          aria-label="Close"
          className="btn-quiet w-7 h-7 shrink-0"
          onClick={onClose}
          type="button"
        >
          <XIcon size={14} />
        </button>
      </div>
      <TrimWaveform
        buffer={buffer}
        color={color}
        end={kept.end}
        frames={frames}
        minFrames={minKeptFrames(fileRate, edit.tuneCents)}
        onChange={(start, end) =>
          onEdit({
            ...edit,
            trimEndFrames: end < frames ? end : null,
            trimStartFrames: start > 0 ? start : null,
          })
        }
        sampleRate={fileRate}
        start={kept.start}
      />
      <div className="flex items-center gap-2.5 mt-3 h-8">
        <span
          aria-live="polite"
          className="flex-1 text-text-secondary"
          data-testid="sample-panel-note"
        >
          {noteText(note, edit)}
        </span>
        {note != null && (
          <TuneButton
            className="h-8"
            color={color}
            noteKey={shownKey}
            onPickKey={(key) => {
              onPickKey(key);
              tuneTo(key);
            }}
            onToggle={() => {
              if (edit.tuneKey) {
                onEdit({ ...edit, tuneCents: 0, tuneKey: null });
              } else tuneTo(shownKey);
            }}
            testId="tune-sample"
            tuned={edit.tuneKey !== null}
          />
        )}
        <fieldset
          aria-label="Pitch in semitones"
          className="flex items-center rounded-md border border-border-default"
        >
          <button
            aria-label="Lower the pitch"
            className="btn-quiet w-8 h-[30px]"
            disabled={edit.tuneCents <= TUNE_CENTS_MIN}
            onClick={(e) => nudge(-1, e.shiftKey)}
            title="A semitone lower. Hold Shift for a tenth."
            type="button"
          >
            <MinusIcon size={12} />
          </button>
          <span
            className="w-11 text-center tabular-nums"
            data-testid="sample-panel-semitones"
          >
            {semitonesText(edit.tuneCents)}
          </span>
          <button
            aria-label="Raise the pitch"
            className="btn-quiet w-8 h-[30px]"
            disabled={edit.tuneCents >= TUNE_CENTS_MAX}
            onClick={(e) => nudge(1, e.shiftKey)}
            title="A semitone higher. Hold Shift for a tenth."
            type="button"
          >
            <PlusIcon size={12} />
          </button>
        </fieldset>
      </div>
    </div>,
    document.body,
  );
};

function noteText(note: null | number | undefined, edit: SampleEdit): string {
  if (note === undefined) return "Listening…";
  if (note === null) return "No clear note";
  return edit.tuneKey
    ? `Was ${noteNameOf(note)}`
    : `Sounds like ${noteNameOf(note + edit.tuneCents / 100)}`;
}

/** Escape and a press outside close it; focus goes back to the waveform */
function usePanelDismiss(
  boxRef: React.RefObject<HTMLElement | null>,
  anchor: HTMLElement,
  onClose: () => void,
) {
  React.useEffect(() => {
    boxRef.current?.focus();
    const box = boxRef.current;
    return () => {
      const { activeElement } = document;
      if (box?.contains(activeElement) || activeElement === document.body) {
        anchor.focus();
      }
    };
  }, [anchor, boxRef]);

  React.useEffect(() => {
    const onPointerDown = (event: Event) => {
      const target = event.target as Node;
      // A click on the waveform it was opened from closes it by itself
      if (boxRef.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("mousedown", onPointerDown);
    // Before the kit editor's own Escape, which goes back to the kits
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [anchor, boxRef, onClose]);
}

/** Below the waveform, or above it where there's no room, and on screen */
function usePlaceBeside(
  anchor: HTMLElement,
  boxRef: React.RefObject<HTMLElement | null>,
): { left: number; top: number } {
  const [place, setPlace] = React.useState({ left: GAP, top: GAP });
  React.useLayoutEffect(() => {
    const update = () => {
      const at = anchor.getBoundingClientRect();
      const height = boxRef.current?.offsetHeight ?? 0;
      const below = at.bottom + GAP;
      const top =
        below + height + GAP <= globalThis.innerHeight
          ? below
          : Math.max(GAP, at.top - GAP - height);
      const left = Math.max(
        GAP,
        Math.min(at.right + GAP - WIDTH, globalThis.innerWidth - WIDTH - GAP),
      );
      setPlace((prev) =>
        prev.left === left && prev.top === top ? prev : { left, top },
      );
    };
    update();
    globalThis.addEventListener("resize", update);
    globalThis.addEventListener("scroll", update, true);
    return () => {
      globalThis.removeEventListener("resize", update);
      globalThis.removeEventListener("scroll", update, true);
    };
  }, [anchor, boxRef]);
  return place;
}

/** The slot's whole file, untrimmed and at its own pitch */
function useSlotAudio(
  kitName: string,
  voiceNumber: number,
  slotNumber: number,
  sampleSource: string,
): AudioBuffer | null {
  const [loaded, setLoaded] = React.useState<{
    buffer: AudioBuffer | null;
    source: string;
  } | null>(null);
  React.useEffect(() => {
    let cancelled = false;
    loadSampleAudio({ kitName, sampleSource, slotNumber, voiceNumber })
      .then((buffer) => {
        if (!cancelled) setLoaded({ buffer, source: sampleSource });
      })
      .catch((error: unknown) => {
        console.warn("[SamplePanel] Can't load the sample:", error);
      });
    return () => {
      cancelled = true;
    };
  }, [kitName, sampleSource, slotNumber, voiceNumber]);
  return loaded?.source === sampleSource ? loaded.buffer : null;
}

export default SamplePanel;

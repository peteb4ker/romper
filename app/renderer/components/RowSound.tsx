import React from "react";

import {
  IDLE_SLOT,
  type SlotPlaybackStore,
} from "./hooks/kit-management/slotPlaybackStore";
import { SOUND_WIDTH } from "./sequencerLayout";
import { useWaveformPainter } from "./waveformDrawing";

interface RowSoundProps {
  name: string;
  onPlay: () => void;
  /** The sample the row plays; none if the voice is empty */
  sampleName?: string;
  /** Holds the slot's decoded sample */
  slotKey: string;
  slotPlayback?: SlotPlaybackStore;
  /** "3 of 9" while another sample is being tried */
  trying?: string;
  voiceNumber: number;
}

const noSubscription = () => () => {};

/** A row's voice name over the waveform of its sample; clicking plays it */
const RowSound: React.FC<RowSoundProps> = ({
  name,
  onPlay,
  sampleName,
  slotKey,
  slotPlayback,
  trying,
  voiceNumber,
}) => {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const paint = useWaveformPainter(canvasRef, `var(--voice-${voiceNumber})`);
  // Only the audio, so a hit doesn't render the row
  const subscribe = React.useMemo(
    () =>
      slotPlayback
        ? (listener: () => void) => slotPlayback.subscribe(slotKey, listener)
        : noSubscription,
    [slotKey, slotPlayback],
  );
  const audio = React.useSyncExternalStore(
    subscribe,
    () => (slotPlayback?.get(slotKey) ?? IDLE_SLOT).audio,
  );
  const shown = sampleName ? audio : undefined;

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (shown) paint(shown, null);
    else canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
  }, [paint, shown]);

  return (
    <button
      aria-label={sampleName ? `Play ${name}: ${sampleName}` : `${name}, empty`}
      className="flex flex-col justify-center gap-px h-[min(40px,var(--seq-pad-h))] px-1.5 rounded-md text-left shrink-0 overflow-hidden hover:bg-surface-3 disabled:hover:bg-transparent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-primary transition-colors"
      data-testid={`seq-row-sound-${voiceNumber - 1}`}
      disabled={!sampleName}
      onClick={onPlay}
      style={{ width: SOUND_WIDTH }}
      title={sampleName ? `Play ${sampleName}` : "No samples on this voice"}
      type="button"
    >
      <span className="flex items-baseline gap-1 w-full text-xs leading-tight">
        <span className="flex-1 truncate font-medium text-text-primary">
          {name}
        </span>
        {trying && (
          <span
            className="shrink-0 text-[10px] tabular-nums text-transport-play"
            data-testid={`seq-trying-${voiceNumber - 1}`}
          >
            {trying}
          </span>
        )}
      </span>
      <canvas
        className="block w-full h-3"
        height={24}
        ref={canvasRef}
        width={224}
      />
    </button>
  );
};

export default RowSound;

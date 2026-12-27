import React from "react";

import { SampleToolsContext } from "./SampleToolsContext";
import TuneButton from "./TuneButton";

/**
 * Tunes a whole voice, in its header. It shows while the pointer is over the
 * voice or the keyboard is on it, and takes no room the rest of the time.
 */
const VoiceTuneButton: React.FC<{ voice: number }> = ({ voice }) => {
  const tools = React.useContext(SampleToolsContext);
  const [busy, setBusy] = React.useState(false);
  const boxRef = React.useRef<HTMLDivElement>(null);
  if (!tools) return null;
  const { hasSamples, key, name, tuned } = tools.voiceTuning(voice);
  if (!hasSamples) return null;

  const run = async (change: Promise<void>) => {
    setBusy(true);
    try {
      await change;
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="ml-auto sr-only group-hover/panel:not-sr-only focus-within:not-sr-only"
      // Focus kept by a click would leave it showing after the pointer goes
      onPointerLeave={() => {
        const focused = document.activeElement;
        if (
          focused instanceof HTMLButtonElement &&
          boxRef.current?.contains(focused) &&
          !focused.matches(":focus-visible")
        ) {
          focused.blur();
        }
      }}
      ref={boxRef}
    >
      <TuneButton
        ariaLabel={
          tuned
            ? `${name} is tuned to ${key}`
            : `Tune every sample in ${name} to ${key}`
        }
        className="h-6"
        color={`var(--voice-${voice})`}
        disabled={busy}
        noteKey={key}
        onPickKey={(picked) => void run(tools.tuneVoice(voice, picked))}
        onToggle={() =>
          void run(
            tuned ? tools.untuneVoice(voice) : tools.tuneVoice(voice, key),
          )
        }
        testId={`tune-voice-${voice}`}
        tuned={tuned}
      />
    </div>
  );
};

export default VoiceTuneButton;

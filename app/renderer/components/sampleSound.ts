// One sound of a sample: its source and the envelope that ends it without a
// click. SampleWaveform plays every sample and slice through this.

/** Gain ramp at a slice's edges, and wherever a sound is cut off */
const ANTI_CLICK_SECONDS = 0.002;

export interface SampleSound {
  /**
   * End the sound at `at` (context time, or now if past), fading over a
   * few ms so it doesn't click (#909). Until then it keeps sounding (#891).
   * The earliest stop wins, so a sound already due to be choked can still
   * be silenced sooner (#908).
   */
  stop: (at?: number) => void;
}

interface StartSoundOptions {
  buffer: AudioBuffer;
  ctx: BaseAudioContext;
  destination: AudioNode;
  /** The sound's own level, from 0 to 1; 1 if unset */
  gain?: number;
  /** It played to its end; not called for a sound that was stopped */
  onEnded: () => void;
  /** It's over, however it ended, and its nodes are disconnected */
  onReleased: () => void;
  /** Offset and length in seconds of a slice; the whole sample if unset */
  region?: { offset: number; playLength: number };
  /** Context time */
  startTime: number;
}

/** Play a sample or a slice of it through an envelope of its own. */
export function startSound({
  buffer,
  ctx,
  destination,
  gain = 1,
  onEnded,
  onReleased,
  region,
  startTime,
}: StartSoundOptions): SampleSound {
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const envelope = ctx.createGain();
  source.connect(envelope);
  envelope.connect(destination);

  const fade = region ? Math.min(ANTI_CLICK_SECONDS, region.playLength / 4) : 0;
  if (region) {
    const end = startTime + region.playLength;
    envelope.gain.setValueAtTime(0, startTime);
    envelope.gain.linearRampToValueAtTime(gain, startTime + fade);
    envelope.gain.setValueAtTime(gain, end - fade);
    envelope.gain.linearRampToValueAtTime(0, end);
  } else if (gain !== 1) {
    envelope.gain.setValueAtTime(gain, startTime);
  }

  /** The envelope's level at `t`, as scheduled above */
  const levelAt = (t: number): number => {
    if (!region || fade === 0) return gain;
    const fromStart = (t - startTime) / fade;
    const toEnd = (startTime + region.playLength - t) / fade;
    return gain * Math.min(1, Math.max(0, Math.min(fromStart, toEnd)));
  };

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    source.disconnect();
    envelope.disconnect();
    onReleased();
  };
  source.onended = () => {
    release();
    onEnded();
  };

  if (region) {
    source.start(startTime, region.offset, region.playLength);
  } else if (startTime > ctx.currentTime) {
    source.start(startTime);
  } else {
    source.start();
  }

  let stopsAt = Infinity;
  return {
    stop: (at = 0) => {
      const t = Math.max(ctx.currentTime, at);
      if (released || t >= stopsAt) return;
      stopsAt = t;
      // A stopped sound only cleans up: a newer one may own what `onEnded`
      // changes
      source.onended = release;
      // The level is set outright: cancelAndHoldAtTime adds no event of its
      // own on a level part, so the ramp would start from the one before it
      envelope.gain.cancelScheduledValues(t);
      envelope.gain.setValueAtTime(levelAt(t), t);
      envelope.gain.linearRampToValueAtTime(0, t + ANTI_CLICK_SECONDS);
      source.stop(t + ANTI_CLICK_SECONDS);
      // A source stopped before its own start may not fire `onended` in
      // every engine
      setTimeout(release, (t - ctx.currentTime) * 1000 + 100);
    },
  };
}

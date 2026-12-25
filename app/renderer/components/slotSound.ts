import type { PlayOptions, PlayRegion, StopHandle } from "./kitTypes";

import { toContextTime } from "./audioClock";
import { mixOutputToMono } from "./monoMixdown";
import { type SampleSound, startSound } from "./sampleSound";
import { claimVoice } from "./voiceChoke";

/** A sound a slot started or scheduled, until it's over */
export interface SlotSound {
  /** Context time it's over: its natural end, or when it's choked */
  endsAt: number;
  isStereo: boolean;
  offset: number;
  sound: SampleSound;
  startTime: number;
}

interface StartSlotSoundOptions {
  buffer: AudioBuffer;
  ctx: AudioContext;
  /** The sample's gain trim in dB */
  gainDb: number;
  /**
   * Whether it plays in stereo: the voice is in a stereo pair and the sample
   * has more than one channel. `output` mixes it down if not.
   */
  isStereo: boolean;
  /** It's over or about to be: it ended, or it's stopped now or before it
   * starts */
  onOver?: (sound: SlotSound) => void;
  /** It's quiet and its nodes are disconnected */
  onReleased?: () => void;
  options?: PlayOptions;
  /** The gain node it plays through; its level is set for this sound */
  output: GainNode;
  voiceNumber: number;
  /** The voice's level, 0 to 100; full if unset */
  volume?: number;
}

/**
 * Plays a slot's sample without the slot: through a gain node of its own, and
 * with no playhead or meters. For the kit you've just left, which plays on
 * to the end of the bar.
 */
export function playWithoutSlot(
  sample: Pick<StartSlotSoundOptions, "buffer" | "ctx" | "gainDb" | "isStereo">,
  voiceNumber: number,
  volume: number | undefined,
  options: PlayOptions | undefined,
): StopHandle {
  const output = sample.ctx.createGain();
  if (!sample.isStereo) mixOutputToMono(output);
  output.connect(sample.ctx.destination);
  return startSlotSound({
    ...sample,
    onReleased: () => output.disconnect(),
    options,
    output,
    voiceNumber,
    volume,
  }).handle;
}

/**
 * Start or schedule a slot's sample, or a slice of it, on its voice. Voices
 * are monophonic: it stops anything else on the voice as it starts, whichever
 * slot or component started that, and is stopped in turn.
 */
export function startSlotSound({
  buffer,
  ctx,
  gainDb,
  isStereo,
  onOver,
  onReleased,
  options,
  output,
  voiceNumber,
  volume,
}: StartSlotSoundOptions): { handle: StopHandle; sound: SlotSound } {
  // Sequencer triggers are scheduled ahead on a steady timeline
  // (performance.now() ms); convert to this context's clock
  const startTime = toContextTime(ctx, options?.startAt);
  // Logarithmic volume curve: x^2 approximates perceived loudness
  const voiceLinear = volume == null ? 1 : volume / 100;
  const sampleGain = Math.pow(10, gainDb / 20); // dB to linear
  output.gain.setValueAtTime(voiceLinear * voiceLinear * sampleGain, startTime);

  // Region (slice) playback: offset + duration
  const region = options?.region;
  const { offset, playLength } = playWindow(buffer.duration, region);
  const sound = startSound({
    buffer,
    ctx,
    destination: output,
    gain: options?.gain,
    onEnded: () => onOver?.(entry),
    onReleased: () => {
      releaseVoice();
      onOver?.(entry);
      onReleased?.();
    },
    region: region ? { offset, playLength } : undefined,
    startTime,
  });
  const entry: SlotSound = {
    endsAt: startTime + playLength,
    isStereo,
    offset,
    sound,
    startTime,
  };
  const stop = (at: number) => {
    sound.stop(at);
    entry.endsAt = Math.min(entry.endsAt, at);
    // Over already, or before it started
    if (at <= ctx.currentTime || at <= startTime) onOver?.(entry);
  };
  const releaseVoice = claimVoice(
    voiceNumber,
    (atMs) => stop(toContextTime(ctx, atMs)),
    options?.startAt,
  );
  return { handle: { stop: () => stop(ctx.currentTime) }, sound: entry };
}

/** Offset and duration (seconds) to play: a region of the buffer, or all of it. */
function playWindow(
  duration: number,
  region?: PlayRegion,
): { offset: number; playLength: number } {
  if (!region) return { offset: 0, playLength: duration };
  const offset = Math.min(Math.max(region.start, 0), 1) * duration;
  const playLength = Math.max(
    0,
    Math.min(region.length * duration, duration - offset),
  );
  return { offset, playLength };
}

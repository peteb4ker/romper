import { loadSampleAudio } from "../../utils/sampleAudioCache";
import { getSharedAudioContext } from "../../utils/sharedAudioContext";
import { playWithoutSlot } from "../slotSound";
import { getLedDisplay, type LedKitSounds } from "./ledDisplay";

/** A sound for the About box's pads and the snake's food */
export interface PadSound {
  buffer: AudioBuffer;
  /** From 0 to 1 */
  gain: number;
  gainDb: number;
  voice: number;
  volume: number;
}

/** Two sounds for each voice */
export const PAD_ROWS = 8;

/**
 * The last open kit's samples, two rows for each voice: its first and second
 * sample, or its only one again, softer. An empty voice, a file that can't be
 * read, or no kit at all gets a synthesized stand-in.
 */
export async function loadPadSounds(
  kit: LedKitSounds | null = getLedDisplay().sounds,
): Promise<PadSound[]> {
  const ctx = getSharedAudioContext();
  return Promise.all(
    Array.from({ length: PAD_ROWS }, async (_, row): Promise<PadSound> => {
      const voice = Math.floor(row / 2) + 1;
      const isSecond = row % 2 === 1;
      const from = kit?.voices[voice - 1];
      const sample = from?.samples[isSecond ? 1 : 0] ?? from?.samples[0];
      const gain = isSecond && (from?.samples.length ?? 0) < 2 ? 0.5 : 1;
      const buffer =
        kit && sample && (await tryLoad(kit.kitName, voice, sample));
      if (buffer) {
        const { gainDb } = sample;
        return { buffer, gain, gainDb, voice, volume: from?.volume ?? 100 };
      }
      return {
        buffer: standInSound(ctx, voice, isSecond),
        gain: 0.6,
        gainDb: 0,
        voice,
        volume: 100,
      };
    }),
  );
}

/** Play a pad at `startAt` (performance.now() ms), or now */
export function playPad(sound: PadSound, startAt?: number): void {
  const { buffer, gain, gainDb, voice, volume } = sound;
  const ctx = getSharedAudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  playWithoutSlot({ buffer, ctx, gainDb }, voice, volume, { gain, startAt });
}

/** A kick, snare, hat or blip, the second of each pair pitched up */
function standInSound(
  ctx: BaseAudioContext,
  voice: number,
  isSecond: boolean,
): AudioBuffer {
  const seconds = [0.28, 0.16, 0.05, 0.12][voice - 1];
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const pitch = isSecond ? 1.35 : 1;
  let phase = 0;
  let lastNoise = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const envelope = Math.pow(1 - t, 3);
    const noise = Math.random() * 2 - 1; // NOSONAR - audio noise, not security
    const kick = voice === 1 ? 45 + 90 * Math.pow(1 - t, 4) : 300;
    phase += (kick * pitch * 2 * Math.PI) / ctx.sampleRate;
    if (voice === 1) data[i] = Math.sin(phase) * envelope;
    else if (voice === 2) data[i] = noise * 0.5 * envelope;
    // The difference between neighbors keeps only the high end
    else if (voice === 3) data[i] = (noise - lastNoise) * 0.25 * envelope;
    else data[i] = Math.sign(Math.sin(phase)) * 0.2 * envelope;
    lastNoise = noise;
  }
  return buffer;
}

async function tryLoad(
  kitName: string,
  voiceNumber: number,
  { slot, source }: LedKitSounds["voices"][number]["samples"][number],
): Promise<AudioBuffer | null> {
  try {
    return await loadSampleAudio({
      kitName,
      sampleSource: source,
      slotNumber: slot,
      voiceNumber,
    });
  } catch {
    return null; // it gets a stand-in
  }
}

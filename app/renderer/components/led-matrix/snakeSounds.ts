import { loadEditedAudio } from "../../utils/editedAudio";
import { getSharedAudioContext } from "../../utils/sharedAudioContext";
import { playWithoutSlot } from "../slotSound";
import { getLedDisplay, type LedKitSounds, type LedSample } from "./ledDisplay";

/** What the snake's food plays */
export interface FoodSound {
  buffer: AudioBuffer;
  /** From 0 to 1 */
  gain: number;
  gainDb: number;
  voice: number;
  volume: number;
}

/**
 * The first sample of each voice of the last open kit. An empty voice, a file
 * that can't be read, or no kit at all gets a synthesized stand-in.
 */
export async function loadFoodSounds(
  kit: LedKitSounds | null = getLedDisplay().sounds,
): Promise<FoodSound[]> {
  const ctx = getSharedAudioContext();
  return Promise.all(
    [1, 2, 3, 4].map(async (voice): Promise<FoodSound> => {
      const from = kit?.voices[voice - 1];
      const sample = from?.sample;
      const buffer =
        kit && sample && (await tryLoad(kit.kitName, voice, sample));
      if (buffer) {
        const { gainDb } = sample;
        return { buffer, gain: 1, gainDb, voice, volume: from.volume };
      }
      const standIn = standInSound(ctx, voice);
      return { buffer: standIn, gain: 0.6, gainDb: 0, voice, volume: 100 };
    }),
  );
}

export function playFood(sound: FoodSound): void {
  const { buffer, gain, gainDb, voice, volume } = sound;
  const ctx = getSharedAudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  const isStereo = buffer.numberOfChannels >= 2;
  playWithoutSlot({ buffer, ctx, gainDb, isStereo }, voice, volume, { gain });
}

/** A kick, snare, hat or blip */
function standInSound(ctx: BaseAudioContext, voice: number): AudioBuffer {
  const seconds = [0.28, 0.16, 0.05, 0.12][voice - 1];
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let phase = 0;
  let lastNoise = 0;
  for (let i = 0; i < length; i++) {
    const t = i / length;
    const envelope = Math.pow(1 - t, 3);
    const noise = Math.random() * 2 - 1; // NOSONAR - audio noise, not security
    const kick = voice === 1 ? 45 + 90 * Math.pow(1 - t, 4) : 300;
    phase += (kick * 2 * Math.PI) / ctx.sampleRate;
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
  { edit, slot, source }: LedSample,
): Promise<AudioBuffer | null> {
  try {
    return await loadEditedAudio(
      { kitName, sampleSource: source, slotNumber: slot, voiceNumber },
      edit ?? {},
    );
  } catch {
    return null; // it gets a stand-in
  }
}

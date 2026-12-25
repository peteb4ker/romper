import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LedKitSounds } from "../ledDisplay";

import { loadSampleAudio } from "../../../utils/sampleAudioCache";
import { playWithoutSlot } from "../../slotSound";
import { loadFoodSounds, playFood } from "../snakeSounds";

const ctx = vi.hoisted(() => ({
  createBuffer: (_channels: number, length: number) => {
    const data = new Float32Array(length);
    return { getChannelData: () => data, standIn: true };
  },
  resume: vi.fn(),
  sampleRate: 8000,
  state: "running",
}));
vi.mock("../../../utils/sharedAudioContext", () => ({
  getSharedAudioContext: () => ctx,
}));
vi.mock("../../../utils/sampleAudioCache", () => ({
  loadSampleAudio: vi.fn(),
}));
vi.mock("../../slotSound", () => ({ playWithoutSlot: vi.fn() }));

const sample = (slot: number, gainDb = 0) => ({
  gainDb,
  slot,
  source: `/${slot}.wav`,
});
const kit: LedKitSounds = {
  kitName: "A0",
  voices: [
    { sample: sample(0, -3), volume: 80 },
    { sample: sample(2), volume: 100 },
    { sample: null, volume: 100 },
    { sample: sample(9), volume: 100 },
  ],
};

describe("[UC-37] snake sounds", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(loadSampleAudio).mockImplementation(async ({ slotNumber }) => {
      if (slotNumber === 9) throw new Error("gone");
      return { slotNumber } as unknown as AudioBuffer;
    });
  });

  it("uses each voice's first sample", async () => {
    const sounds = await loadFoodSounds(kit);
    expect(sounds.map((sound) => sound.voice)).toEqual([1, 2, 3, 4]);
    expect(sounds.slice(0, 2)).toMatchObject([
      { buffer: { slotNumber: 0 }, gain: 1, gainDb: -3, volume: 80 },
      { buffer: { slotNumber: 2 }, gain: 1 },
    ]);
  });

  it("stands in for an empty voice, an unreadable file and no kit", async () => {
    const sounds = await loadFoodSounds(kit);
    for (const sound of sounds.slice(2)) {
      expect(sound.buffer).toHaveProperty("standIn");
    }
    for (const { buffer } of await loadFoodSounds(null)) {
      const loudest = Math.max(...buffer.getChannelData(0).map(Math.abs));
      expect(loudest).toBeGreaterThan(0.1);
      expect(loudest).toBeLessThanOrEqual(1);
    }
  });

  it("plays on the sound's voice, at its level", async () => {
    const [kick] = await loadFoodSounds(kit);
    playFood(kick);
    expect(playWithoutSlot).toHaveBeenCalledWith(
      { buffer: kick.buffer, ctx, gainDb: -3, isStereo: false },
      1,
      80,
      { gain: 1 },
    );
  });
});

import type { KitWithRelations } from "@romper/shared/db/schema";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createMockKitWithRelations } from "../../../../tests/factories/kit.factory";
import { createMockSample } from "../../../../tests/factories/sample.factory";
import { createMockVoice } from "../../../../tests/factories/voice.factory";
import { loadSampleAudio } from "../../utils/sampleAudioCache";
import { canPreviewKit, startKitPreview } from "../kitPreview";
import { getLedDisplay, resetLedDisplay } from "../led-matrix/ledDisplay";
import { playWithoutSlot } from "../slotSound";

const ctx = vi.hoisted(() => ({
  createBuffer: (channels: number, length: number, sampleRate: number) => {
    const data = new Float32Array(length);
    return { getChannelData: () => data, length, sampleRate };
  },
  resume: vi.fn().mockResolvedValue(undefined),
  state: "running",
}));
vi.mock("../../utils/sharedAudioContext", () => ({
  getSharedAudioContext: () => ctx,
}));
vi.mock("../../utils/sampleAudioCache", () => ({
  clearSampleAudioCache: vi.fn(),
  loadSampleAudio: vi.fn(),
}));
vi.mock("../slotSound", () => ({ playWithoutSlot: vi.fn() }));

const worker = {
  onmessage: null as ((e: MessageEvent) => void) | null,
  postMessage: vi.fn(),
  terminate: vi.fn(),
};
globalThis.Worker = vi.fn().mockImplementation(function () {
  return worker;
});

const off = () => new Array<number>(16).fill(0);
const on = (...steps: number[]) =>
  off().map((_, step) => (steps.includes(step) ? 127 : 0));

const sample = (voice: number, slot: number) =>
  createMockSample({
    filename: `${voice}_${slot}.wav`,
    gain_db: -3,
    slot_number: slot,
    source_path: `/${voice}_${slot}.wav`,
    voice_number: voice,
    wav_channels: 1,
  });

/** Two samples on voice 1, one on voice 2, and a kick on step 1 */
function kitWith(overrides: Partial<KitWithRelations> = {}): KitWithRelations {
  return createMockKitWithRelations({
    alias: "Boom",
    samples: [sample(1, 0), sample(1, 1), sample(2, 0)],
    step_pattern: [on(0), off(), off(), off()],
    voices: [1, 2, 3, 4].map((voice_number) =>
      createMockVoice({ voice_number, voice_volume: 80 }),
    ),
    ...overrides,
  });
}

/** A step from the clock, due now */
function tick(currentStep: number, cycleCount = 0) {
  worker.onmessage?.({
    data: {
      payload: {
        at: performance.timeOrigin + performance.now(),
        currentStep,
        cycleCount,
      },
      type: "STEP",
    },
  } as MessageEvent);
}

describe("[UC-30] Kit preview", () => {
  let stop: () => void = () => {};
  const onFailed = vi.fn();

  const preview = async (kit: KitWithRelations) => {
    stop = startKitPreview(kit, { onFailed });
    await vi.advanceTimersByTimeAsync(60);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetLedDisplay();
    vi.mocked(loadSampleAudio).mockImplementation(
      async ({ slotNumber, voiceNumber }) =>
        ({
          numberOfChannels: 1,
          slotNumber,
          voiceNumber,
        }) as unknown as AudioBuffer,
    );
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it("[UC-38] plays a sample as it's tuned", async () => {
    vi.mocked(loadSampleAudio).mockResolvedValue({
      duration: 1,
      getChannelData: () => new Float32Array(4410),
      length: 4410,
      numberOfChannels: 1,
      sampleRate: 44100,
    } as unknown as AudioBuffer);
    await preview(
      kitWith({ samples: [{ ...sample(1, 0), tune_cents: 1200 }] }),
    );
    tick(0);
    expect(JSON.stringify(vi.mocked(playWithoutSlot).mock.calls[0])).toContain(
      '"sampleRate":88200',
    );
  });

  describe("canPreviewKit", () => {
    it("needs a step on a voice with a sample", () => {
      expect(canPreviewKit(kitWith())).toBe(true);
      expect(canPreviewKit(kitWith({ step_pattern: null }))).toBe(false);
      expect(
        canPreviewKit(kitWith({ step_pattern: [off(), off(), off(), off()] })),
      ).toBe(false);
      // Voice 3 is empty
      expect(
        canPreviewKit(kitWith({ step_pattern: [off(), off(), on(0), off()] })),
      ).toBe(false);
      expect(canPreviewKit(kitWith({ samples: [] }))).toBe(false);
    });

    it("counts sequence B only if the order plays it", () => {
      const onlyB = {
        step_pattern: [off(), off(), off(), off()],
        step_pattern_b: [on(3), off(), off(), off()],
      };
      expect(canPreviewKit(kitWith(onlyB))).toBe(false);
      expect(canPreviewKit(kitWith({ ...onlyB, sequence_order: "AAAB" }))).toBe(
        true,
      );
    });

    it("leaves out the silent half of a stereo pair", () => {
      const voices = [1, 2, 3, 4].map((voice_number) =>
        createMockVoice({ stereo_mode: voice_number === 1, voice_number }),
      );
      const step_pattern = [off(), on(0), off(), off()];
      expect(canPreviewKit(kitWith({ step_pattern, voices }))).toBe(false);
    });
  });

  it("plays the beat at the voice's level and the sample's gain", async () => {
    await preview(kitWith({ bpm: 100 }));

    expect(playWithoutSlot).toHaveBeenCalledTimes(1);
    expect(playWithoutSlot).toHaveBeenCalledWith(
      expect.objectContaining({
        buffer: expect.objectContaining({ slotNumber: 0, voiceNumber: 1 }),
        gainDb: -3,
      }),
      1,
      80,
      { startAt: expect.any(Number) },
    );
    expect(worker.postMessage).toHaveBeenCalledWith({
      payload: expect.objectContaining({ stepDuration: 150 }),
      type: "START",
    });
    tick(0, 1);
    expect(playWithoutSlot).toHaveBeenCalledTimes(2);
  });

  it("plays a stereo sample in stereo only on a linked voice (#569)", async () => {
    vi.mocked(loadSampleAudio).mockResolvedValue({
      numberOfChannels: 2,
    } as AudioBuffer);
    const samples = [{ ...sample(1, 0), wav_channels: 2 }];
    const voices = (linked: boolean) =>
      [1, 2, 3, 4].map((voice_number) =>
        createMockVoice({
          stereo_choice: linked ? "stereo" : "mono",
          stereo_mode: linked && voice_number === 1,
          voice_number,
        }),
      );

    for (const isStereo of [true, false]) {
      await preview(kitWith({ samples, voices: voices(isStereo) }));
      expect(playWithoutSlot).toHaveBeenLastCalledWith(
        expect.objectContaining({ isStereo }),
        1,
        expect.any(Number),
        expect.anything(),
      );
      stop();
    }
  });

  it("loads only the samples the beat can play", async () => {
    await preview(kitWith());
    expect(loadSampleAudio).toHaveBeenCalledTimes(1);
    stop();

    vi.mocked(loadSampleAudio).mockClear();
    const voices = [1, 2, 3, 4].map((voice_number) =>
      createMockVoice({ sample_mode: "round-robin", voice_number }),
    );
    await preview(kitWith({ voices }));
    expect(loadSampleAudio).toHaveBeenCalledTimes(2);
  });

  it("shows the kit and its beat on the LED matrix until it stops", async () => {
    await preview(
      kitWith({
        sequence_order: "ABAB",
        // Voice 3 has no sample, so its steps don't light
        step_pattern: [on(0), off(), on(1), off()],
        step_pattern_b: [on(5), off(), off(), off()],
      }),
    );
    expect(getLedDisplay().kit).toMatchObject({ name: "A0", title: "Boom" });
    expect(getLedDisplay().beat).toMatchObject({
      kitName: "A0",
      playing: true,
      step: 0,
      steps: [on(0), off(), off(), off()],
    });

    tick(5, 1);
    expect(getLedDisplay().beat).toMatchObject({
      step: 5,
      steps: [on(5), off(), off(), off()],
    });

    stop();
    expect(getLedDisplay().kit).toBeNull();
    expect(getLedDisplay().beat?.playing).toBe(false);
    expect(worker.terminate).toHaveBeenCalled();
  });

  it("plays without a sample that can't be loaded, and says if none can", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(loadSampleAudio).mockImplementation(async ({ voiceNumber }) => {
      if (voiceNumber === 1) throw new Error("gone");
      return { numberOfChannels: 1 } as AudioBuffer;
    });
    await preview(kitWith({ step_pattern: [on(0), on(0), off(), off()] }));
    expect(onFailed).not.toHaveBeenCalled();
    expect(vi.mocked(playWithoutSlot).mock.calls.map((c) => c[1])).toEqual([2]);
    stop();

    await preview(kitWith());
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
  });

  it("plays nothing if it's stopped while the samples load", async () => {
    startKitPreview(kitWith(), { onFailed })();
    await vi.advanceTimersByTimeAsync(60);
    expect(playWithoutSlot).not.toHaveBeenCalled();
    expect(worker.postMessage).not.toHaveBeenCalled();
    expect(getLedDisplay().beat).toBeNull();
  });
});

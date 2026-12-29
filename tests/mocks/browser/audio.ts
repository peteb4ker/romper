import { vi } from "vitest";

/**
 * Mock Web Audio API for tests that need audio context
 */
export const createAudioContextMock = (
  overrides: Record<string, unknown> = {},
) => ({
  close: vi.fn(() => Promise.resolve(undefined)),
  createAnalyser: vi.fn(() => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    fftSize: 2048,
    frequencyBinCount: 1024,
    getByteFrequencyData: vi.fn(),
    getFloatFrequencyData: vi.fn(),
  })),
  createBuffer: vi.fn(
    (numberOfChannels: number, length: number, sampleRate: number) => {
      const channels = Array.from(
        { length: numberOfChannels },
        () => new Float32Array(length),
      );
      return {
        duration: length / sampleRate,
        getChannelData: (channel: number) => channels[channel],
        length,
        numberOfChannels,
        sampleRate,
      };
    },
  ),
  // Audio context methods
  createBufferSource: vi.fn(() => ({
    addEventListener: vi.fn(),
    buffer: null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    removeEventListener: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  })),
  createGain: vi.fn(() => ({
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: { value: 1 },
  })),

  currentTime: 0,

  decodeAudioData: vi.fn(() =>
    Promise.resolve({
      getChannelData: vi.fn(() => new Float32Array(1024)),
      length: 1024,
      numberOfChannels: 2,
      sampleRate: 44100,
    }),
  ),

  destination: {},

  listener: {},

  resume: vi.fn(() => Promise.resolve(undefined)),

  sampleRate: 44100,
  // Audio context state
  state: "running",
  suspend: vi.fn(() => Promise.resolve(undefined)),

  ...overrides,
});

/**
 * Mock HTMLAudioElement for basic audio playback tests
 */
export const createHTMLAudioElementMock = (
  overrides: Record<string, unknown> = {},
) => ({
  // Event handling
  addEventListener: vi.fn(),
  canPlayType: vi.fn(() => "probably"),
  currentTime: 0,
  dispatchEvent: vi.fn(),
  duration: 0,
  ended: false,
  load: vi.fn(),
  muted: false,

  pause: vi.fn(),
  paused: true,
  // Audio element methods
  play: vi.fn(() => Promise.resolve(undefined)),
  readyState: 4, // HAVE_ENOUGH_DATA

  removeEventListener: vi.fn(),
  // Audio element properties
  src: "",
  volume: 1,

  ...overrides,
});

/**
 * Sets up Web Audio API mocks globally
 */
export const setupAudioMocks = () => {
  // Mock AudioContext. The implementations are functions, not arrows, so
  // `new AudioContext()` works; the object they return becomes the instance
  globalThis.AudioContext = vi.fn(function () {
    return createAudioContextMock();
  }) as unknown as typeof AudioContext;
  (
    globalThis as unknown as { webkitAudioContext: unknown }
  ).webkitAudioContext = globalThis.AudioContext;

  // Mock HTMLAudioElement
  globalThis.Audio = vi.fn(function () {
    return createHTMLAudioElementMock();
  }) as unknown as typeof Audio;

  // Mock MediaDevices for audio input tests
  Object.defineProperty(globalThis.navigator, "mediaDevices", {
    value: {
      enumerateDevices: vi.fn(() =>
        Promise.resolve([
          {
            deviceId: "default",
            kind: "audioinput",
            label: "Default Microphone",
          },
        ]),
      ),
      getUserMedia: vi.fn(() =>
        Promise.resolve({
          addEventListener: vi.fn(),
          addTrack: vi.fn(),
          getTracks: () => [
            {
              addEventListener: vi.fn(),
              kind: "audio",
              removeEventListener: vi.fn(),
              stop: vi.fn(),
            },
          ],
          removeEventListener: vi.fn(),
          removeTrack: vi.fn(),
        }),
      ),
    },
    writable: true,
  });
};

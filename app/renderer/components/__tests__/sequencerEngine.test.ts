import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createSequencerEngine, type EngineState } from "../sequencerEngine";

const STEP = 125;

interface Played {
  at: number;
  gain?: number;
  slot: number;
  stopped: boolean;
  voice: number;
}

/** A pattern with voice 1's steps at these velocities */
function pattern(steps: Record<number, number>): number[][] {
  return Array.from({ length: 4 }, (_, v) =>
    Array.from({ length: 16 }, (__, s) => (v === 0 ? (steps[s] ?? 0) : 0)),
  );
}

describe("[UC-30] sequencerEngine (#900)", () => {
  let played: Played[];
  let heard: number[];
  let state: EngineState;

  const start = (overrides: Partial<EngineState> = {}) => {
    state = { ...state, ...overrides };
    const engine = createSequencerEngine(state, (step) => heard.push(step));
    const update = (change: Partial<EngineState>) => {
      state = { ...state, ...change };
      engine.update(state);
    };
    engine.start(performance.now());
    return { engine, update };
  };
  const live = () => played.filter((p) => !p.stopped);

  beforeEach(() => {
    vi.useFakeTimers({
      now: 0,
      toFake: ["performance", "setTimeout", "clearTimeout"],
    });
    played = [];
    heard = [];
    state = {
      onPlaySample: (voice, slot, _volume, options) => {
        const entry: Played = {
          at: options!.startAt!,
          gain: options!.gain,
          slot,
          stopped: false,
          voice,
        };
        played.push(entry);
        return { stop: () => (entry.stopped = true) };
      },
      sampleModes: {},
      samples: { 1: ["a", "b", "c"] },
      slicerDivision: 16,
      stepDuration: STEP,
      stepPattern: pattern({ 1: 127, 2: 127, 3: 127 }),
      swing: 50,
      voiceMutes: {},
      voiceVolumes: {},
    };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("schedules a step at once but shows it only when it's heard", () => {
    const { engine } = start();
    engine.step(1, 0, 200);
    expect(live().map((p) => p.at)).toEqual([200]);
    expect(heard).toEqual([0]);
    vi.advanceTimersByTime(200);
    expect(heard).toEqual([0, 1]);
  });

  it("plays every step that arrives in one burst after a stall", () => {
    const { engine } = start();
    vi.advanceTimersByTime(250);
    for (const s of [1, 2, 3]) engine.step(s, 0, 200 + s * STEP);
    expect(live().map((p) => p.at)).toEqual([325, 450, 575]);
  });

  it("skips a step that's far too late, instead of piling it up", () => {
    const { engine } = start();
    vi.advanceTimersByTime(1000);
    engine.step(1, 0, 1000 - STEP);
    engine.step(2, 0, 1000 - 20);
    expect(live().map((p) => p.at)).toEqual([980]);
  });

  it("takes back scheduled steps on mute, and puts them back on unmute", () => {
    const { engine, update } = start();
    engine.step(1, 0, 100);
    engine.step(2, 0, 225);
    update({ voiceMutes: { 1: true } });
    expect(live()).toEqual([]);
    vi.advanceTimersByTime(150);
    update({ voiceMutes: {} });
    expect(live().map((p) => p.at)).toEqual([225]);
  });

  it("follows an edit to a step already scheduled, in time order", () => {
    const { engine, update } = start({ stepPattern: pattern({ 2: 127 }) });
    engine.step(1, 0, 100);
    engine.step(2, 0, 225);
    update({ stepPattern: pattern({ 1: 84, 2: 127 }) });
    expect(live().map((p) => p.at)).toEqual([100, 225]);
  });

  it("doesn't reschedule for a change that leaves the steps alone", () => {
    const { engine, update } = start();
    engine.step(1, 0, 100);
    update({ voiceVolumes: { 1: 50 } });
    expect(played).toHaveLength(1);
    expect(live()).toHaveLength(1);
  });

  it("keeps the sample a scheduled round-robin step chose", () => {
    const { engine, update } = start({ sampleModes: { 1: "round-robin" } });
    engine.step(1, 0, 100);
    engine.step(2, 0, 225);
    update({ stepPattern: pattern({ 1: 127, 2: 40 }) });
    expect(live().map((p) => p.slot)).toEqual([0, 1]);
  });

  it("delays every second step by the swing", () => {
    const { engine } = start({ swing: 60 });
    engine.step(1, 0, 125);
    engine.step(2, 0, 250);
    expect(live().map((p) => p.at)).toEqual([150, 250]);
  });

  it("plays a step at its strength, and picks the layer by it in Vel mode", () => {
    const { engine } = start({
      sampleModes: { 1: "velocity" },
      stepPattern: pattern({ 1: 40, 2: 84, 3: 127 }),
    });
    for (const s of [1, 2, 3]) engine.step(s, 0, s * STEP);
    expect(live().map((p) => p.slot)).toEqual([0, 1, 2]);
    expect(live().map((p) => p.gain)).toEqual([40 / 127, 84 / 127, undefined]);
  });

  it("forgets what it scheduled when stopped", () => {
    const { engine } = start();
    engine.step(1, 0, 100);
    engine.stop();
    engine.step(2, 0, 225);
    vi.advanceTimersByTime(500);
    expect(heard).toEqual([0]);
    expect(played).toHaveLength(1);
  });
});

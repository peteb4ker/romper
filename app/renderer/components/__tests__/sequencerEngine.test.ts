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

/** Sequences A and B; B is A's steps if it isn't given */
function both(a: number[][], b = a): EngineState["sequences"] {
  return {
    A: { sliceSteps: [], stepPattern: a },
    B: { sliceSteps: [], stepPattern: b },
  };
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
      order: "A",
      sampleModes: {},
      samples: { 1: ["a", "b", "c"] },
      sequences: both(pattern({ 1: 127, 2: 127, 3: 127 })),
      slicerDivision: 16,
      stepDuration: STEP,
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
    const { engine, update } = start({ sequences: both(pattern({ 2: 127 })) });
    engine.step(1, 0, 100);
    engine.step(2, 0, 225);
    update({ sequences: both(pattern({ 1: 84, 2: 127 })) });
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
    update({ sequences: both(pattern({ 1: 127, 2: 40 })) });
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
      sequences: both(pattern({ 1: 40, 2: 84, 3: 127 })),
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

  describe("[UC-31] sequences A and B", () => {
    const A = pattern({ 0: 127 });
    const B = pattern({ 4: 127 });
    /** Play these steps of a bar, on time */
    const bar = (
      engine: ReturnType<typeof start>["engine"],
      cycle: number,
      steps = [0, 4],
    ) => {
      for (const s of steps) {
        const at = (cycle * 16 + s) * STEP;
        vi.advanceTimersByTime(Math.max(0, at - performance.now()));
        engine.step(s, cycle, at);
      }
    };
    const heardIn = (from: number) =>
      live()
        .map((p) => p.at / STEP)
        .filter((s) => s >= from * 16)
        .map((s) => (s % 16 === 0 ? "A" : "B"))
        .join("");

    it.each(["A", "B", "ABAB", "AABB", "AAAB"] as const)(
      "plays %s one bar per letter, over and over",
      (order) => {
        const { engine } = start({ order, sequences: both(A, B) });
        for (let cycle = 0; cycle < 8; cycle++) bar(engine, cycle);
        expect(heardIn(0)).toBe(order.repeat(8 / order.length));
      },
    );

    it("changes order at the next bar line, from its first letter", () => {
      const { engine, update } = start({
        order: "ABAB",
        sequences: both(A, B),
      });
      bar(engine, 0);
      bar(engine, 1, [0]);
      update({ order: "AAAB" });
      // The rest of this bar is still B
      bar(engine, 1, [4]);
      for (let cycle = 2; cycle < 6; cycle++) bar(engine, cycle);
      expect(heardIn(0)).toBe("ABAAAB");
    });

    it("reschedules a bar already scheduled when the order changes", () => {
      const { engine, update } = start({ order: "A", sequences: both(A, B) });
      // Bar 2's first step, scheduled ahead
      engine.step(0, 1, 200);
      expect(live().map((p) => p.at)).toEqual([0, 200]);
      update({ order: "B" });
      expect(live().map((p) => p.at)).toEqual([0]);
    });

    it("says which letter is heard", () => {
      const bars: unknown[] = [];
      const engine = createSequencerEngine(
        { ...state, order: "AAAB", sequences: both(A, B) },
        (_step, { position, sequence }) => bars.push([position, sequence]),
      );
      engine.start(0);
      for (const cycle of [1, 2, 3]) engine.step(0, cycle, 0);
      expect(bars).toEqual([
        [0, "A"],
        [1, "A"],
        [2, "A"],
        [3, "B"],
      ]);
    });

    it("plays each sequence's own slices", () => {
      const sliceAt = (start: number) => [
        [{ length: 24, locked: false, random: false, start }],
      ];
      const starts: (number | undefined)[] = [];
      const { engine } = start({
        onPlaySample: (_v, _s, _volume, options) => {
          starts.push(options?.region?.start);
        },
        order: "ABAB",
        sequences: {
          A: { sliceSteps: sliceAt(0), stepPattern: A },
          B: { sliceSteps: sliceAt(96), stepPattern: A },
        },
        sliceSettings: { 1: { enabled: true } } as never,
      });
      engine.step(0, 1, 0);
      expect(starts).toEqual([0, 4 / 16]);
    });
  });

  describe("[UC-30] trying another sample", () => {
    it("plays the slot being tried, whatever the sample mode says", () => {
      const { engine, update } = start({ sampleModes: { 1: "random" } });
      update({ triedSlots: { 1: 2 } });
      for (const s of [1, 2, 3]) engine.step(s, 0, s * STEP);
      expect(live().map((p) => p.slot)).toEqual([2, 2, 2]);
    });

    it("changes the steps already scheduled, and changes them back", () => {
      const { engine, update } = start();
      engine.step(1, 0, 100);
      engine.step(2, 0, 225);
      update({ triedSlots: { 1: 1 } });
      expect(live().map((p) => [p.at, p.slot])).toEqual([
        [100, 1],
        [225, 1],
      ]);
      engine.step(3, 0, 350);
      update({ triedSlots: {} });
      engine.step(1, 1, 475);
      expect(live().at(-1)?.slot).toBe(0);
    });

    it("ignores an empty slot", () => {
      const { engine } = start({ triedSlots: { 1: 9 } });
      engine.step(1, 0, 100);
      expect(live()[0].slot).toBe(0);
    });
  });

  describe("[UC-18] [UC-30] another kit comes on screen", () => {
    const heldPlayed: number[] = [];
    let loaded: boolean;
    const onto = (kitName: string): Partial<EngineState> => ({
      isSlotLoaded: () => loaded,
      kitName,
      samples: { 1: ["x"] },
      stepDuration: 100,
    });
    const hold = (engine: ReturnType<typeof start>["engine"]) =>
      engine.hold(() => (_voice, _slot, _volume, options) => {
        heldPlayed.push(options!.startAt!);
      });
    beforeEach(() => {
      heldPlayed.length = 0;
      loaded = true;
    });

    it("plays the first kit's steps to the bar line and misses none", () => {
      const all = pattern(
        Object.fromEntries(Array.from({ length: 16 }, (_, s) => [s, 127])),
      );
      const { engine, update } = start({
        kitName: "A0",
        sequences: both(all),
      });
      for (let s = 1; s < 5; s++) engine.step(s, 0, s * STEP);
      hold(engine);
      update(onto("A1"));
      for (let s = 5; s < 16; s++) engine.step(s, 0, s * STEP);
      // Another kit's tempo, for the worker to follow
      expect(engine.step(0, 1, 16 * STEP)).toBe(100);
      expect(engine.step(1, 1, 16 * STEP + 100)).toBeUndefined();

      expect(live()).toHaveLength(5 + 2);
      expect(heldPlayed).toHaveLength(11);
      const times = [...live().map((p) => p.at), ...heldPlayed];
      times.sort((a, b) => a - b);
      expect(times).toEqual([
        ...Array.from({ length: 17 }, (_, s) => s * STEP),
        16 * STEP + 100,
      ]);
    });

    it("waits for the kit's samples, but no more than four bars", () => {
      loaded = false;
      const kits: (string | undefined)[] = [];
      const first = { ...state, kitName: "A0" };
      const engine = createSequencerEngine(first, (_step, bar) =>
        kits.push(bar.kitName),
      );
      engine.start(0);
      hold(engine);
      engine.update({ ...first, ...onto("A1") });
      for (let cycle = 1; cycle <= 5; cycle++) engine.step(0, cycle, 0);
      expect(kits).toEqual(["A0", "A0", "A0", "A0", "A0", "A1"]);
    });

    it("only plays the last of several kits stepped through", () => {
      const kits: (string | undefined)[] = [];
      const first = { ...state, kitName: "A0" };
      const engine = createSequencerEngine(first, (_step, bar) =>
        kits.push(bar.kitName),
      );
      engine.start(0);
      hold(engine);
      engine.update({ ...first, ...onto("A1") });
      hold(engine);
      engine.update({ ...first, ...onto("A2") });
      engine.step(1, 0, 0);
      engine.step(0, 1, 0);
      expect(kits).toEqual(["A0", "A0", "A2"]);
    });

    it("starts the next kit's play order from its first letter", () => {
      const bars: (null | number)[] = [];
      const first = { ...state, kitName: "A0", order: "AAAB" as const };
      const engine = createSequencerEngine(first, (_step, bar) =>
        bars.push(bar.position),
      );
      engine.start(0);
      engine.step(0, 1, 0);
      engine.update({ ...first, ...onto("A1") });
      engine.step(0, 2, 0);
      engine.step(0, 3, 0);
      expect(bars).toEqual([0, 1, 0, 1]);
    });

    it("plays the kit on screen when stopped and started again", () => {
      const { engine, update } = start({ kitName: "A0" });
      hold(engine);
      update(onto("A1"));
      engine.stop();
      engine.start(0);
      engine.step(1, 0, 50);
      expect(live().map((p) => p.at)).toEqual([50]);
      expect(heldPlayed).toEqual([]);
    });
  });
});

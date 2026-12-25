import { describe, expect, it } from "vitest";

import { resample } from "../resample";

const SECONDS = 0.2;

/** Level in dB of what's left in `signal` once the tone at `hz` is taken out */
function residueDb(signal: Float32Array, hz: number, rate: number): number {
  const { cos, sin } = tonePart(signal, hz, rate);
  return rmsDb(
    signal.map((v, i) => {
      const angle = (2 * Math.PI * hz * i) / rate;
      return v - cos * Math.cos(angle) - sin * Math.sin(angle);
    }),
  );
}

/** Level relative to a full-scale sine */
function rmsDb(signal: Float32Array): number {
  const power = signal.reduce((sum, v) => sum + v * v, 0) / signal.length;
  return 10 * Math.log10(2 * power + 1e-20);
}

/** Least-squares fit of a tone at `hz` */
function tonePart(signal: Float32Array, hz: number, rate: number) {
  let [cc, cs, ss, vc, vs] = [0, 0, 0, 0, 0];
  signal.forEach((v, i) => {
    const angle = (2 * Math.PI * hz * i) / rate;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    cc += c * c;
    cs += c * s;
    ss += s * s;
    vc += v * c;
    vs += v * s;
  });
  const det = cc * ss - cs * cs;
  return { cos: (vc * ss - vs * cs) / det, sin: (vs * cc - vc * cs) / det };
}

/** Resample a full-scale tone, leaving out the ends, where it starts and stops */
function toneThrough(hz: number, from: number, to = 44100): Float32Array {
  const input = Float32Array.from({ length: from * SECONDS }, (_, i) =>
    Math.sin((2 * Math.PI * hz * i) / from),
  );
  const [output] = resample([input], from, to);
  return output.slice(output.length * 0.1, output.length * 0.9);
}

describe("[UC-34] [Q-04] resample", () => {
  // 47,999 Hz shares no factor with 44.1 kHz, so its weights aren't cached
  const downFrom = [47999, 48000, 88200, 96000, 192000];

  it.each(downFrom)(
    "removes what 44.1 kHz can't hold from a %i Hz sweep",
    (rate) => {
      for (let hz = 22100; hz < rate / 2; hz += 1370) {
        expect(rmsDb(toneThrough(hz, rate)), `${hz} Hz`).toBeLessThan(-85);
      }
    },
  );

  it.each([...downFrom, 32000, 22050, 11025, 8000])(
    "keeps the audible part of a %i Hz sweep clean and at its level",
    (rate) => {
      const limit = Math.min(rate, 44100) / 2;
      // The top of what the filter passes is the last of these
      for (const part of [0.002, 0.1, 0.25, 0.4, 0.55, 0.7, 0.8, 0.88]) {
        const hz = limit * part;
        const output = toneThrough(hz, rate);
        const { cos, sin } = tonePart(output, hz, 44100);
        expect(Math.hypot(cos, sin), `${hz} Hz level`).toBeCloseTo(1, 3);
        expect(residueDb(output, hz, 44100), `${hz} Hz`).toBeLessThan(-85);
      }
    },
  );

  it("keeps the timing: a click stays where it was", () => {
    const input = new Float32Array(9600);
    input[4800] = 1; // 50 ms at 96 kHz
    const [output] = resample([input], 96000, 44100);
    expect(output).toHaveLength(4410);
    expect(output.indexOf(Math.max(...output))).toBe(2205);
  });

  it("keeps a steady level steady", () => {
    const [output] = resample([new Float32Array(4800).fill(0.5)], 48000, 44100);
    for (const v of output.slice(200, -200)) expect(v).toBeCloseTo(0.5, 6);
  });

  it("resamples each channel by itself", () => {
    const tone = Float32Array.from({ length: 480 }, (_, i) => Math.sin(i / 9));
    const silence = new Float32Array(480);
    const [left, right] = resample([tone, silence], 48000, 44100);
    expect(left).toEqual(resample([tone], 48000, 44100)[0]);
    expect(right.every((v) => v === 0)).toBe(true);
  });

  it("treats values that aren't finite as silence, without changing the input", () => {
    const clean = new Float32Array(480).fill(0.25);
    clean[100] = 0;
    clean[200] = 0;
    const broken = clean.slice();
    broken[100] = Number.NaN;
    broken[200] = Infinity;
    expect(resample([broken], 48000, 44100)).toEqual(
      resample([clean], 48000, 44100),
    );
    expect(broken[100]).toBeNaN();
  });

  it("handles files shorter than the filter, and empty ones", () => {
    expect(resample([new Float32Array(3)], 48000, 44100)[0]).toHaveLength(2);
    expect(resample([new Float32Array(0)], 48000, 44100)[0]).toHaveLength(0);
  });

  it("gives the same result every time", () => {
    const noise = Float32Array.from({ length: 4800 }, (_, i) =>
      Math.sin(i * i),
    );
    expect(resample([noise], 48000, 44100)).toEqual(
      resample([noise], 48000, 44100),
    );
  });
});

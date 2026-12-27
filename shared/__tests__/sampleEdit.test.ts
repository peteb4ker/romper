import { describe, expect, it } from "vitest";

import {
  applyTrim,
  centsToKey,
  columnsOfEdit,
  editOfSample,
  isEdited,
  keptFrames,
  NO_SAMPLE_EDIT,
  noteNameOf,
  originalNote,
  type SampleEdit,
  sampleEditError,
  tunedRate,
} from "../sampleEdit";

const edit = (over: Partial<SampleEdit>): SampleEdit => ({
  ...NO_SAMPLE_EDIT,
  ...over,
});

describe("[UC-38] tuning to a key", () => {
  it.each<[string, number, "A" | "C" | "F♯", number]>([
    ["already there", 60, "C", 0],
    ["a tone above C", 62, "C", -200],
    ["a semitone below C", 59, "C", 100],
    ["a flat low kick", 33.4, "C", 260],
    ["up to A", 43, "A", 200],
    ["down to F sharp", 31.5, "F♯", -150],
  ])("%s", (_name, midi, key, cents) => {
    expect(centsToKey(midi, key)).toBe(cents);
  });

  it("never moves a sample more than half an octave, and lands on the key", () => {
    for (let midi = 20; midi < 90; midi += 0.37) {
      const cents = centsToKey(midi, "D");
      expect(Math.abs(cents)).toBeLessThanOrEqual(600);
      expect(noteNameOf(midi + cents / 100)).toBe("D");
    }
  });

  it("knows a tuned sample's own note from its key and cents", () => {
    const tuneCents = centsToKey(41.3, "C");
    const note = originalNote(edit({ tuneCents, tuneKey: "C" }))!;
    expect(noteNameOf(note)).toBe("F");
    expect(centsToKey(note, "D")).toBe(centsToKey(41.3, "D"));
    expect(originalNote(edit({ tuneCents }))).toBeNull();
  });

  it("names a note without its octave", () => {
    expect([0, 11.6, 42, 69, -1].map(noteNameOf)).toEqual([
      "C",
      "C",
      "F♯",
      "A",
      "B",
    ]);
  });

  it("plays an octave up at twice the rate, within a cent elsewhere", () => {
    expect(tunedRate(44100, 0)).toBe(44100);
    expect(tunedRate(44101, 0)).toBe(44101);
    expect(tunedRate(44100, 1200)).toBe(88200);
    expect(tunedRate(44100, -1200)).toBe(22050);
    for (let cents = -1200; cents <= 1200; cents += 37) {
      const heard = 1200 * Math.log2(tunedRate(44100, cents) / 44100);
      expect(Math.abs(heard - cents)).toBeLessThan(1);
    }
  });
});

describe("[UC-38] trimming", () => {
  const ones = (n: number) => new Float32Array(n).fill(1);

  it("gives back the same audio when nothing is cut", () => {
    const channels = [ones(1000)];
    expect(applyTrim(channels, NO_SAMPLE_EDIT, 44100)).toBe(channels);
  });

  it("keeps the frames between the ends, fading only a cut end", () => {
    const source = [ones(1000), ones(1000)];
    const [left, right] = applyTrim(
      source,
      edit({ trimEndFrames: 600 }),
      44100,
    );
    expect([left.length, right.length]).toEqual([600, 600]);
    expect(left[0]).toBe(1);
    expect(left[300]).toBe(1);
    expect(left[599]).toBe(0);

    const [late] = applyTrim(source, edit({ trimStartFrames: 100 }), 44100);
    expect(late).toHaveLength(900);
    expect(late[0]).toBe(0);
    expect(late[899]).toBe(1);
    // The audio it was given isn't changed
    expect(source[0].every((v) => v === 1)).toBe(true);
  });

  it("fits a file that has got shorter since", () => {
    const kept = edit({ trimEndFrames: 900, trimStartFrames: 200 });
    expect(keptFrames(kept, 1000)).toEqual({ end: 900, start: 200 });
    expect(keptFrames(kept, 500)).toEqual({ end: 500, start: 200 });
    expect(keptFrames(kept, 150)).toEqual({ end: 150, start: 0 });
  });
});

describe("[UC-38] an edit's columns", () => {
  it("come back as they went in", () => {
    const tuned = edit({ trimStartFrames: 12, tuneCents: -150, tuneKey: "F♯" });
    expect(editOfSample(columnsOfEdit(tuned))).toEqual(tuned);
    expect(editOfSample({})).toEqual(NO_SAMPLE_EDIT);
    expect(editOfSample({ tune_key: "H" }).tuneKey).toBeNull();
  });

  it("say whether the sound changes", () => {
    expect(isEdited(null)).toBe(false);
    expect(isEdited(NO_SAMPLE_EDIT)).toBe(false);
    // Already in key: a label, not a change
    expect(isEdited(edit({ tuneKey: "C" }))).toBe(false);
    expect(isEdited(edit({ trimStartFrames: 0 }))).toBe(false);
    expect(isEdited(edit({ trimStartFrames: 1 }))).toBe(true);
    expect(isEdited(edit({ trimEndFrames: 10 }))).toBe(true);
    expect(isEdited(edit({ tuneCents: 10 }))).toBe(true);
  });

  it.each<[unknown, RegExp]>([
    [null, /missing/],
    [{}, /must end after/],
    [edit({ trimStartFrames: -1 }), /must end after/],
    [edit({ trimStartFrames: 1.5 }), /must end after/],
    [edit({ trimEndFrames: 5, trimStartFrames: 5 }), /must end after/],
    [edit({ trimEndFrames: 0 }), /must end after/],
    [edit({ tuneCents: 1201 }), /whole number of cents/],
    [edit({ tuneCents: 0.5 }), /whole number of cents/],
    [edit({ tuneCents: Number.NaN }), /whole number of cents/],
    [{ ...NO_SAMPLE_EDIT, tuneKey: "H" }, /isn't a note/],
  ])("refuses %j", (value, message) => {
    expect(sampleEditError(value)).toMatch(message);
  });

  it("accepts none, and one at its limits", () => {
    expect(sampleEditError(NO_SAMPLE_EDIT)).toBeNull();
    expect(
      sampleEditError(
        edit({ trimEndFrames: 5, trimStartFrames: 4, tuneCents: -1200 }),
      ),
    ).toBeNull();
  });
});

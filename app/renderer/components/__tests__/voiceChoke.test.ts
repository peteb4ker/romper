import { describe, expect, it, vi } from "vitest";

import { claimVoice, silenceAllVoices, soundingCount } from "../voiceChoke";

describe("[UC-29] voiceChoke", () => {
  it("stops the voice's other sounds when one starts, at its start time", () => {
    const first = vi.fn();
    const second = vi.fn();
    const releaseFirst = claimVoice(11, first);

    claimVoice(11, second, 1234);

    expect(first).toHaveBeenCalledWith(1234);
    expect(second).not.toHaveBeenCalled();
    expect(soundingCount(11)).toBe(1);
    releaseFirst(); // releasing a choked sound is harmless
    expect(soundingCount(11)).toBe(1);
  });

  it("leaves other voices alone", () => {
    const onVoice12 = vi.fn();
    claimVoice(12, onVoice12);

    claimVoice(13, vi.fn());

    expect(onVoice12).not.toHaveBeenCalled();
  });

  it("forgets a sound once released", () => {
    const ended = vi.fn();
    const release = claimVoice(14, ended);
    release();

    claimVoice(14, vi.fn());

    expect(ended).not.toHaveBeenCalled();
  });
});

describe("[UC-30] silenceAllVoices (#908)", () => {
  it("stops every voice now, including a sound due to be choked later", () => {
    const choked = vi.fn();
    const scheduled = vi.fn();
    const otherVoice = vi.fn();
    claimVoice(21, choked);
    claimVoice(21, scheduled, 5000);
    claimVoice(22, otherVoice);

    silenceAllVoices();

    expect(choked.mock.calls).toEqual([[5000], []]);
    expect(scheduled.mock.calls).toEqual([[]]);
    expect(otherVoice.mock.calls).toEqual([[]]);
    expect(soundingCount(21)).toBe(0);

    silenceAllVoices();
    expect(scheduled).toHaveBeenCalledTimes(1);
  });

  it("leaves a sound that's over alone", () => {
    const ended = vi.fn();
    const release = claimVoice(23, ended);
    claimVoice(23, vi.fn(), 5000);
    release();

    silenceAllVoices();

    expect(ended).toHaveBeenCalledTimes(1); // the choke only
  });
});

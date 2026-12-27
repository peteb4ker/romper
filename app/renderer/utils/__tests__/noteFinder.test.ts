import { NO_SAMPLE_EDIT } from "@romper/shared/sampleEdit";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NoteRequest, NoteResult } from "../noteWorker";

const workers: FakeWorker[] = [];

class FakeWorker {
  onerror?: (event: { message: string }) => void;
  onmessage?: (event: { data: NoteResult }) => void;
  postMessage = vi.fn<(request: NoteRequest) => void>();
  constructor() {
    workers.push(this);
  }
}

vi.mock("../noteWorker?worker&inline", () => ({ default: FakeWorker }));

const buffer = (frames = 44100) => {
  const data = new Float32Array(frames);
  return {
    getChannelData: () => data,
    length: frames,
    numberOfChannels: 1,
    sampleRate: 44100,
  } as unknown as AudioBuffer;
};
const ctx = {
  createBuffer: (_: number, frames: number) => buffer(frames),
} as unknown as BaseAudioContext;

describe("[UC-38] asking the note worker", () => {
  let findNote: (typeof import("../noteFinder"))["findNote"];

  beforeEach(async () => {
    workers.length = 0;
    vi.resetModules();
    ({ findNote } = await import("../noteFinder"));
  });

  it("gives each sample its own answer, from one worker", async () => {
    const kick = findNote(ctx, buffer(), NO_SAMPLE_EDIT);
    const hat = findNote(ctx, buffer(), NO_SAMPLE_EDIT);
    const [worker] = workers;
    const [first, second] = worker.postMessage.mock.calls.map(([r]) => r.id);
    worker.onmessage?.({ data: { id: second, note: null } });
    worker.onmessage?.({ data: { id: first, note: 33.2 } });
    expect(await kick).toBe(33.2);
    expect(await hat).toBeNull();
    expect(workers).toHaveLength(1);
  });

  it("asks once for a sample, tuned or not, and again once it's trimmed", () => {
    const kick = buffer();
    void findNote(ctx, kick, NO_SAMPLE_EDIT);
    void findNote(ctx, kick, { ...NO_SAMPLE_EDIT, tuneCents: 300 });
    expect(workers[0].postMessage).toHaveBeenCalledTimes(1);
    void findNote(ctx, kick, { ...NO_SAMPLE_EDIT, trimEndFrames: 22050 });
    expect(workers[0].postMessage).toHaveBeenCalledTimes(2);
    expect(workers[0].postMessage.mock.calls[1][0].audio).toHaveLength(22050);
  });

  it("sends only the start of a long loop", () => {
    void findNote(ctx, buffer(44100 * 60), NO_SAMPLE_EDIT);
    expect(workers[0].postMessage.mock.calls[0][0].audio.length).toBeLessThan(
      44100 * 2,
    );
  });

  it("[Q-01] finds no note, rather than waiting forever, if the worker breaks", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const note = findNote(ctx, buffer(), NO_SAMPLE_EDIT);
    workers[0].onerror?.({ message: "boom" });
    expect(await note).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

// @vitest-environment node
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import { Worker } from "node:worker_threads";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ConversionRequest } from "../conversionWorkerClient";
import type { ConvertedWav, WavConversion } from "../wavConversion";

vi.mock("node:fs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs")>()),
  existsSync: vi.fn(),
}));
vi.mock("node:worker_threads", () => ({ Worker: vi.fn() }));
vi.mock("../wavConversion", () => ({ convertSample: vi.fn() }));

class FakeThread extends EventEmitter {
  postMessage = vi.fn<(r: ConversionRequest, transfer: unknown[]) => void>();
  terminate = vi.fn(async () => 0);
}

const to: WavConversion = { bitDepth: 16, channels: 1, sampleRate: 44100 };
const converted: ConvertedWav = { bytes: new Uint8Array(4), frames: 2 };

describe("[UC-34] converting in a worker", () => {
  let threads: FakeThread[];
  let client: typeof import("../conversionWorkerClient");
  let convertSample: typeof import("../wavConversion").convertSample;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    threads = [];
    vi.mocked(Worker).mockImplementation(function () {
      const thread = new FakeThread();
      threads.push(thread);
      return thread as unknown as Worker;
    });
    vi.mocked(fs.existsSync).mockReturnValue(true);
    client = await import("../conversionWorkerClient");
    ({ convertSample } = await import("../wavConversion"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  const request = (thread: FakeThread, call: number) =>
    thread.postMessage.mock.calls[call][0];

  it("sends files to one worker, and gives each its own answer", async () => {
    const first = client.convertInBackground(Buffer.from("a"), to);
    const second = client.convertInBackground(Buffer.from("b"), to);
    const [thread] = threads;
    const other = { ...converted, frames: 9 };

    thread.emit("message", { converted: other, id: request(thread, 1).id });
    thread.emit("message", { converted, id: request(thread, 0).id });

    await expect(first).resolves.toBe(converted);
    await expect(second).resolves.toBe(other);
    expect(threads).toHaveLength(1);
    expect(convertSample).not.toHaveBeenCalled();
  });

  it("hands over a file's memory, but copies one that shares it", () => {
    const own = Buffer.from(new ArrayBuffer(8));
    const shared = Buffer.from(new ArrayBuffer(8), 2, 4);

    void client.convertInBackground(own, to);
    void client.convertInBackground(shared, to);

    const { calls } = threads[0].postMessage.mock;
    expect(calls[0][1]).toEqual([own.buffer]);
    expect(calls[1][1]).toEqual([]);
  });

  it("fails only the file the worker couldn't convert", async () => {
    const conversion = client.convertInBackground(Buffer.from("a"), to);
    const [thread] = threads;

    thread.emit("message", {
      error: "No fmt chunk",
      id: request(thread, 0).id,
    });

    await expect(conversion).rejects.toThrow("No fmt chunk");
    void client.convertInBackground(Buffer.from("b"), to);
    expect(threads).toHaveLength(1);
  });

  it("fails what a crashed worker had, and starts another for the next", async () => {
    const conversion = client.convertInBackground(Buffer.from("a"), to);
    threads[0].emit("error", new Error("out of memory"));
    threads[0].emit("exit", 1);

    await expect(conversion).rejects.toThrow("out of memory");
    void client.convertInBackground(Buffer.from("b"), to);
    expect(threads).toHaveLength(2);
  });

  it("stops a worker that has had nothing to do, but not a busy one", async () => {
    const first = client.convertInBackground(Buffer.from("a"), to);
    const [thread] = threads;
    thread.emit("message", { converted, id: request(thread, 0).id });
    await first;

    const second = client.convertInBackground(Buffer.from("b"), to);
    vi.advanceTimersByTime(client.WORKER_IDLE_MS * 2);
    expect(thread.terminate).not.toHaveBeenCalled();

    thread.emit("message", { converted, id: request(thread, 1).id });
    await second;
    vi.advanceTimersByTime(client.WORKER_IDLE_MS);
    expect(thread.terminate).toHaveBeenCalledTimes(1);
  });

  it("converts here when run from source, where there's no worker file", async () => {
    vi.mocked(fs.existsSync).mockReturnValue(false);
    vi.resetModules();
    client = await import("../conversionWorkerClient");
    ({ convertSample } = await import("../wavConversion"));
    vi.mocked(convertSample).mockResolvedValue(converted);

    await expect(
      client.convertInBackground(Buffer.from("a"), to),
    ).resolves.toBe(converted);
    expect(Worker).not.toHaveBeenCalled();
  });
});

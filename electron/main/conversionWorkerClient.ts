import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

import {
  type ConvertedWav,
  convertSample,
  type WavConversion,
} from "./wavConversion.js";

/** What the worker answers: the converted file, or why it couldn't */
export type ConversionReply =
  | { converted: ConvertedWav; error?: undefined; id: number }
  | { error: string; id: number };

export interface ConversionRequest {
  id: number;
  input: Uint8Array;
  to: WavConversion;
}

/** How long the worker waits for another file before it stops */
export const WORKER_IDLE_MS = 10_000;

interface PendingConversion {
  reject: (error: Error) => void;
  resolve: (converted: ConvertedWav) => void;
}

interface RunningWorker {
  idleTimer?: ReturnType<typeof setTimeout>;
  pending: Map<number, PendingConversion>;
  thread: Worker;
}

// Not new URL(file, import.meta.url), which Vite takes for an asset to inline
const WORKER_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "conversionWorker.js",
);
// Looked for once, as the app starts, not during a write
const hasWorkerFile = fs.existsSync(WORKER_FILE);

let running: null | RunningWorker = null;
let lastId = 0;

/**
 * Convert a sample file in a worker thread, so the main process keeps handling
 * the window, IPC and Cancel meanwhile. One worker converts one file at a
 * time, and stops once it has had nothing to do for WORKER_IDLE_MS. If it
 * crashes, the conversions it had fail and the next one starts another.
 *
 * The worker is a file of the built app. Run from source, as in the unit and
 * integration tests, there is none, and the file is converted here.
 *
 * `input` may be handed to the worker rather than copied, so it can't be
 * used afterwards.
 */
export async function convertInBackground(
  input: Buffer,
  to: WavConversion,
): Promise<ConvertedWav> {
  const worker = running ?? startWorker();
  if (!worker) return convertSample(input, to);

  clearTimeout(worker.idleTimer);
  const id = ++lastId;
  return new Promise((resolve, reject) => {
    worker.pending.set(id, { reject, resolve });
    const { buffer } = input;
    // A buffer that shares its memory with others has to be copied
    const ownsMemory =
      buffer instanceof ArrayBuffer && buffer.byteLength === input.byteLength;
    worker.thread.postMessage(
      { id, input, to } satisfies ConversionRequest,
      ownsMemory ? [buffer] : [],
    );
  });
}

function startWorker(): null | RunningWorker {
  if (!hasWorkerFile) return null;

  const worker: RunningWorker = {
    pending: new Map(),
    thread: new Worker(WORKER_FILE),
  };
  const stopped = (error: Error) => {
    if (running === worker) running = null;
    clearTimeout(worker.idleTimer);
    for (const { reject } of worker.pending.values()) reject(error);
    worker.pending.clear();
  };
  worker.thread.on("message", (reply: ConversionReply) => {
    const conversion = worker.pending.get(reply.id);
    worker.pending.delete(reply.id);
    if (reply.error === undefined) conversion?.resolve(reply.converted);
    else conversion?.reject(new Error(reply.error));
    if (worker.pending.size === 0) {
      worker.idleTimer = setTimeout(() => {
        if (running === worker) running = null;
        void worker.thread.terminate();
      }, WORKER_IDLE_MS);
      worker.idleTimer.unref?.();
    }
  });
  worker.thread.on("error", stopped);
  worker.thread.on("exit", (code) =>
    stopped(new Error(`The conversion worker stopped (exit code ${code})`)),
  );
  running = worker;
  return worker;
}

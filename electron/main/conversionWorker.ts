import { parentPort } from "node:worker_threads";

import type {
  ConversionReply,
  ConversionRequest,
} from "./conversionWorkerClient.js";

import { convertWav } from "./wavConversion.js";

/**
 * The worker thread that converts samples (`convertInBackground`). It's
 * built as its own file beside the main bundle (vite.main.config.ts).
 */
parentPort?.on("message", ({ id, input, to }: ConversionRequest) => {
  try {
    const converted = convertWav(
      Buffer.from(input.buffer, input.byteOffset, input.byteLength),
      to,
    );
    reply({ converted, id }, [converted.bytes.buffer]);
  } catch (error) {
    reply({
      error: error instanceof Error ? error.message : String(error),
      id,
    });
  }
});

function reply(message: ConversionReply, transfer?: ArrayBuffer[]): void {
  parentPort?.postMessage(message, transfer);
}

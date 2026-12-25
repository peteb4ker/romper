import { parentPort } from "node:worker_threads";

import type {
  ConversionReply,
  ConversionRequest,
} from "./conversionWorkerClient.js";

import { convertSample } from "./wavConversion.js";

/**
 * The worker thread that converts samples (`convertInBackground`). It's
 * built as its own file beside the main bundle (vite.main.config.ts).
 */
parentPort?.on("message", (request: ConversionRequest) => void answer(request));

async function answer({ id, input, to }: ConversionRequest): Promise<void> {
  try {
    const converted = await convertSample(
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
}

function reply(message: ConversionReply, transfer?: ArrayBuffer[]): void {
  parentPort?.postMessage(message, transfer);
}

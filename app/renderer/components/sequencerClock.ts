/**
 * The clock of the step sequencer and the kit preview: a worker, so a busy
 * main thread doesn't hold it up (#900). It posts each step ahead of when
 * it's due.
 */

import { NUM_STEPS } from "./hooks/shared/stepPatternConstants";
import { LOOKAHEAD_MS } from "./sequencerEngine";

/** Where the clock is, posted `lookahead` before it's due */
export interface ClockStep {
  /** When the step is due (performance.now() ms) */
  at: number;
  cycle: number;
  step: number;
}

// Inline source, to avoid MIME type issues
const WORKER_SOURCE = `
  let isPlaying = false;
  let currentStep = 0;
  let cycleCount = 0;
  let numSteps = 16;
  let timer = null;
  let stepDuration = 125; // Default, will be overridden by START message
  let startTime = 0;
  let ticks = 0;
  let lookahead = 0; // each step is posted this long before it's due
  let lastTarget = 0; // ideal time of the last step (the clock's phase)

  // Drift-free clock: each step is timed from the start, not from the
  // previous timer firing, and carries its ideal (absolute) time. A tempo
  // change re-bases the clock on the last step's ideal time.
  function scheduleNext() {
    const target = startTime + (ticks + 1) * stepDuration;
    timer = setTimeout(() => {
      if (!isPlaying) return;
      lastTarget = target;
      ticks++;
      const prevStep = currentStep;
      currentStep = (currentStep + 1) % numSteps;
      if (prevStep === numSteps - 1 && currentStep === 0) {
        cycleCount++;
      }
      self.postMessage({
        payload: { at: performance.timeOrigin + target, currentStep, cycleCount },
        type: "STEP",
      });
      scheduleNext();
    }, Math.max(0, target - lookahead - performance.now()));
  }

  self.onmessage = function (e) {
    if (!e.data || typeof e.data !== "object") {
      return;
    }

    const { payload = {}, type } = e.data;

    if (type === "START") {
      isPlaying = true;
      numSteps = payload.numSteps ?? 16;
      stepDuration = payload.stepDuration ?? 125;
      if (timer) clearTimeout(timer);
      lookahead = payload.lookahead ?? 0;
      startTime =
        payload.at === undefined
          ? performance.now()
          : payload.at - performance.timeOrigin;
      lastTarget = startTime;
      ticks = 0;
      scheduleNext();
    } else if (type === "SET_TEMPO") {
      // Keep the step, the cycle and the phase: the step in progress now
      // ends one new step length after it began. If that is already past
      // (a much faster tempo), it ends now, not in a burst of catch-up.
      stepDuration = payload.stepDuration ?? stepDuration;
      if (isPlaying) {
        if (timer) clearTimeout(timer);
        startTime = Math.max(lastTarget, performance.now() - stepDuration);
        ticks = 0;
        scheduleNext();
      }
    } else if (type === "STOP") {
      isPlaying = false;
      if (timer) clearTimeout(timer);
      timer = null;
      currentStep = 0;
      cycleCount = 0;
      self.postMessage({ payload: { currentStep, cycleCount }, type: "STEP" });
    } else if (type === "SET_STEP") {
      currentStep = payload.currentStep ?? 0;
    }
  };
`;

/** Start the clock's worker; it waits for a START message */
export function createClockWorker(onStep: (step: ClockStep) => void): {
  terminate: () => void;
  worker: Worker;
} {
  const url = URL.createObjectURL(
    new Blob([WORKER_SOURCE], { type: "application/javascript" }),
  );
  const worker = new Worker(url);
  worker.onmessage = (e: MessageEvent) => {
    if (e.data.type !== "STEP") return;
    const { at, currentStep, cycleCount: cycle = 0 } = e.data.payload;
    onStep({
      at:
        typeof at === "number"
          ? at - performance.timeOrigin
          : performance.now(),
      cycle,
      step: currentStep,
    });
  };
  return {
    terminate: () => {
      worker.terminate();
      URL.revokeObjectURL(url);
    },
    worker,
  };
}

/** Run the clock from step 1, which is due at `at` (performance.now() ms) */
export function startClock(
  worker: Worker,
  at: number,
  stepDuration: number,
): void {
  worker.postMessage({
    payload: {
      at: performance.timeOrigin + at,
      lookahead: LOOKAHEAD_MS,
      numSteps: NUM_STEPS,
      stepDuration,
    },
    type: "START",
  });
}

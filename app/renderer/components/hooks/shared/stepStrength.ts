import { KIT_SWING_MIN } from "@romper/shared/kitSettingLimits";

/**
 * Step strength and swing. A step's value in `step_pattern` is a MIDI
 * velocity: 0 is off, and the sequencer sets one of three strengths.
 */
export type StepStrength = "hard" | "normal" | "soft";

export const STRENGTH_VELOCITY: Record<StepStrength, number> = {
  hard: 127,
  normal: 84,
  soft: 40,
};

export const STEP_STRENGTHS: StepStrength[] = ["soft", "normal", "hard"];

export const STRENGTH_LABELS: Record<StepStrength, string> = {
  hard: "Hard",
  normal: "Normal",
  soft: "Soft",
};

const MAX_VELOCITY = 127;

/** The next strength when you cycle a step: normal, hard, soft, normal */
export function nextStrength(velocity: number): StepStrength {
  if (velocity <= 0) return "normal";
  const cycle: Record<StepStrength, StepStrength> = {
    hard: "soft",
    normal: "hard",
    soft: "normal",
  };
  return cycle[strengthOf(velocity)];
}

/**
 * The layer a voice's samples play at a velocity: the first at the lowest,
 * as the Rample manual describes velocity control of layers. An even split
 * is Romper's choice; the module's exact split is unverified on hardware.
 */
export function slotForVelocity(velocity: number, slots: number): number {
  const slot = Math.floor((velocity / (MAX_VELOCITY + 1)) * slots);
  return Math.min(Math.max(slot, 0), Math.max(slots - 1, 0));
}

/** The strength a velocity reads as: the nearest one */
export function strengthOf(velocity: number): StepStrength {
  if (velocity < 62) return "soft";
  return velocity < 106 ? "normal" : "hard";
}

/**
 * How much later than the straight grid a step plays. Swing moves the
 * second sixteenth of each pair to `swing` percent of the pair.
 */
export function swingDelay(
  step: number,
  swing: number,
  stepDuration: number,
): number {
  if (step % 2 === 0) return 0;
  return ((swing - KIT_SWING_MIN) / 50) * stepDuration;
}

/** Amplitude for a velocity: a hard step plays at the voice's full level */
export function velocityGain(velocity: number): number {
  return Math.min(Math.max(velocity, 0), MAX_VELOCITY) / MAX_VELOCITY;
}

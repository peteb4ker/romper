/**
 * Sample rate conversion with a Kaiser-windowed sinc filter.
 *
 * Each output sample is a weighted sum of the input samples around its
 * position. The weights are a low-pass filter, so going down in rate removes
 * what the new rate can't hold instead of folding it back as aliasing, and
 * going up adds no images above the old rate's limit.
 *
 * The same input always gives the same output (nothing is random, dither
 * included), which is what lets a write leave an unchanged file alone.
 */

/**
 * Zero crossings of the sinc on each side of its centre. More make the
 * filter steeper and the conversion slower.
 */
const ZERO_CROSSINGS = 48;

/** How far down the filter takes what it removes: under 16-bit's own noise */
const STOPBAND_DB = 90;
const KAISER_BETA = 0.1102 * (STOPBAND_DB - 8.7);

/**
 * The filter's -6 dB point, as a fraction of the lower rate's limit: half
 * the width of its slope (Kaiser's estimate) below it, so the filter is
 * fully down by the limit. For 44.1 kHz it passes everything up to about
 * 19.5 kHz.
 */
const CUTOFF =
  1 / (1 + (STOPBAND_DB - 7.95) / (2.285 * 4 * Math.PI * ZERO_CROSSINGS));

/** Kernel table steps per zero crossing; between steps it's interpolated */
const TABLE_STEPS = 4096;

/** The most weights kept at once. 48 and 96 kHz need a fraction of this. */
const MAX_CACHED_WEIGHTS = 4_000_000;

let kernelTable: Float64Array | null = null;

/** The filter's weights for one pair of rates */
interface Filter {
  /** Input samples used on each side of an output sample */
  reach: number;
  /**
   * Weights for an output sample `phase / phases` of the way from one input
   * sample to the next, for the input samples from `reach - 1` before the
   * first of those to `reach` after it. Only valid until the next call.
   */
  weightsAt: (phase: number) => Float64Array;
}

/**
 * Resample every channel to `outputRate`. The first output sample lines up
 * with the first input sample, and the length is rounded down. Beyond its
 * ends the input counts as silence, and so does a value that isn't a finite
 * number, which would otherwise spread to its neighbours.
 *
 * A sample at full scale can come out slightly over it, because the peak of
 * the wave can lie between two input samples; encoding clips that.
 */
export function resample(
  channelData: Float32Array[],
  inputRate: number,
  outputRate: number,
): Float32Array[] {
  // The positions repeat: output sample i is at input position i * step / phases
  const divisor = greatestCommonDivisor(inputRate, outputRate);
  const phases = outputRate / divisor;
  const step = inputRate / divisor;

  const inputFrames = channelData[0].length;
  const outputFrames = Math.floor((inputFrames * outputRate) / inputRate);
  const input = channelData.map(silenceNonFinite);
  const output = channelData.map(() => new Float32Array(outputFrames));
  const { reach, weightsAt } = createFilter(phases, step);

  for (let i = 0; i < outputFrames; i++) {
    const position = i * step;
    const phase = position % phases;
    const start = (position - phase) / phases - reach + 1;
    const weights = weightsAt(phase);
    const from = Math.max(0, -start);
    const to = Math.min(weights.length, inputFrames - start);
    for (let channel = 0; channel < input.length; channel++) {
      const samples = input[channel];
      let sum = 0;
      for (let k = from; k < to; k++) sum += samples[start + k] * weights[k];
      output[channel][i] = sum;
    }
  }
  return output;
}

/** The modified Bessel function I0, which shapes the Kaiser window */
function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  let k = 1;
  while (term > sum * 1e-16) {
    term *= (x / (2 * k)) ** 2;
    sum += term;
    k++;
  }
  return sum;
}

function createFilter(phases: number, step: number): Filter {
  const table = (kernelTable ??= createKernelTable());
  // Going down in rate, the kernel is stretched to cut off at the new limit
  const crossingsPerSample = CUTOFF * Math.min(1, phases / step);
  const reach = Math.ceil(ZERO_CROSSINGS / crossingsPerSample);

  const fill = (weights: Float64Array, phase: number) => {
    let sum = 0;
    for (let k = 0; k < weights.length; k++) {
      const distance = Math.abs(k - reach + 1 - phase / phases);
      const at = distance * crossingsPerSample * TABLE_STEPS;
      const index = Math.floor(at);
      const weight =
        index < table.length - 1
          ? table[index] + (table[index + 1] - table[index]) * (at - index)
          : 0;
      weights[k] = weight;
      sum += weight;
    }
    // Exactly unity gain, so a steady level stays steady
    for (let k = 0; k < weights.length; k++) weights[k] /= sum;
    return weights;
  };

  // The common rates have few phases. An odd one such as 44,101 Hz has too
  // many to keep, so its weights are worked out for each output sample.
  if (phases * 2 * reach > MAX_CACHED_WEIGHTS) {
    const weights = new Float64Array(2 * reach);
    return { reach, weightsAt: (phase) => fill(weights, phase) };
  }
  const cache: Float64Array[] = [];
  return {
    reach,
    weightsAt: (phase) =>
      (cache[phase] ??= fill(new Float64Array(2 * reach), phase)),
  };
}

/** Half of the windowed sinc, from its centre to its last zero crossing */
function createKernelTable(): Float64Array {
  const table = new Float64Array(ZERO_CROSSINGS * TABLE_STEPS + 1);
  table[0] = 1;
  for (let i = 1; i < table.length; i++) {
    const x = i / TABLE_STEPS;
    const window =
      besselI0(KAISER_BETA * Math.sqrt(1 - (x / ZERO_CROSSINGS) ** 2)) /
      besselI0(KAISER_BETA);
    table[i] = (Math.sin(Math.PI * x) / (Math.PI * x)) * window;
  }
  return table;
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

/** The same samples, copied only if some of them have to be replaced */
function silenceNonFinite(samples: Float32Array): Float32Array {
  return samples.every(Number.isFinite)
    ? samples
    : samples.map((value) => (Number.isFinite(value) ? value : 0));
}

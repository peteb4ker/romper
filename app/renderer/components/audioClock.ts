/**
 * Maps the interface's clock (performance.now(), ms) to an audio context's
 * clock (seconds), for sounds scheduled ahead (#900).
 *
 * One offset per context, measured once and then followed slowly. A fresh
 * measurement per sound would add jitter: `currentTime` can advance in
 * steps of 10 ms or more. The output's latency isn't part of it, so a slow
 * output (Bluetooth) delays every sound alike and takes nothing from the
 * time a sound is scheduled ahead.
 */

/** A bigger difference isn't drift: the context stopped for a while */
const RESYNC_SECONDS = 0.05;
/** How much of the difference each call takes up */
const FOLLOW = 0.002;

const offsets = new WeakMap<BaseAudioContext, number>();

/** The context time of a performance.now() time: now if unset or past. */
export function toContextTime(ctx: BaseAudioContext, at?: number): number {
  if (at == null) return ctx.currentTime;
  const measured = ctx.currentTime - performance.now() / 1000;
  const held = offsets.get(ctx);
  const offset =
    held === undefined || Math.abs(measured - held) > RESYNC_SECONDS
      ? measured
      : held + (measured - held) * FOLLOW;
  offsets.set(ctx, offset);
  return Math.max(ctx.currentTime, at / 1000 + offset);
}

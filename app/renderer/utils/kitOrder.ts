/**
 * One running number for everything that says what a kit holds: a read, when
 * it's sent, and a kit an edit returned, when it arrives. The higher number
 * is the newer kit.
 *
 * An edit's kit may be shown later than it arrived: slice and level saves
 * hold theirs until a burst of saves ends. By then a newer kit may be on
 * screen, so what counts is when the kit arrived, not when it's shown.
 */
let last = 0;
const arrivals = new WeakMap<object, number>();

/** When a kit an edit returned arrived; undefined if it wasn't noted */
export function kitArrival(kit: object): number | undefined {
  return arrivals.get(kit);
}

/** The next number: newer than every kit so far */
export function nextKitOrder(): number {
  return ++last;
}

/** Note that what a save returned, a kit or nothing, has just arrived */
export function noteKitArrival(data: unknown): void {
  if (typeof data === "object" && data !== null) {
    arrivals.set(data, nextKitOrder());
  }
}

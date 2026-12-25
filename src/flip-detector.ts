import type { Axes, Reading } from "./motion";
import { add, afterTurn, angleBetween, length, scale } from "./vector";

/**
 * Every limit the flip check uses. The rotation rate at rest comes from recorded traces. The
 * others were chosen on synthetic traces and still need tuning on real ones.
 */
const limits = {
  /** The resting start: flat and still for this long. */
  restMs: 500,
  /**
   * Degrees between gravity and the line through the screen. The first reading within this shows
   * which sign means screen up, because the person has just tapped the screen.
   */
  screenSideDegrees: 60,
  /** Degrees between gravity and screen up for the phone to count as flat. */
  restTiltDegrees: 20,
  /**
   * Degrees per second. Turning faster than this is not still. A hand trembles and a table doesn't:
   * the recorded table stays under 0.45, and the recorded hand passes 1.3 in every half second.
   */
  restRotationRate: 0.8,
  /** m/s² away from the average since the phone went still. Further than this is not still. */
  restAccelerationChange: 0.6,
  /** Degrees turned from the resting start. At least this many is upside down. */
  upsideDownDegrees: 140,
  /** Degrees turned from the resting start. At most this many is screen up again. */
  screenUpDegrees: 45,
  /** How long a person has for the flip, from picking the phone up. */
  flipMs: 15_000,
  /**
   * A result waits until the person can see the screen. It has turned at most this many degrees from
   * the resting start, so it doesn't face the floor, and it turns slower than this many a second.
   */
  seenDegrees: 105,
  seenRotationRate: 30,
  /** From then on, how long the pass is held back. */
  passPauseMs: 1500,
  /** How long acceleration is smoothed over. Longer hides more of a shake but lags a fast flip. */
  smoothingMs: 50,
};

/** `flipped` and `too late` are decided, but the person hasn't been told. */
export type FlipProgress =
  | "waiting for rest"
  | "watching"
  | "upside down"
  | "flipped"
  | "too late"
  | "passed"
  | "failed";

/**
 * Gravity's direction with the screen up, or nothing while the phone is tilted too far to tell. Only
 * the first answer in an attempt means screen up.
 */
export function screenSide(acceleration: Axes): Axes | undefined {
  const side = { x: 0, y: 0, z: Math.sign(acceleration.z) };
  return angleBetween(acceleration, side) <= limits.screenSideDegrees ? side : undefined;
}

export interface FlipReport {
  progress: FlipProgress;
  /** The share of the time for the flip that is left: 1 at rest, then down to 0. */
  timeLeft: number;
}

/** Follows one attempt. Give it readings in order, and each call reports the progress so far. */
export function createFlipDetector(): (reading: Reading) => FlipReport {
  let progress: FlipProgress = "waiting for rest";
  let previous: Reading | undefined;
  /** The readings since the phone was last flat and still. */
  let still: { since: number; sum: Axes; count: number } | undefined;
  /** Gravity's direction with the screen up. Browsers disagree on the sign. */
  let screenUp: Axes | undefined;
  /** Gravity during the resting start. Turns are measured from it. */
  let rest: Axes | undefined;
  /** When the phone was last in its resting start. After that it has been picked up. */
  let restedAt = 0;
  /** When the person could first see the screen after the flip. */
  let seenAt: number | undefined;

  // Two views of where gravity points now. Both have to agree that the phone turned over, because a
  // hard shake can point acceleration the wrong way without turning the phone.
  let felt: Axes = { x: 0, y: 0, z: 0 }; // From acceleration, smoothed.
  let carried = felt; // From the resting start, moved only by rotation rate.

  /** Gravity's direction once the phone has been flat, screen up and still for long enough. */
  function resting({ time, acceleration, rotationRate }: Reading): Axes | undefined {
    screenUp ??= screenSide(acceleration);

    const moved =
      !still ||
      length(rotationRate) > limits.restRotationRate ||
      length(add(acceleration, scale(still.sum, -1 / still.count))) > limits.restAccelerationChange;
    if (moved) {
      still = { since: time, sum: acceleration, count: 1 };
      return undefined;
    }
    still = { since: still!.since, sum: add(still!.sum, acceleration), count: still!.count + 1 };
    if (time - still.since < limits.restMs || !screenUp) return undefined;
    if (angleBetween(still.sum, screenUp) > limits.restTiltDegrees) return undefined;
    return scale(still.sum, 1 / still.count);
  }

  const timeLeft = ({ time }: Reading) => (rest ? Math.max(0, 1 - (time - restedAt) / limits.flipMs) : 1);

  function follow(reading: Reading): FlipProgress {
    if (progress === "passed" || progress === "failed") return progress;
    const last = previous ?? reading;
    previous = reading;
    const elapsed = reading.time - last.time;

    const old = Math.exp(-elapsed / limits.smoothingMs);
    felt = add(scale(felt, old), scale(reading.acceleration, 1 - old));
    // Degrees turned since the last reading, at the average of the two rates.
    carried = afterTurn(carried, scale(add(last.rotationRate, reading.rotationRate), elapsed / 2000));

    if (progress === "flipped" || progress === "too late") {
      const seen =
        angleBetween(felt, rest!) <= limits.seenDegrees && length(reading.rotationRate) < limits.seenRotationRate;
      if (!seen) return progress;
      if (progress === "too late") return "failed";
      seenAt ??= reading.time;
      return reading.time - seenAt >= limits.passPauseMs ? "passed" : progress;
    }

    if (rest) {
      const turns = [angleBetween(felt, rest), angleBetween(carried, rest)];
      if (progress === "watching" && Math.min(...turns) >= limits.upsideDownDegrees) {
        progress = "upside down";
      } else if (progress === "upside down" && Math.max(...turns) <= limits.screenUpDegrees) {
        return "flipped";
      }
    }

    // Lying screen up again without a pass is a new resting start. It also clears any error that
    // built up in `carried`.
    const now = resting(reading);
    if (now) {
      rest = now;
      restedAt = reading.time;
      carried = now;
      progress = "watching";
    } else if (rest && timeLeft(reading) === 0) {
      progress = "too late";
    }
    return progress;
  }

  return (reading) => {
    progress = follow(reading);
    return { progress, timeLeft: timeLeft(reading) };
  };
}

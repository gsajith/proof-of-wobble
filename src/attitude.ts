import { clamp } from "./ease";
import { limits, screenSide } from "./flip-detector";
import type { Axes, Reading } from "./motion";
import { add, afterTurn, angleBetween, cross, dot, length, scale } from "./vector";

const GRAVITY = 9.81;
/** Gravity corrects what the rotation rate adds up to over about this long. */
const GRAVITY_MS = 400;
/** Nothing senses which way the phone points on the table, so that drifts back to straight. */
const HEADING_MS = 3000;

/** How the phone is held: two directions of the world on the phone's axes, and whether it is held. */
export interface Attitude {
  /** The screen faces +z, and the phone's top is +y. */
  up: Axes;
  /** Away from the person, along the table. At a right angle to `up`. */
  ahead: Axes;
  /** Not lying still. */
  held: boolean;
}

export const LYING: Attitude = { up: { x: 0, y: 0, z: 1 }, ahead: { x: 0, y: 1, z: 0 }, held: false };

const unit = (a: Axes) => scale(a, 1 / (length(a) || 1));
/** Two directions at right angles, close to the ones given. */
export const squared = (up: Axes, ahead: Axes) => {
  const top = unit(up);
  return { up: top, ahead: unit(add(ahead, scale(top, -dot(ahead, top)))) };
};

/** Follows how the phone is held from Start on. It lies flat until a reading shows which side is up. */
export function followAttitude(): (reading: Reading) => Attitude {
  let { up, ahead } = LYING;
  let sign: number | undefined;
  let last: Reading | undefined;
  let movedAt = -Infinity;

  return (reading) => {
    const { time, acceleration, rotationRate } = reading;
    const elapsed = last ? clamp(time - last.time, 0, 100) : 0;
    const known = sign !== undefined;
    sign ??= screenSide(acceleration)?.z;
    if (sign === undefined) return LYING;

    const felt = scale(acceleration, sign);
    if (!known) ({ up, ahead } = squared(felt, ahead));
    const turn = scale(add(last?.rotationRate ?? rotationRate, rotationRate), elapsed / 2000);
    [up, ahead] = [afterTurn(up, turn), afterTurn(ahead, turn)];

    // A push looks like gravity from another side, so gravity counts less the more it is off.
    const trust = Math.max(0, 1 - 4 * Math.abs(length(felt) / GRAVITY - 1));
    up = add(up, scale(unit(felt), trust * (1 - Math.exp(-elapsed / GRAVITY_MS))));
    // Only with the screen up. Upside down, straight depends on the edge it was turned over.
    const straight = Math.max(0, up.z) * (1 - Math.exp(-elapsed / HEADING_MS));
    ({ up, ahead } = squared(up, add(ahead, { x: 0, y: straight, z: 0 })));

    const tilted = angleBetween(up, LYING.up) > limits.restTiltDegrees && up.z > 0;
    if (length(rotationRate) > limits.restRotationRate || tilted) movedAt = time;
    last = reading;
    return { up, ahead, held: time - movedAt < limits.restMs };
  };
}

/** The same pose seen from a page that is turned on the phone by `angle`, as in screen.orientation.angle. */
export function onTurnedPage({ up, ahead }: Pick<Attitude, "up" | "ahead">, angle = 0) {
  const turn = (angle * Math.PI) / 180;
  return { up, ahead: add(scale(ahead, Math.cos(turn)), scale(cross(ahead, up), Math.sin(turn))) };
}

/** A point on the phone's axes, in the world: x to the right, y ahead and z up. */
export const inWorld = (point: Axes, { up, ahead }: Pick<Attitude, "up" | "ahead">): Axes => ({
  x: dot(point, cross(ahead, up)),
  y: dot(point, ahead),
  z: dot(point, up),
});

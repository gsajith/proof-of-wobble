import type { Axes } from "./motion";

export const add = (a: Axes, b: Axes): Axes => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const scale = (a: Axes, by: number): Axes => ({ x: a.x * by, y: a.y * by, z: a.z * by });
export const dot = (a: Axes, b: Axes) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Axes, b: Axes): Axes => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const length = (a: Axes) => Math.hypot(a.x, a.y, a.z);

/** Degrees between two directions. */
export const angleBetween = (a: Axes, b: Axes) =>
  (Math.atan2(length(cross(a, b)), dot(a, b)) * 180) / Math.PI;

/**
 * Where a direction fixed in the world, such as gravity, ends up on the phone's axes after the phone
 * turns by `turn`: degrees around each of those axes. Good for the small turn between two readings.
 */
export function afterTurn(direction: Axes, turn: Axes): Axes {
  const degrees = length(turn);
  if (degrees === 0) return direction;
  // The phone turns one way, so the direction turns the other way as the phone sees it.
  const axis = scale(turn, -1 / degrees);
  const angle = (degrees * Math.PI) / 180;
  return add(
    add(scale(direction, Math.cos(angle)), scale(cross(axis, direction), Math.sin(angle))),
    scale(axis, dot(axis, direction) * (1 - Math.cos(angle))),
  );
}

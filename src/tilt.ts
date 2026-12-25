import type { Axes, Reading } from "./motion";
import { clamp, easeInOut } from "./signal-graph";
import { add, afterTurn, length, scale } from "./vector";

const FRONT: Axes = { x: 0, y: 0, z: 1 };
/** Where the phone is held becomes the new middle over about this long. */
const SETTLE_MS = 20_000;
/** Degrees the phone turns for the card to turn about three quarters of the way. */
const LEAN_DEGREES = 25;
/** A hand never turns around one axis alone. Below the first share of the main turn the other one is
 * dropped, and above the second it counts in full. */
const [STRAY, MEANT] = [0.25, 0.6];

/** How far the phone is turned around the screen's axes, from -1 to 1: x points right and y up. */
export interface Lean {
  x: number;
  y: number;
}

/** Follows how the phone tilts from the way it was held at the last `restart`. */
export function followTilt() {
  /** The way the screen faced then, on the phone's axes now. Spinning the phone in its plane keeps it. */
  let front = FRONT;
  let last: Reading | undefined;

  return {
    restart() {
      front = FRONT;
    },
    add(reading: Reading) {
      const elapsed = last ? clamp(reading.time - last.time, 0, 100) : 0;
      const rate = add(last?.rotationRate ?? reading.rotationRate, reading.rotationRate);
      last = reading;
      front = afterTurn(front, scale(rate, elapsed / 2000));
      front = add(front, scale(FRONT, elapsed / SETTLE_MS));
      front = scale(front, 1 / length(front));
    },
    /** `screenAngle` is how far the page is turned on the phone, as in screen.orientation.angle. */
    lean(screenAngle = 0): Lean {
      const sine = Math.hypot(front.x, front.y);
      if (sine < 1e-6) return { x: 0, y: 0 };
      // Both axes share one limit, so that a long turn keeps its direction.
      const far = Math.tanh((Math.atan2(sine, front.z) * 180) / Math.PI / LEAN_DEGREES) / sine;
      const [x, y] = [front.y * far, -front.x * far];
      const angle = (screenAngle * Math.PI) / 180;
      const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      const [across, along] = [x * cos - y * sin, x * sin + y * cos];
      const meant = (part: number, main: number) =>
        part * easeInOut(clamp((Math.abs(part) / (Math.abs(main) || 1e-9) - STRAY) / (MEANT - STRAY), 0, 1));
      return { x: meant(across, along), y: meant(along, across) };
    },
  };
}

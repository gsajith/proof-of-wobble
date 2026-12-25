import type { Axes, Trace } from "./motion";
import { add, afterTurn, cross, scale } from "./vector";

/** One step of a made-up movement. */
interface Step {
  ms: number;
  /** Degrees to turn around each of the phone's axes, speeding up and slowing down smoothly. */
  turn?: Axes;
  /** Meters to rise. Negative puts the phone down. */
  rise?: number;
  /** Shaking: the strongest push in m/s² along each axis, and how far it rocks in degrees. */
  shake?: { push: Axes; rock: Axes };
  /** A phone on the table has no hand wobble. */
  onTable?: boolean;
}

const READING_MS = 1000 / 60;
const GRAVITY = 9.81;
const SHAKES_PER_SECOND = 4;
/** The sensor sits this far from the point the hand turns the phone around, in meters. */
const SENSOR_OFFSET: Axes = { x: 0.02, y: 0.06, z: 0 };
const NONE: Axes = { x: 0, y: 0, z: 0 };
const RADIANS = Math.PI / 180;

/** A small seeded generator (mulberry32), so every run makes the same traces. */
function randomNumbers(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** Works out what an iPhone's sensors would report during the steps. */
function synthesize(steps: Step[]): Trace {
  const random = randomNumbers(1);
  const noise = (size: number): Axes => {
    const one = () => size * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    return { x: one(), y: one(), z: one() };
  };

  const trace: Trace = [];
  let up: Axes = { x: 0, y: 0, z: 1 }; // The world's up on the phone's axes. The screen faces +z.
  let lastRate = NONE;
  let time = 0;
  for (const { ms, turn = NONE, rise = 0, shake, onTable } of steps) {
    const count = Math.round(ms / READING_MS);
    const seconds = ms / 1000;
    for (let i = 0; i < count; i++) {
      const part = (i + 0.5) / count;
      // The minimum-jerk curve, a common model of how a hand moves: its speed and acceleration.
      const speed = (30 * part ** 2 * (1 - part) ** 2) / seconds;
      const push = (60 * part * (1 - part) * (1 - 2 * part)) / seconds ** 2;
      const cycle = 2 * Math.PI * SHAKES_PER_SECOND;
      const swing = cycle * part * seconds;
      const wobble = onTable ? 0 : 8 * Math.sin(2 * Math.PI * 9 * (time / 1000));

      let rate = add(scale(turn, speed), { x: wobble, y: wobble / 2, z: wobble / 3 });
      let acceleration = scale(up, GRAVITY + rise * push);
      if (shake) {
        rate = add(rate, scale(shake.rock, cycle * Math.cos(swing)));
        acceleration = add(acceleration, scale(shake.push, Math.sin(swing)));
      }
      // Turning flings the sensor around the hand.
      const spin = scale(rate, RADIANS);
      const spinChange = scale(add(rate, scale(lastRate, -1)), (RADIANS * 1000) / READING_MS);
      acceleration = add(acceleration, cross(spinChange, SENSOR_OFFSET));
      acceleration = add(acceleration, cross(spin, cross(spin, SENSOR_OFFSET)));

      trace.push({
        time,
        // iPhones report the opposite sign to the standard: z is about -9.8 with the screen up.
        acceleration: add(scale(acceleration, -1), noise(onTable ? 0.03 : 0.15)),
        rotationRate: add(rate, noise(onTable ? 0.2 : 1)),
      });
      up = afterTurn(up, scale(rate, READING_MS / 1000));
      lastRate = rate;
      time += READING_MS;
    }
  }
  return trace;
}

const lie = (ms: number): Step => ({ ms, onTable: true });
const lift: Step = { ms: 500, rise: 0.25 };
const lower: Step = { ms: 500, rise: -0.25 };
const back = (turn: Axes) => scale(turn, -1);

// The long edge runs along y and the short edge along x. No hand turns exactly around one axis.
const overLongEdge: Axes = { x: 12, y: 176, z: 10 };
const overShortEdge: Axes = { x: -174, y: 15, z: -12 };

/** Picks the phone up, turns it, pauses, turns it back and puts it down. */
const turnAndBack = (turn: Axes, ms: number, pauseMs: number): Step[] => [
  lift,
  { ms, turn },
  { ms: pauseMs },
  { ms, turn: back(turn) },
  lower,
  lie(2000),
];

/** Picks the phone up, turns it over and leaves it on the table for a while. */
const turnedOver = (turn: Axes): Step[] => [lift, { ms: 600, turn }, lower, lie(1500)];

const partialFlip = turnAndBack(scale(overLongEdge, 0.6), 500, 200);

/** A flip, then the open card held still for a while, turned by `turn` and held there. */
const flipThenHold = (turn: Axes) =>
  synthesize([
    lie(1000),
    lift,
    { ms: 600, turn: overLongEdge },
    { ms: 250 },
    { ms: 600, turn: back(overLongEdge) },
    { ms: 5000 },
    { ms: 500, turn },
    { ms: 4000 },
  ]);

export const flips = {
  "long-edge": synthesize([lie(1000), ...turnAndBack(overLongEdge, 600, 250)]),
  "short-edge": synthesize([lie(1000), ...turnAndBack(overShortEdge, 700, 250)]),
  "long-edge-left": synthesize([lie(1000), ...turnAndBack(back(overLongEdge), 600, 250)]),
  "short-edge-back": synthesize([lie(1000), ...turnAndBack(back(overShortEdge), 700, 250)]),
  slow: synthesize([lie(1000), ...turnAndBack(overLongEdge, 4000, 1000)]),
  fast: synthesize([lie(1000), ...turnAndBack(back(overLongEdge), 300, 80)]),
  "put-down-halfway": synthesize([
    lie(1000),
    ...turnedOver(overLongEdge),
    ...turnedOver(back(overLongEdge)),
  ]),
  // Then the phone tilts about in the hand, which the card answers.
  "flip-then-tilt": synthesize([
    lie(1000),
    lift,
    { ms: 600, turn: overLongEdge },
    { ms: 250 },
    { ms: 600, turn: back(overLongEdge) },
    { ms: 4500 },
    { ms: 700, turn: { x: 0, y: -28, z: 0 } },
    { ms: 500 },
    { ms: 1000, turn: { x: 0, y: 56, z: 0 } },
    { ms: 500 },
    { ms: 900, turn: { x: 30, y: -28, z: 0 } },
    { ms: 500 },
    { ms: 1000, turn: { x: -30, y: 0, z: 0 } },
    { ms: 1500 },
  ]),
  "partial-then-full": synthesize([lie(1000), ...partialFlip, ...turnAndBack(overLongEdge, 600, 250)]),
};

/** Flips that end with the phone held tilted, for the card. */
export const tilts = {
  // The hand stops short of level, as to read the screen, and holds it there from then on.
  "flip-then-hold": synthesize([
    lie(1000),
    lift,
    { ms: 600, turn: overLongEdge },
    { ms: 250 },
    { ms: 600, turn: back(add(overLongEdge, { x: 0, y: -30, z: 0 })) },
    { ms: 9000 },
  ]),
  "flip-then-right": flipThenHold({ x: 0, y: 30, z: 0 }),
  "flip-then-left": flipThenHold({ x: 0, y: -30, z: 0 }),
  "flip-then-back": flipThenHold({ x: 30, y: 0, z: 0 }),
  "flip-then-forward": flipThenHold({ x: -30, y: 0, z: 0 }),
};

export const fakes = {
  rest: synthesize([lie(10_000)]),
  lift: synthesize([lie(1000), lift, { ms: 600 }, lower, lie(1000)]),
  partial: synthesize([lie(1000), ...partialFlip]),
  "never-back": synthesize([
    lie(1000),
    lift,
    { ms: 600, turn: overLongEdge },
    { ms: 300 },
    { ms: 400, turn: scale(overLongEdge, -0.5) },
    { ms: 2000 },
  ]),
  shake: synthesize([
    lie(1000),
    lift,
    { ms: 3000, shake: { push: { x: 12, y: 8, z: 45 }, rock: { x: 10, y: 20, z: 5 } } },
    lower,
    lie(1000),
  ]),
  // The phone leaves the table before the resting start is complete, so the first flip doesn't count.
  // The last turn leaves the screen facing the floor.
  "started-too-soon": synthesize([
    lie(300),
    ...turnedOver(overLongEdge),
    ...turnedOver(back(overLongEdge)),
    lift,
    { ms: 600, turn: overLongEdge },
    { ms: 1000 },
  ]),
  // Fails, because the 15 seconds run out.
  "no-flip": synthesize([lie(1000), lift, { ms: 17_000 }]),
  // Fails too, with half turns still on the graph when the time runs out.
  "wobbly-no-flip": synthesize([
    lie(1000),
    lift,
    { ms: 9000 },
    ...[0.6, 0.35, 0.65, 0.4].flatMap((part): Step[] => [
      { ms: 450, turn: scale(overLongEdge, part) },
      { ms: 100 },
      { ms: 450, turn: scale(overLongEdge, -part) },
      { ms: 300 },
    ]),
    { ms: 2300 },
  ]),
  // Held up in front of the person, as to read it.
  upright: synthesize([lie(1000), lift, { ms: 700, turn: { x: 80, y: 0, z: 0 } }, { ms: 14_000 }]),
  "left-upside-down": synthesize([lie(1000), ...turnedOver(overLongEdge), lie(3500)]),
};

import { expect, test } from "vitest";
import type { Axes } from "./motion";
import { followTilt } from "./tilt";

/** Turns the phone by each of `turns` in degrees, half a second at a time, and says how the card leans. */
function leanAfter(turns: Partial<Axes>[], { screenAngle = 0, before = [] as Partial<Axes>[] } = {}) {
  const tilt = followTilt();
  let time = 0;
  const turn = (by: Partial<Axes>) => {
    for (let i = 0; i < 30; i++) {
      const rate = { x: 0, y: 0, z: 0, ...by };
      const rotationRate = { x: rate.x * 2, y: rate.y * 2, z: rate.z * 2 };
      tilt.add({ time: (time += 1000 / 60), acceleration: { x: 0, y: 0, z: -9.8 }, rotationRate });
    }
  };
  before.forEach(turn);
  tilt.restart();
  turns.forEach(turn);
  return tilt.lean(screenAngle);
}

test.each([5, 20, 45, 80, -5, -20, -45, -80])("tilting %d° side to side turns the card around its vertical axis alone", (y) => {
  const lean = leanAfter([{ y }]);
  expect(lean.x).toBeCloseTo(0, 10);
  expect(Math.sign(lean.y)).toBe(Math.sign(y));
  expect(Math.abs(lean.y)).toBeLessThan(1);
});

test.each([5, 20, 45, 80, -5, -20, -45, -80])("tilting %d° back and forward turns it around its horizontal axis alone", (x) => {
  const lean = leanAfter([{ x }]);
  expect(lean.y).toBeCloseTo(0, 10);
  expect(Math.sign(lean.x)).toBe(Math.sign(x));
  expect(Math.abs(lean.x)).toBeLessThan(1);
});

test("a hand's stray turn around the other axis doesn't show, and a real diagonal does", () => {
  expect(leanAfter([{ x: 6, y: 40 }]).x).toBeCloseTo(0, 10);
  const diagonal = leanAfter([{ x: 20, y: 20 }]);
  expect(diagonal.x).toBeCloseTo(diagonal.y, 1);
  expect(diagonal.x).toBeGreaterThan(0.3);
});

test("the tilt counts from how the phone was held at the restart", () => {
  const before = [{ x: 50, y: -30 }];
  expect(leanAfter([], { before })).toEqual({ x: 0, y: 0 });
  expect(leanAfter([{ y: 20 }], { before }).x).toBeCloseTo(0, 10);
});

test("on a page turned sideways, side to side is still side to side", () => {
  // The phone's x axis then points up the page.
  const lean = leanAfter([{ x: 20 }], { screenAngle: 90 });
  expect(lean.x).toBeCloseTo(0, 10);
  expect(Math.abs(lean.y)).toBeGreaterThan(0.3);
});

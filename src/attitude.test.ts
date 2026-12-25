import { expect, test } from "vitest";
import { followAttitude, inWorld, LYING, onTurnedPage } from "./attitude";
import type { Trace } from "./motion";
import { recordedTraces } from "./recorded-traces";
import { fakes, flips } from "./synthetic-traces";

const follow = (trace: Trace) => {
  const attitude = followAttitude();
  return trace.map(attitude);
};
/** Where the phone's right and top edges are while its screen is turned furthest to the floor. */
function upsideDown(trace: Trace) {
  const pose = follow(trace).reduce((a, b) => (b.up.z < a.up.z ? b : a));
  return { up: pose.up.z, right: inWorld({ x: 1, y: 0, z: 0 }, pose).x, top: inWorld({ x: 0, y: 1, z: 0 }, pose).y };
}

test("the phone turns over about the edge the person turned it over", () => {
  const long = upsideDown(flips["long-edge"]);
  expect(long.up).toBeLessThan(-0.95);
  // Left and right change places, and the top stays ahead.
  expect(long.right).toBeLessThan(-0.9);
  expect(long.top).toBeGreaterThan(0.9);

  const short = upsideDown(flips["short-edge"]);
  expect(short.up).toBeLessThan(-0.95);
  expect(short.right).toBeGreaterThan(0.9);
  expect(short.top).toBeLessThan(-0.9);
});

test.each(Object.entries(flips))("after %s the phone is back the way it was", (_, trace) => {
  const { up, ahead } = follow(trace).at(-1)!;
  expect(up.z).toBeGreaterThan(0.95);
  expect(ahead.y).toBeGreaterThan(0.95);
});

test("a phone on a table is not held, and one in a hand is", () => {
  const held = (trace: Trace) => follow(trace).slice(60).filter(({ held }) => held).length / (trace.length - 60);
  expect(held(recordedTraces.table)).toBe(0);
  expect(held(fakes.rest)).toBe(0);
  expect(held(recordedTraces["hand-held-level"])).toBeGreaterThan(0.95);
});

test("a real phone on a table is drawn flat, and one held up stands with its screen to the person", () => {
  const lying = follow(recordedTraces.table);
  for (const { up, ahead } of lying) {
    expect(up.z).toBeGreaterThan(0.999);
    expect(ahead.y).toBeGreaterThan(0.999);
  }
  const pose = follow(fakes.upright).at(-1)!;
  expect(inWorld({ x: 0, y: 1, z: 0 }, pose).z).toBeGreaterThan(0.95);
  expect(inWorld({ x: 0, y: 0, z: 1 }, pose).y).toBeLessThan(-0.95);
});

test("a clock that goes back, as when the sensors follow a trace, leaves the phone screen up", () => {
  const attitude = followAttitude();
  for (const reading of fakes.rest) attitude(reading);
  expect(attitude({ ...fakes.rest[0]!, time: 0 }).up.z).toBeGreaterThan(0.99);
});

test("on a page turned on its side the phone lies on its side", () => {
  // At 90 degrees the phone's right edge is up on the page. At 270 its left edge is.
  for (const [angle, up] of [[0, 0], [90, 1], [270, -1]] as const) {
    expect(inWorld({ x: 1, y: 0, z: 0 }, onTurnedPage(LYING, angle)).y).toBeCloseTo(up);
  }
});

test("a hard shake doesn't turn the phone over", () => {
  expect(upsideDown(fakes.shake).up).toBeGreaterThan(0.5);
});

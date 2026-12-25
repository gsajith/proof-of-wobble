import { expect, test } from "vitest";
import { createFlipDetector } from "./flip-detector";
import type { Trace } from "./motion";
import { recordedTraces } from "./recorded-traces";
import { fakes, flips } from "./synthetic-traces";
import { length, scale } from "./vector";

/** What the detector says at each reading, with the time up after 15 seconds. */
function progressOf(trace: Trace) {
  const detect = createFlipDetector();
  return trace.map((reading) => detect(reading, reading.time - trace[0]!.time >= 15_000));
}
const passes = (trace: Trace) => progressOf(trace).at(-1) === "passed";

const withOppositeSign = (trace: Trace): Trace =>
  trace.map((reading) => ({ ...reading, acceleration: scale(reading.acceleration, -1) }));

test.each(Object.entries(flips))("a flip passes: %s", (_, trace) => {
  expect(passes(trace)).toBe(true);
});

test.each(Object.entries(flips))("a flip passes with gravity's sign reversed: %s", (_, trace) => {
  expect(passes(withOppositeSign(trace))).toBe(true);
});

test.each(Object.entries(fakes))("a fake attempt does not pass: %s", (_, trace) => {
  expect(passes(trace)).toBe(false);
  expect(passes(withOppositeSign(trace))).toBe(false);
});

test("a phone lying on a table is a resting start", () => {
  expect(progressOf(recordedTraces.table).at(-1)).toBe("watching");
});

test("a phone held level in the hand is never a resting start", () => {
  const progress = progressOf(recordedTraces["hand-held-level"]);
  expect(new Set(progress)).toEqual(new Set(["waiting for rest"]));
});

test("rotation rate alone does not pass when gravity never turned", () => {
  const { acceleration } = flips["long-edge"][0]!;
  expect(passes(flips["long-edge"].map((reading) => ({ ...reading, acceleration })))).toBe(false);
});

test("a flip without a resting start does not pass", () => {
  const start = flips["long-edge"].findIndex(({ time }) => time > 1000);
  const end = flips["long-edge"].findLastIndex(({ time }) => time < 3500);
  expect(passes(flips["long-edge"].slice(start, end))).toBe(false);
});

/** The trace's last reading, repeated 20 ms apart until `until`. */
function held(trace: Trace, until: number): Trace {
  const last = trace.at(-1)!;
  const count = Math.floor((until - last.time) / 20);
  return [...trace, ...Array.from({ length: count }, (_, i) => ({ ...last, time: last.time + (i + 1) * 20 }))];
}

test.each(["no-flip", "wobbly-no-flip"] as const)("no flip before the time is up fails: %s", (name) => {
  const trace = fakes[name];
  const failedAt = trace[progressOf(trace).indexOf("failed")]!.time;
  expect(failedAt).toBeGreaterThanOrEqual(15_000);
  // The wobbly one is still turning when the time is up.
  expect(failedAt).toBeLessThan(15_500);
});

test("a flip done before the time is up passes, though the pause outlasts the time", () => {
  const trace = flips["long-edge"];
  const detect = createFlipDetector();
  const done = timeOf(trace, "flipped")!;
  expect(trace.map((reading) => detect(reading, reading.time > done)).at(-1)).toBe("passed");
});

/** The time of the first reading with this progress. */
const timeOf = (trace: Trace, progress: string) => trace[progressOf(trace).indexOf(progress as never)]?.time;

test("a pass is held back for a second after the phone has slowed down, screen up", () => {
  const trace = flips["long-edge"];
  const slowed = trace.find(({ time, rotationRate }) => time > timeOf(trace, "flipped")! && length(rotationRate) < 30)!;
  expect(timeOf(trace, "passed")! - slowed.time).toBeGreaterThanOrEqual(1000);
  expect(timeOf(trace, "passed")! - slowed.time).toBeLessThan(1100);
});

test("a fail waits while the screen faces the floor", () => {
  const upsideDown = fakes["left-upside-down"].slice(0, 200);
  const trace = held(upsideDown, 20_000);
  expect(timeOf(trace, "too late")).toBeGreaterThanOrEqual(15_000);
  expect(timeOf(trace, "failed")).toBeUndefined();

  const up = { acceleration: { x: 0, y: 0, z: -9.81 }, rotationRate: { x: 0, y: 0, z: 0 } };
  const back = Array.from({ length: 50 }, (_, i) => ({ ...up, time: 20_020 + i * 20 }));
  expect(progressOf([...trace, ...back]).at(-1)).toBe("failed");
});

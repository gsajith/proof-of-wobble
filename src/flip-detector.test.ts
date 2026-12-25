import { expect, test } from "vitest";
import { createFlipDetector } from "./flip-detector";
import type { Trace } from "./motion";
import { recordedTraces } from "./recorded-traces";
import { fakes, flips } from "./synthetic-traces";
import { length, scale } from "./vector";

/** What the detector says at each reading. */
const follow = (trace: Trace) => trace.map(createFlipDetector());
const progressOf = (trace: Trace) => follow(trace).map(({ progress }) => progress);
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

test.each(["no-flip", "wobbly-no-flip"] as const)("no flip within 15 seconds of picking the phone up fails: %s", (name) => {
  const trace = fakes[name];
  const failedAt = trace[progressOf(trace).indexOf("failed")]!.time;
  // The trace lifts the phone off the table after one second.
  expect(failedAt).toBeGreaterThan(15_900);
  expect(failedAt).toBeLessThan(16_300);
});

test("a phone that stays on the table never runs out of time", () => {
  const trace = held(fakes.rest, 60_000).map((reading, i) => ({ ...fakes.rest[i % fakes.rest.length]!, time: reading.time }));
  expect(progressOf(trace).at(-1)).toBe("watching");
});

test("the time left runs from the pickup, and is full again after a new resting start", () => {
  const lifted = follow(fakes["no-flip"]);
  const at = (time: number) => lifted[fakes["no-flip"].findIndex((reading) => reading.time >= time)]!.timeLeft;
  // The trace lifts the phone after one second.
  expect(at(900)).toBe(1);
  expect(at(8500)).toBeCloseTo(0.5, 1);
  expect(at(16_500)).toBe(0);

  // Half a flip, then back on the table.
  const partial = follow(fakes.partial).map(({ timeLeft }) => timeLeft);
  expect(Math.min(...partial)).toBeLessThan(0.95);
  expect(partial.at(-1)).toBe(1);
});

/** The time of the first reading with this progress. */
const timeOf = (trace: Trace, progress: string) => trace[progressOf(trace).indexOf(progress as never)]?.time;

test("a pass is held back for 1.5 seconds after the phone has slowed down, screen up", () => {
  const trace = flips["long-edge"];
  const slowed = trace.find(({ time, rotationRate }) => time > timeOf(trace, "flipped")! && length(rotationRate) < 30)!;
  expect(timeOf(trace, "passed")! - slowed.time).toBeGreaterThanOrEqual(1500);
  expect(timeOf(trace, "passed")! - slowed.time).toBeLessThan(1600);
});

test("a fail waits while the screen faces the floor", () => {
  const upsideDown = fakes["left-upside-down"].slice(0, 200);
  const trace = held(upsideDown, 20_000);
  expect(timeOf(trace, "too late")).toBeGreaterThan(15_900);
  expect(timeOf(trace, "failed")).toBeUndefined();

  const up = { acceleration: { x: 0, y: 0, z: -9.81 }, rotationRate: { x: 0, y: 0, z: 0 } };
  const back = Array.from({ length: 50 }, (_, i) => ({ ...up, time: 20_020 + i * 20 }));
  expect(progressOf([...trace, ...back]).at(-1)).toBe("failed");
});

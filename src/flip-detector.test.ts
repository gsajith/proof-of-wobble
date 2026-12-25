import { expect, test } from "vitest";
import { createFlipDetector } from "./flip-detector";
import type { Trace } from "./motion";
import { recordedTraces } from "./recorded-traces";
import { fakes, flips } from "./synthetic-traces";
import { scale } from "./vector";

function passes(trace: Trace) {
  const detect = createFlipDetector();
  return trace.map(detect).at(-1) === "passed";
}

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
  expect(recordedTraces.table.map(createFlipDetector()).at(-1)).toBe("watching");
});

test("a phone held level in the hand is never a resting start", () => {
  const progress = recordedTraces["hand-held-level"].map(createFlipDetector());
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
  const failedAt = trace[trace.map(createFlipDetector()).indexOf("failed")]!.time;
  // The trace lifts the phone off the table after one second.
  expect(failedAt).toBeGreaterThan(15_900);
  expect(failedAt).toBeLessThan(16_300);
});

test("a phone left upside down fails when the time is up", () => {
  const { length } = fakes["left-upside-down"].filter(({ time }) => time < 3000);
  const trace = held(fakes["left-upside-down"].slice(0, length), 20_000);
  expect(trace.map(createFlipDetector()).at(-1)).toBe("failed");
});

test("a phone that stays on the table never runs out of time", () => {
  const trace = held(fakes.rest, 60_000).map((reading, i) => ({ ...fakes.rest[i % fakes.rest.length]!, time: reading.time }));
  expect(trace.map(createFlipDetector()).at(-1)).toBe("watching");
});

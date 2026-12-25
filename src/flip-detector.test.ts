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

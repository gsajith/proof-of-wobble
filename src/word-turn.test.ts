import { expect, test } from "vitest";
import { followAttitude, inWorld, LYING } from "./attitude";
import type { Axes, Trace } from "./motion";
import { recordedTraces } from "./recorded-traces";
import { fakes, flips } from "./synthetic-traces";
import { afterTurn } from "./vector";
import { followWordTurn, type FlipAxis } from "./word-turn";

/** The word's turn at each reading, with the heights of the small phone's right and top edges. */
function follow(trace: Trace) {
  const [attitude, wordTurn] = [followAttitude(), followWordTurn()];
  return trace.map((reading) => {
    const pose = attitude(reading);
    const right = inWorld({ x: 1, y: 0, z: 0 }, pose).z;
    const top = inWorld({ x: 0, y: 1, z: 0 }, pose).z;
    return { ...wordTurn(pose, 1000 / 60), right, top };
  });
}

/** The first and the second half of a flip, where the screen is on edge. */
function onEdge(trace: Trace) {
  const steps = follow(trace);
  const over = steps.findIndex(({ open }) => open < -0.95);
  const near = (from: number, to: number) => steps.slice(from, to).filter(({ open }) => Math.abs(open) < 0.5);
  return [near(0, over), near(over, steps.length)] as const;
}

test.each([
  ["long-edge", "sideways", 1],
  ["long-edge-left", "sideways", -1],
  ["short-edge", "end over end", 1],
  ["short-edge-back", "end over end", -1],
  ["fast", "sideways", -1],
] as const)("%s turns the word %s, the way the phone goes, both over and back", (name, axis, way) => {
  for (const half of onEdge(flips[name])) {
    expect(half.length).toBeGreaterThan(0);
    for (const step of half) {
      expect(step.axis).toBe(axis);
      expect(Math.sign(step.away)).toBe(way);
      // The small phone's same edge is the low one.
      expect(Math.sign(axis === "sideways" ? step.right : step.top)).toBe(-way);
    }
  }
});

/** Turns a lying phone by each of `turns` in degrees, one after the other, and says which axes the word took. */
function axes(...turns: Axes[]) {
  const wordTurn = followWordTurn();
  let { up, ahead } = LYING;
  return turns.map((turn) => {
    const seen = new Set<FlipAxis>();
    for (let i = 0; i < 60; i++) {
      const step = { x: turn.x / 60, y: turn.y / 60, z: turn.z / 60 };
      [up, ahead] = [afterTurn(up, step), afterTurn(ahead, step)];
      const { axis, open } = wordTurn({ up, ahead }, 1000 / 60);
      if (Math.abs(open) < 0.8) seen.add(axis);
    }
    return [...seen];
  });
}

test("a diagonal flip takes the axis with the most of the turn, and keeps it", () => {
  expect(axes({ x: 90, y: 150, z: 0 })).toEqual([["sideways"]]);
  expect(axes({ x: 150, y: 90, z: 0 })).toEqual([["end over end"]]);
});

test("a flip that starts one way and leans the other keeps its axis", () => {
  expect(axes({ x: 0, y: 50, z: 0 }, { x: 60, y: 0, z: 0 }).flat()).not.toContain("end over end");
});

test("over one edge and back over the other, the word follows each half", () => {
  expect(axes({ x: 0, y: 178, z: 0 }, { x: 178, y: 0, z: 0 })).toEqual([["sideways"], ["end over end"]]);
});

test("a phone that lies or is held level leaves the word whole", () => {
  for (const trace of [recordedTraces.table, fakes.rest, recordedTraces["hand-held-level"]]) {
    for (const { open } of follow(trace)) expect(open).toBeGreaterThan(0.96);
  }
});

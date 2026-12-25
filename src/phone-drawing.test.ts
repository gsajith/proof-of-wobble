import { expect, test } from "vitest";
import { LYING, squared } from "./attitude";
import { drawPhone } from "./phone-drawing";
import { look } from "./print-settings";

/** The corners of the phone's face as drawn around (0, 0) with the default look, 100 pixels long. */
function face(attitude: Pick<typeof LYING, "up" | "ahead">) {
  const shapes: [number, number][][] = [];
  const ctx = {
    save() {},
    restore() {},
    closePath() {},
    fill() {},
    beginPath: () => shapes.push([]),
    lineTo: (x: number, y: number) => shapes.at(-1)!.push([x, y]),
  } as unknown as CanvasRenderingContext2D;
  drawPhone(ctx, [0, 0], 100, attitude, { lift: 0, follow: 1, camera: look.phoneCamera }, { ink: "", paper: "" });
  // After three layers of shadow and thirteen of the body.
  const outline = shapes[16]!;
  const ys = outline.map(([, y]) => y);
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
  const width = (from: number, to: number) => {
    const xs = outline.filter(([, y]) => y >= from && y <= to).map(([x]) => x);
    return Math.max(...xs) - Math.min(...xs);
  };
  const middle = (top + bottom) / 2;
  const xs = outline.map(([x]) => x);
  return { top, bottom, left: Math.min(...xs), right: Math.max(...xs), above: width(top, middle), below: width(middle, bottom) };
}

test("a phone lying flat is drawn straight on", () => {
  const { top, bottom, left, right, above, below } = face(LYING);
  expect(top).toBeCloseTo(-bottom);
  expect(left).toBeCloseTo(-right);
  expect(above).toBeCloseTo(below);
  expect((right - left) / (bottom - top)).toBeCloseTo(0.48);
});

test("the edge that is lifted comes towards the viewer", () => {
  const [up, away] = [Math.cos(0.6), Math.sin(0.6)];
  const lifted = face(squared({ x: 0, y: away, z: up }, { x: 0, y: up, z: -away }));
  expect(lifted.above).toBeGreaterThan(lifted.below * 1.1);
  const lowered = face(squared({ x: 0, y: -away, z: up }, { x: 0, y: up, z: away }));
  expect(lowered.below).toBeGreaterThan(lowered.above * 1.1);
});

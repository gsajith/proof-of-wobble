/** The thick line as a shape that can bend into any other. Knows nothing about signals or states. */

export type Place = readonly [x: number, y: number];

export interface Arrow {
  length: number;
  /** How far its corners stick out past the line. */
  flare: number;
}

/** One straight piece of the line. */
interface Piece {
  length: number;
  heading: number;
}

/**
 * The line as two halves that meet at a joint, each a chain of pieces. Blending lengths and headings
 * bends the line like a wire. Blending the places themselves would crumple it, and WebKit leaves
 * gaps in a line whose points nearly touch. The halves let the line break in two.
 */
export interface Shape {
  /** Where the first half ends and where the second begins. The same place on an unbroken line. */
  joints: readonly [Place, Place];
  halves: readonly [Piece[], Piece[]];
  width: number;
  arrow: Arrow;
}

export const NO_ARROW: Arrow = { length: 0, flare: 0 };

const PIECES = 60;
/** Points closer than this are dropped, because WebKit leaves a wedge of the line empty at them. */
const CLOSEST = 3;

const distance = ([ax, ay]: Place, [bx, by]: Place) => Math.hypot(bx - ax, by - ay);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mixPlace = (a: Place, b: Place, t: number): Place => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

/** Splits a path into `count` parts of equal length. Returns their ends, first and last included. */
function evenly(path: readonly Place[], count: number): Place[] {
  const total = path.reduce((sum, place, i) => sum + (i ? distance(path[i - 1]!, place) : 0), 0);
  const places = [path[0]!];
  let next = 1;
  let passed = 0;
  for (let i = 1; i < count; i++) {
    const goal = (total * i) / count;
    while (next < path.length - 1 && passed + distance(path[next - 1]!, path[next]!) < goal) {
      passed += distance(path[next - 1]!, path[next]!);
      next++;
    }
    const piece = distance(path[next - 1]!, path[next]!);
    places.push(mixPlace(path[next - 1]!, path[next]!, piece ? (goal - passed) / piece : 0));
  }
  places.push(path.at(-1)!);
  return places;
}

const pieces = (path: readonly Place[]): Piece[] => {
  const places = evenly(path, PIECES);
  return places.slice(1).map(([x, y], i) => {
    const [fromX, fromY] = places[i]!;
    return { length: Math.hypot(x - fromX, y - fromY), heading: Math.atan2(y - fromY, x - fromX) };
  });
};

/** A shape from the paths of its two halves. */
export const shapeOf = (first: Place[], second: Place[], width: number, arrow = NO_ARROW): Shape => ({
  joints: [first.at(-1)!, second[0]!],
  halves: [pieces(first), pieces(second)],
  width,
  arrow,
});

/** A shape from one unbroken path, halved at its middle. */
export function unbroken(path: Place[], width: number, arrow: Arrow): Shape {
  const places = evenly(path, PIECES * 2);
  return shapeOf(places.slice(0, PIECES + 1), places.slice(PIECES), width, arrow);
}

/** The shape between two others: `a` at 0, `b` at 1, and a little beyond either is fine. */
export function between(a: Shape, b: Shape, t: number): Shape {
  const half = (which: 0 | 1) =>
    a.halves[which].map((piece, i) => {
      const other = b.halves[which][i]!;
      return {
        length: Math.max(0, mix(piece.length, other.length, t)),
        heading: mix(piece.heading, other.heading, t),
      };
    });
  return {
    joints: [mixPlace(a.joints[0], b.joints[0], t), mixPlace(a.joints[1], b.joints[1], t)],
    halves: [half(0), half(1)],
    width: mix(a.width, b.width, t),
    arrow: {
      length: Math.max(0, mix(a.arrow.length, b.arrow.length, t)),
      flare: Math.max(0, mix(a.arrow.flare, b.arrow.flare, t)),
    },
  };
}

/** The paths of a shape's halves, both from left to right. */
function paths({ joints, halves }: Shape): [Place[], Place[]] {
  const follow = (from: Place, chain: Piece[], way: 1 | -1) => {
    let [x, y] = from;
    return [from, ...chain.map(({ length, heading }): Place => {
      x += way * length * Math.cos(heading);
      y += way * length * Math.sin(heading);
      return [x, y];
    })];
  };
  return [follow(joints[0], halves[0].toReversed(), -1).reverse(), follow(joints[1], halves[1], 1)];
}

/** Rounds a path's corners: curves from the middle of one piece to the middle of the next. */
export function rounded(path: readonly Place[]): Place[] {
  const curve = [path[0]!];
  for (let i = 1; i < path.length - 1; i++) {
    const [start, corner, end] = [curve.at(-1)!, path[i]!, mixPlace(path[i]!, path[i + 1]!, 0.5)];
    for (const t of [0.25, 0.5, 0.75, 1]) {
      curve.push(mixPlace(mixPlace(start, corner, t), mixPlace(corner, end, t), t));
    }
  }
  curve.push(path.at(-1)!);
  return curve;
}

/** Draws a shape in the current fill and stroke colour. */
export function drawShape(ctx: CanvasRenderingContext2D, shape: Shape) {
  drawPaths(ctx, paths(shape), shape.width, shape.arrow);
}

/** Draws paths as one line where they meet. The arrow is at the end of the last, along its way. */
export function drawPaths(ctx: CanvasRenderingContext2D, paths: Place[][], width: number, arrow: Arrow) {
  const last = paths.at(-1)!;
  const tip = last.at(-1)!;
  if (arrow.length > 1) {
    // The arrow points from where the line was one arrow's length ago, so it turns as the line does.
    let back = last.length - 1;
    while (back > 0 && distance(last[back]!, tip) < Math.max(arrow.length, width / 2)) back--;
    const angle = Math.atan2(tip[1] - last[back]![1], tip[0] - last[back]![0]);
    const at = (along: number, across: number): Place => [
      tip[0] - along * Math.cos(angle) - across * Math.sin(angle),
      tip[1] - along * Math.sin(angle) + across * Math.cos(angle),
    ];
    const half = width / 2 + arrow.flare;
    // The line ends inside the arrow, where the arrow is still wider, so no gap shows between them.
    const depth = Math.max(2, (arrow.length * (arrow.flare - 1)) / half);
    const end = at(arrow.length - depth, 0);
    const body = last.slice(0, back + 1);
    while (body.length > 1 && distance(body.at(-1)!, end) < width / 2) body.pop();
    paths = [...paths.slice(0, -1), [...body, end]];

    ctx.beginPath();
    ctx.moveTo(...tip);
    ctx.lineTo(...at(arrow.length, half));
    ctx.lineTo(...at(arrow.length, -half));
    ctx.fill();
  }

  ctx.beginPath();
  let pen: Place | undefined;
  for (const path of paths) {
    const kept: Place[] = [path[0]!];
    for (const place of path) if (distance(kept.at(-1)!, place) >= CLOSEST) kept.push(place);
    const end = path.at(-1)!;
    // Twice as far, because the last piece starts halfway between the last two points.
    while (kept.length > 1 && distance(kept.at(-1)!, end) < CLOSEST * 2) kept.pop();
    kept.push(end);
    if (!pen || distance(pen, kept[0]!) > 1) ctx.moveTo(...kept[0]!);
    for (let i = 1; i < kept.length - 1; i++) {
      ctx.quadraticCurveTo(...kept[i]!, ...mixPlace(kept[i]!, kept[i + 1]!, 0.5));
    }
    ctx.lineTo(...end);
    pen = end;
  }
  ctx.lineWidth = width;
  ctx.lineJoin = "miter";
  ctx.miterLimit = 2;
  ctx.stroke();
}

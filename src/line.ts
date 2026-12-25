/** The thick line as a shape that can bend into any other. Knows nothing about signals or states. */

export type Place = readonly [x: number, y: number];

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
  /** How long the point at its right end is. 0 is an end cut square. */
  point: number;
}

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
export const shapeOf = (first: Place[], second: Place[], point = 0): Shape => ({
  joints: [first.at(-1)!, second[0]!],
  halves: [pieces(first), pieces(second)],
  point,
});

/** A shape from one unbroken path, halved at its middle. */
export function unbroken(path: Place[], point: number): Shape {
  const places = evenly(path, PIECES * 2);
  return shapeOf(places.slice(0, PIECES + 1), places.slice(PIECES), point);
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
    point: Math.max(0, mix(a.point, b.point, t)),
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
export function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, width: number) {
  drawPaths(ctx, paths(shape), width, shape.point);
}

/** Draws paths as one line where they meet. The last ends in a point as wide as the line, along its way. */
export function drawPaths(ctx: CanvasRenderingContext2D, paths: Place[][], width: number, point: number) {
  const last = paths.at(-1)!;
  const tip = last.at(-1)!;
  if (point > 1) {
    // It points from where the line was one point's length ago, so it turns as the line does.
    let back = last.length - 1;
    while (back > 0 && distance(last[back]!, tip) < Math.max(point, width / 2)) back--;
    const angle = Math.atan2(tip[1] - last[back]![1], tip[0] - last[back]![0]);
    const base: Place = [tip[0] - point * Math.cos(angle), tip[1] - point * Math.sin(angle)];
    const body = last.slice(0, back + 1);
    while (body.length > 1 && distance(body.at(-1)!, base) < width / 2) body.pop();
    paths = [...paths.slice(0, -1), [...body, base]];

    const before = body.at(-1)!;
    const lineAngle = Math.atan2(base[1] - before[1], base[0] - before[0]);
    for (const side of [width / 2, -width / 2]) {
      const corner = (angle: number, along = 0): Place => [
        base[0] - side * Math.sin(angle) + along * Math.cos(angle),
        base[1] + side * Math.cos(angle) + along * Math.sin(angle),
      ];
      // Half the point, and the wedge between it and the line where the line bends. It starts a
      // pixel early, so no seam shows.
      ctx.beginPath();
      ctx.moveTo(base[0] - Math.cos(lineAngle), base[1] - Math.sin(lineAngle));
      ctx.lineTo(...corner(lineAngle, -1));
      ctx.lineTo(...corner(angle));
      ctx.lineTo(...tip);
      ctx.fill();
    }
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

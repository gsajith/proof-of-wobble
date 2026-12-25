import { mix } from "./ease";

export type Place = readonly [x: number, y: number];

/** Points closer than this are dropped, because WebKit leaves a wedge of a thick line empty at them. */
const CLOSEST = 3;

const distance = ([ax, ay]: Place, [bx, by]: Place) => Math.hypot(bx - ax, by - ay);

/** Draws a path as one thick curve in the current colour. Both ends are cut square to the way it goes. */
export function drawLine(ctx: CanvasRenderingContext2D, path: readonly Place[], width: number) {
  const end = path.at(-1)!;
  const places = path.slice(0, -1);
  // The last piece has to be half the line's width long, or the end looks bitten.
  while (places.length > 1 && distance(places.at(-1)!, end) < width / 2) places.pop();

  const kept: Place[] = [places[0]!];
  for (const place of [...places, end]) if (distance(kept.at(-1)!, place) >= CLOSEST) kept.push(place);
  // Twice as far, because the last piece starts halfway between the last two points.
  while (kept.length > 1 && distance(kept.at(-1)!, end) < CLOSEST * 2) kept.pop();
  kept.push(end);

  ctx.beginPath();
  ctx.moveTo(...kept[0]!);
  for (let i = 1; i < kept.length - 1; i++) {
    const [[x, y], [nextX, nextY]] = [kept[i]!, kept[i + 1]!];
    ctx.quadraticCurveTo(x, y, mix(x, nextX, 0.5), mix(y, nextY, 0.5));
  }
  ctx.lineTo(...end);
  ctx.lineWidth = width;
  ctx.lineJoin = "miter";
  ctx.miterLimit = 2;
  ctx.stroke();
}

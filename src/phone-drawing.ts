import { inWorld, squared, type Attitude } from "./attitude";
import type { Place } from "./line";
import type { Axes } from "./motion";
import { afterTurn, cross, length, scale } from "./vector";

/** The phone's sides, as shares of its length. It is thicker than a real one, so that its edge shows. */
const [WIDE, LONG, DEEP] = [0.48, 1, 0.1];
const CORNER = 0.08;
const RADIANS = Math.PI / 180;
/** How far a slanted view also goes round the table, as a share of its slant, to show a corner. */
const ROUND = -0.6;
/** How far the view is from the phone, in lengths of the phone. Nearer makes the far end smaller. */
const DISTANCE = 2.6;
/** How far a held phone is above the table. */
const LIFT = 0.22;
/** The share of the phone's height that the view follows. The rest shows as the phone rising. */
const FOLLOWED = 0.75;
/** The line between the phone's face and its edge. */
const LINE = 0.016;

/** The same tilt made larger or smaller. Flat stays flat, and upside down stays upside down. */
function exaggerated({ up, ahead }: Pick<Attitude, "up" | "ahead">, by: number) {
  const axis = cross({ x: 0, y: 0, z: 1 }, up);
  const sine = length(axis);
  if (by === 1 || sine < 1e-3) return { up, ahead };
  const angle = Math.atan2(sine, up.z);
  const more = Math.PI * (angle / Math.PI) ** (1 / by) - angle;
  const turn = scale(axis, (-more * 180) / Math.PI / sine);
  return squared(afterTurn(up, turn), afterTurn(ahead, turn));
}

/**
 * Draws the phone as it is held, as if the screen were the table under it. At a `camera` of 0 the view
 * is straight down, so a phone lying flat is drawn straight on. More slants the view, in degrees.
 * `lift` is 0 on the table and 1 in a hand.
 */
export function drawPhone(
  ctx: CanvasRenderingContext2D,
  [cx, cy]: Place,
  size: number,
  attitude: Pick<Attitude, "up" | "ahead">,
  { lift, follow, camera }: { lift: number; follow: number; camera: number },
  colours: { ink: string; paper: string },
) {
  const pose = exaggerated(attitude, follow);
  const height = (point: Axes) => Math.abs(inWorld(point, pose).z);
  /** How far the phone reaches below its middle, so that no corner goes through the table. */
  const reach =
    height({ x: WIDE / 2, y: 0, z: 0 }) + height({ x: 0, y: LONG / 2, z: 0 }) + height({ x: 0, y: 0, z: DEEP / 2 });
  const middle = reach + lift * LIFT;
  const slant = camera * RADIANS;
  const [sine, cosine] = [Math.cos(slant), Math.sin(slant)];
  const round = slant * ROUND;

  /** Where a point in the world is on the canvas. The table is at z = 0. */
  const seen = (point: Axes): Place => {
    const x = point.x * Math.cos(round) - point.y * Math.sin(round);
    const y = point.x * Math.sin(round) + point.y * Math.cos(round);
    const z = point.z - middle * FOLLOWED;
    const near = (size * DISTANCE) / (DISTANCE + y * cosine - z * sine);
    return [cx + x * near, cy - (y * sine + z * cosine) * near];
  };
  const onPhone = (x: number, y: number, z: number) => {
    const point = inWorld({ x, y, z }, pose);
    return seen({ ...point, z: point.z + middle });
  };

  /** The outline of the phone, `inset` from its edge. */
  function outline(at: (x: number, y: number) => Place, inset: number, radius = CORNER - inset) {
    const [w, l] = [WIDE / 2 - inset - radius, LONG / 2 - inset - radius];
    return [[w, l], [-w, l], [-w, -l], [w, -l]].flatMap(([x, y], quarter) =>
      Array.from({ length: 7 }, (_, i) => {
        const angle = ((quarter + i / 6) * Math.PI) / 2;
        return at(x! + Math.cos(angle) * radius, y! + Math.sin(angle) * radius);
      }),
    );
  }
  const dot = (x: number, y: number, z: number, wide: number, tall = wide) =>
    Array.from({ length: 20 }, (_, i) => {
      const angle = (i / 10) * Math.PI;
      return onPhone(x + Math.cos(angle) * wide, y + Math.sin(angle) * tall, z);
    });
  function fill(places: Place[], colour: string) {
    ctx.beginPath();
    for (const place of places) ctx.lineTo(...place);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
  }

  // The shadow falls a little to the right and towards the person. Its edge is softer the higher the phone.
  ctx.save();
  const aside = 0.015 + (middle - DEEP / 2) * 0.2;
  const onTable = (x: number, y: number) => {
    const point = inWorld({ x, y, z: 0 }, pose);
    return seen({ x: point.x + aside, y: point.y - aside, z: 0 });
  };
  ctx.globalAlpha = 0.2 - 0.09 * lift;
  for (const spread of [0.03, 0.01, -0.01]) fill(outline(onTable, -spread * (1 + 2 * lift)), colours.ink);
  ctx.restore();

  // Which side of the phone faces the view decides which one is drawn last.
  const screen = [[0, 0], [0.1, 0], [0, 0.1]].map(([x, y]) => onPhone(x!, y!, DEEP / 2));
  const [a, b, c] = screen as [Place, Place, Place];
  const side = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0 ? 1 : -1;
  const layers = 12;
  for (let i = 0; i <= layers; i++) {
    const z = side * DEEP * (i / layers - 0.5);
    fill(outline((x, y) => onPhone(x, y, z), 0), colours.ink);
  }
  const top = (side * DEEP) / 2;
  const onTop = (x: number, y: number) => onPhone(x, y, top);
  fill(outline(onTop, 0), colours.paper);
  fill(outline(onTop, LINE), colours.ink);
  if (side > 0) {
    fill(outline(onTop, 0.05, 0.045), colours.paper);
    fill(dot(0, LONG / 2 - 0.105, top, 0.07, 0.022), colours.ink);
  } else {
    // The cameras stand out from the back.
    for (const y of [LONG / 2 - 0.13, LONG / 2 - 0.29]) {
      for (let i = 0; i <= 4; i++) fill(dot(0.12, y, top - 0.01 * i, 0.07), i < 4 ? colours.ink : colours.paper);
      fill(dot(0.12, y, top - 0.04, 0.042), colours.ink);
    }
  }
}

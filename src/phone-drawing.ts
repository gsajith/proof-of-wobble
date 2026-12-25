import { inWorld, squared, type Attitude } from "./attitude";
import type { Place } from "./line";
import type { Axes } from "./motion";
import { afterTurn, cross, length, scale } from "./vector";

/** The phone's sides, as shares of its length. */
const [WIDE, LONG, DEEP] = [0.48, 1, 0.055];
/** How far the view is from straight above, in radians, and a slight turn that shows two edges. */
const SLANT = 0.85;
const TURN = -0.35;
const PERSPECTIVE = 0.2;
/** How far a held phone is above the table. */
const LIFT = 0.28;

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

/** Draws the phone as it is held, seen from above at a slant. `lift` is 0 on the table and 1 in a hand. */
export function drawPhone(
  ctx: CanvasRenderingContext2D,
  [cx, cy]: Place,
  size: number,
  attitude: Pick<Attitude, "up" | "ahead">,
  lift: number,
  follow: number,
  colours: { ink: string; paper: string },
) {
  const pose = exaggerated(attitude, follow);
  /** How far the phone reaches below its middle, so that no corner goes through the table. */
  const reach =
    Math.abs(inWorld({ x: WIDE / 2, y: 0, z: 0 }, pose).z) + Math.abs(inWorld({ x: 0, y: LONG / 2, z: 0 }, pose).z);
  const middle = Math.max(lift * LIFT, reach);

  /** Where a point in the world is on the canvas. */
  const seen = ({ x, y, z }: Axes): Place => {
    const [down, height] = [-y * Math.cos(SLANT) - z * Math.sin(SLANT), -y * Math.sin(SLANT) + z * Math.cos(SLANT)];
    const near = size / (1 - height * PERSPECTIVE);
    return [
      cx + (x * Math.cos(TURN) - down * Math.sin(TURN)) * near,
      cy + (x * Math.sin(TURN) + down * Math.cos(TURN)) * near,
    ];
  };
  const onPhone = (x: number, y: number, z: number) => {
    const point = inWorld({ x, y, z }, pose);
    return seen({ ...point, z: point.z + middle });
  };
  const onTable = (x: number, y: number) => seen({ ...inWorld({ x, y, z: 0 }, pose), z: -DEEP / 2 });

  /** The outline of the phone, `inset` from its edge. */
  function outline(at: (x: number, y: number) => Place, inset: number, radius: number) {
    const [w, l] = [WIDE / 2 - inset - radius, LONG / 2 - inset - radius];
    return [[w, l], [-w, l], [-w, -l], [w, -l]].flatMap(([x, y], quarter) =>
      Array.from({ length: 7 }, (_, i) => {
        const angle = ((quarter + i / 6) * Math.PI) / 2;
        return at(x! + Math.cos(angle) * radius, y! + Math.sin(angle) * radius);
      }),
    );
  }
  const dot = (x: number, y: number, z: number, wide: number, tall: number) =>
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

  ctx.save();
  ctx.globalAlpha = 0.2 - 0.06 * lift;
  fill(outline(onTable, 0, 0.08), colours.ink);
  ctx.restore();

  // Which side of the phone faces the view decides which one is drawn last.
  const screen = [[0, 0], [0.1, 0], [0, 0.1]].map(([x, y]) => onPhone(x!, y!, DEEP / 2));
  const [a, b, c] = screen as [Place, Place, Place];
  const side = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0 ? 1 : -1;
  for (let i = 0; i <= 6; i++) {
    const z = side * DEEP * (i / 6 - 0.5);
    fill(outline((x, y) => onPhone(x, y, z), 0, 0.08), colours.ink);
  }
  const top = (side * DEEP) / 2;
  if (side > 0) {
    fill(outline((x, y) => onPhone(x, y, top), 0.045, 0.045), colours.paper);
    fill(dot(0, LONG / 2 - 0.1, top, 0.07, 0.022), colours.ink);
  } else {
    // The camera, seen from behind.
    fill(dot(0.11, LONG / 2 - 0.14, top, 0.06, 0.06), colours.paper);
    fill(dot(0.11, LONG / 2 - 0.14, top, 0.028, 0.028), colours.ink);
  }
}

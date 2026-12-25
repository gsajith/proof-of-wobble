import fontUrl from "./fonts/big-shoulders.woff2";
import { screenSide } from "./flip-detector";
import type { Axes, Reading } from "./motion";
import { add, dot, length, scale } from "./vector";

const INK = "#140A06";
const FACE = '900 200px "Big Shoulders"';
const GRAVITY = 9.81;
/** How much of the signal fits across the screen. */
const WINDOW_MS = 5700;
/** Sensor noise shows as fuzz along the thick line. This hides it, and lags less than one can see. */
const SMOOTHING_MS = 40;
/**
 * How much of a push shows next to a turn. Lifting the phone pushes about half as hard as gravity, so
 * at full size it would hide the shape of the flip.
 */
const PUSH_SHARE = 0.15;
const LINE_WIDTH = 34;
/**
 * Each point on the line is the average of the readings in this much time. Readings come unevenly,
 * and WebKit, which every iPhone browser uses, leaves a wedge of the line empty where two points
 * nearly touch. The average also hides a hand's tremor, which made the line lumpy.
 */
const POINT_MS = 80;

/**
 * What runs under the word: the ground the phone lies on, the ground with a gap because there is no
 * signal, or the live signal.
 */
export type Line = "ground" | "broken" | "signal";

/** The poster: a big word, and the signal graph under it. */
export interface SignalGraph {
  /** Changes the word and the line. Any line but the signal also forgets the signal so far. */
  show(word: string, line: Line): void;
  /** Draws one more reading at the end of the signal. */
  add(reading: Reading): void;
}

interface Point {
  time: number;
  height: number;
}

/** Draws on the canvas, at the size its CSS gives it. */
export function createSignalGraph(canvas: HTMLCanvasElement): SignalGraph {
  const ctx = canvas.getContext("2d")!;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let word = "";
  let line: Line = "ground";
  let screenUp: Axes | undefined;
  /** Acceleration, smoothed. */
  let felt: Axes | undefined;
  /** The signal now: 1 is lying screen up, 0 is on edge and -1 is upside down. Pushes ripple around it. */
  let head: Point | undefined;
  /** The signal before it, evenly spaced. */
  let points: Point[] = [];
  /** The readings since the last point. */
  let recent: Point[] = [];
  let started = 0;

  let fontReady = false;
  let frame = 0;
  /** Draws once in the next frame, however many readings arrive before it. */
  function redraw() {
    frame ||= requestAnimationFrame(draw);
  }

  function draw() {
    frame = 0;
    const dpr = Math.min(3, devicePixelRatio);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const [pixelWidth, pixelHeight] = [Math.round(width * dpr), Math.round(height * dpr)];
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const split = height * 0.52;
    if (fontReady) drawWord(width, split);
    drawLine(width, height, split);
  }

  /** The word fills its box edge to edge and turns over with the phone. */
  function drawWord(width: number, boxHeight: number) {
    ctx.font = FACE;
    const box = ctx.measureText(word);
    const wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
    const tall = box.actualBoundingBoxAscent;
    const turn = reducedMotion.matches ? 1 : Math.max(-1, Math.min(1, head?.height ?? 1));
    ctx.save();
    ctx.translate(width / 2, boxHeight / 2);
    // On edge the word is a thin bar, never nothing.
    ctx.scale((width - 40) / wide, (boxHeight / tall) * (Math.abs(turn) < 0.03 ? 0.03 : turn));
    ctx.fillStyle = INK;
    ctx.fillText(word, box.actualBoundingBoxLeft - wide / 2, tall / 2);
    ctx.restore();
  }

  function drawLine(width: number, height: number, top: number) {
    const reach = (height - top) / 2 - 32;
    const middle = (height + top) / 2 + 8;
    // A hard shake goes past these. The line stays clear of the word and of the canvas edge.
    const y = (value: number) => middle - Math.max(-1, Math.min(1.1, value)) * reach;

    ctx.beginPath();
    if (line === "signal" && head) {
      // The signal grows from the left, then scrolls once it fills the width.
      const from = Math.max(started, head.time - WINDOW_MS);
      const place = ({ time, height }: Point) => [((time - from) / WINDOW_MS) * width, y(height)] as const;
      const [headX, headY] = place(head);
      const path = points.map(place);
      // The line's end is cut square to its last piece. Beside such a thick line that piece has to be
      // half the line's width long, or the end looks bitten.
      while (path.length > 0 && Math.hypot(headX - path.at(-1)![0], headY - path.at(-1)![1]) < LINE_WIDTH / 2) {
        path.pop();
      }
      ctx.moveTo(-LINE_WIDTH, path[0]?.[1] ?? headY);
      // Curves from the middle of one piece to the middle of the next, so the line has no corners.
      path.forEach(([pointX, pointY], i) => {
        const [nextX, nextY] = path[i + 1] ?? [headX, headY];
        ctx.quadraticCurveTo(pointX, pointY, (pointX + nextX) / 2, (pointY + nextY) / 2);
      });
      ctx.lineTo(headX, headY);
    } else {
      ctx.moveTo(0, y(1));
      if (line === "broken") {
        ctx.lineTo(width * 0.36, y(1));
        ctx.moveTo(width * 0.64, y(1));
      }
      ctx.lineTo(width, y(1));
    }
    ctx.lineWidth = LINE_WIDTH;
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  new ResizeObserver(redraw).observe(canvas);
  // The word waits for its font and is never drawn in another. Waiting for the font file itself is
  // the only sure way: WebKit's document.fonts.load() can answer before the font has arrived.
  void new FontFace("Big Shoulders", `url(${fontUrl})`, { weight: "400 900" }).load().then((font) => {
    document.fonts.add(font);
    fontReady = true;
    redraw();
  });

  return {
    show(nextWord, nextLine) {
      word = nextWord;
      line = nextLine;
      if (line !== "signal") {
        points = [];
        recent = [];
        head = felt = screenUp = undefined;
      }
      redraw();
    },
    add({ time, acceleration }) {
      if (!head) started = time;
      const old = Math.exp(((head?.time ?? time) - time) / SMOOTHING_MS);
      felt = felt ? add(scale(felt, old), scale(acceleration, 1 - old)) : acceleration;
      screenUp ??= screenSide(acceleration);
      const strength = length(felt);
      const facing = dot(felt, screenUp ?? { x: 0, y: 0, z: Math.sign(felt.z) }) / (strength || 1);
      head = { time, height: facing + PUSH_SHARE * (strength / GRAVITY - 1) };
      const slot = (at: number) => Math.floor((at - started) / POINT_MS);
      if (recent.length > 0 && slot(time) !== slot(recent[0]!.time)) {
        points.push({
          time: started + (slot(recent[0]!.time) + 0.5) * POINT_MS,
          height: recent.reduce((sum, { height }) => sum + height, 0) / recent.length,
        });
        recent = [];
      }
      recent.push(head);
      // Keep two points past the left edge, so the line still starts off screen.
      while (points.length > 2 && points[2]!.time < time - WINDOW_MS) points.shift();
      redraw();
    },
  };
}

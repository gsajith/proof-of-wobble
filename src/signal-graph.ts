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

/** Draws on the canvas, at the size its CSS gives it. */
export function createSignalGraph(canvas: HTMLCanvasElement): SignalGraph {
  const ctx = canvas.getContext("2d")!;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let word = "";
  let line: Line = "ground";
  let screenUp: Axes | undefined;
  /** Acceleration, smoothed. */
  let felt: Axes | undefined;
  /** The signal: 1 is lying screen up, 0 is on edge and -1 is upside down. Pushes ripple around it. */
  let signal: { time: number; height: number }[] = [];
  let started = 0;
  let last = 0;

  let fontReady = false;
  let frame = 0;
  /** Draws once in the next frame, however many readings arrive before it. */
  function redraw() {
    if (fontReady) frame ||= requestAnimationFrame(draw);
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
    drawWord(width, split);
    drawLine(width, height, split);
  }

  /** The word fills its box edge to edge and turns over with the phone. */
  function drawWord(width: number, boxHeight: number) {
    ctx.font = FACE;
    const box = ctx.measureText(word);
    const wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
    const tall = box.actualBoundingBoxAscent;
    const turn = reducedMotion.matches ? 1 : Math.max(-1, Math.min(1, signal.at(-1)?.height ?? 1));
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
    if (line === "signal" && signal.length > 0) {
      // The signal grows from the left, then scrolls once it fills the width.
      const from = Math.max(started, last - WINDOW_MS);
      const x = (time: number) => ((time - from) / WINDOW_MS) * width;
      ctx.moveTo(-LINE_WIDTH, y(signal[0]!.height));
      const points = signal.map((point) => [x(point.time), y(point.height)] as const);
      const [headX, headY] = points.pop()!;
      // The line's end is cut square to its last piece. Next to such a thick line the readings sit
      // close together, so that piece has to be half the line's width long or the end looks bitten.
      while (points.length > 0) {
        const [pointX, pointY] = points.at(-1)!;
        if (Math.hypot(headX - pointX, headY - pointY) >= LINE_WIDTH / 2) break;
        points.pop();
      }
      for (const point of points) ctx.lineTo(...point);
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
  // Without its font the word would flash in another face. If the font fails, draw anyway.
  void document.fonts
    .load(FACE)
    .catch(() => {})
    .then(() => {
      fontReady = true;
      redraw();
    });

  return {
    show(nextWord, nextLine) {
      word = nextWord;
      line = nextLine;
      if (line !== "signal") {
        signal = [];
        felt = screenUp = undefined;
      }
      redraw();
    },
    add({ time, acceleration }) {
      if (signal.length === 0) started = last = time;
      const old = Math.exp((last - time) / SMOOTHING_MS);
      felt = felt ? add(scale(felt, old), scale(acceleration, 1 - old)) : acceleration;
      screenUp ??= screenSide(acceleration);
      last = time;
      const strength = length(felt);
      const facing = dot(felt, screenUp ?? { x: 0, y: 0, z: Math.sign(felt.z) }) / (strength || 1);
      signal.push({ time, height: facing + PUSH_SHARE * (strength / GRAVITY - 1) });
      // Keep one point past the left edge, so the line still starts off screen.
      while (signal.length > 1 && signal[1]!.time < last - WINDOW_MS) signal.shift();
      redraw();
    },
  };
}

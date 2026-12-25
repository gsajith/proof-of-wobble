import fontUrl from "./fonts/big-shoulders.woff2";
import { screenSide } from "./flip-detector";
import {
  between,
  drawPaths,
  drawShape,
  mix,
  rounded,
  shapeOf,
  unbroken,
  type Place,
  type Shape,
} from "./line";
import type { Axes, Reading } from "./motion";
import { add, dot, length, scale } from "./vector";

const INK = "#140A06";
const FACE = '900 200px "Big Shoulders"';
const GRAVITY = 9.81;
/** How much of the signal fits between the left edge and the head. */
const WINDOW_MS = 5700;
/** Sensor noise shows as fuzz along the thick line. This hides it, and lags less than one can see. */
const SMOOTHING_MS = 40;
/**
 * How much of a push shows next to a turn. Lifting the phone pushes about half as hard as gravity, so
 * at full size it would hide the shape of the flip.
 */
const PUSH_SHARE = 0.15;
/** The same for the signal, the checkmark and the X. */
const LINE_WIDTH = 40;
/** How long the pointed head is. Half the line's width makes its tip a right angle. */
const POINT = LINE_WIDTH / 2;
/** The head turns toward where the line goes over about this long, so it never snaps around. */
const AIM_MS = 70;
/** Shares of the screen's width: where the signal's head starts, and where it stops and the line scrolls. */
const HEAD_START = 0.19;
const HEAD_STOP = 0.85;
/** The line leaves the ground's height over this long, in case the phone isn't flat at Start. */
const LEAVE_GROUND_MS = 400;
/**
 * On a smooth line, each point is the average of the readings in this much time. Readings come
 * unevenly, and WebKit, which every iPhone browser uses, leaves a wedge of the line empty where two
 * points nearly touch. The average also hides a hand's tremor.
 */
const POINT_MS = 80;

/** The word's share of the canvas. The rest is the line's, and a result needs more of it. */
const WORD_SHARE = 0.52;
const WORD_SHARE_WITH_RESULT = 0.3;

const LINE_MS = 650;
const RESULT_MS = 950;
/** How long the word takes to turn away, and then to turn back as the next one. */
const WORD_MS = 170;
/**
 * What runs under the word: the ground the phone lies on, the ground with a gap because there is no
 * signal, the live signal, or a result.
 */
export type Line = "ground" | "broken" | "signal" | "check" | "cross";

const isResult = (line: Line) => line === "check" || line === "cross";

/** The poster: a big word, and the signal graph under it. */
export interface SignalGraph {
  /** Changes the word and the line, each moving from what it was. A new line forgets the signal so far. */
  show(word: string, line: Line): void;
  /** Draws one more reading at the end of the signal. */
  add(reading: Reading): void;
}

interface Point {
  time: number;
  height: number;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - 4 * (1 - t) ** 3);
/** Goes slightly past the end and settles back. */
const easeWithWobble = (t: number) => {
  const eased = easeInOut(Math.min(1, t / 0.72));
  return eased + (t > 0.5 ? 0.035 * Math.sin(((t - 0.5) / 0.5) * Math.PI * 2) * (1 - t) * 2 : 0);
};

/**
 * Draws on the canvas, at the size its CSS gives it. The live line has a point for every reading.
 * A smooth one is a curve through averages: it has no gaps, but its head jumps on a live phone.
 */
export function createSignalGraph(canvas: HTMLCanvasElement, { smooth = false } = {}): SignalGraph {
  const ctx = canvas.getContext("2d")!;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let word = "";
  let line: Line = "ground";
  /** The word on screen, which is the last one until that has turned away. */
  let shownWord = "";
  /** 1 is the whole word, 0 is turned away. */
  let wordOpen = 1;
  /**
   * What the line, the word's box and the word's turn are moving away from. In pixels, because the
   * canvas changes size when the text under it does.
   */
  let from: { shape: Shape; boxHeight: number; turn: number; at: number } | undefined;

  let screenUp: Axes | undefined;
  /** Acceleration, smoothed. */
  let felt: Axes | undefined;
  /** The signal now: 1 is lying screen up, 0 is on edge and -1 is upside down. Pushes ripple around it. */
  let head: Point | undefined;
  /** The signal before it. */
  let points: Point[] = [];
  /** The readings since the last point of a smooth line. */
  let recent: Point[] = [];
  let started = 0;

  let fontReady = false;
  let frame = 0;
  let lastDrawn = 0;
  /** Milliseconds since the frame before. */
  let elapsed = 0;
  /** The way the head points, in radians. */
  let heading = 0;
  /** Draws once in the next frame, however many readings arrive before it. */
  function redraw() {
    frame ||= requestAnimationFrame(draw);
  }

  /** How far the move from the last line has come. */
  const moved = () =>
    from ? Math.min(1, (performance.now() - from.at) / (isResult(line) ? RESULT_MS : LINE_MS)) : 1;
  const eased = () => (isResult(line) ? easeWithWobble : easeInOut)(moved());
  const wordBox = (height: number) => height * (isResult(line) ? WORD_SHARE_WITH_RESULT : WORD_SHARE);
  /** The word turns over with the phone, and stands upright over a result. */
  const wordTurn = () => (isResult(line) ? 1 : clamp(head?.height ?? 1, -1, 1));

  /** Turns the head some of the way toward a direction, the short way around. */
  function aim(target: number) {
    const away = Math.atan2(Math.sin(target - heading), Math.cos(target - heading));
    heading += away * (1 - Math.exp(-elapsed / AIM_MS));
    return heading;
  }

  function draw() {
    frame = 0;
    const now = performance.now();
    elapsed = Math.min(50, now - lastDrawn);
    lastDrawn = now;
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
    ctx.fillStyle = ctx.strokeStyle = INK;

    if (moved() === 1) from = undefined;
    // Turning the old word away can stop and go back, when its word is wanted again.
    wordOpen = clamp(wordOpen + (shownWord === word ? 1 : -1) * (elapsed / WORD_MS), 0, 1);
    if (wordOpen === 0) shownWord = word;
    drawLine(width, height);
    if (fontReady) drawWord(width, height);
    if (from || shownWord !== word || wordOpen < 1) redraw();
  }

  /** The word fills its box edge to edge. */
  function drawWord(width: number, height: number) {
    const calm = reducedMotion.matches;
    const t = calm ? (shownWord === word ? 1 : 0) : eased();
    const boxHeight = mix(from?.boxHeight ?? wordBox(height), wordBox(height), t);
    const open = Math.sin((wordOpen * Math.PI) / 2);
    const turn = calm ? 1 : mix(from?.turn ?? 1, wordTurn(), t) * open;
    // WebKit remembers a word first drawn at no opacity as blank, and keeps drawing it blank.
    if (calm && open === 0) return;
    ctx.font = FACE;
    const box = ctx.measureText(shownWord);
    const wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
    const tall = box.actualBoundingBoxAscent;
    ctx.save();
    if (calm) ctx.globalAlpha = open;
    ctx.translate(width / 2, boxHeight / 2);
    // On edge the word is a thin bar, never nothing.
    ctx.scale((width - 40) / wide, (boxHeight / tall) * (Math.abs(turn) < 0.03 ? 0.03 : turn));
    ctx.fillText(shownWord, box.actualBoundingBoxLeft - wide / 2, tall / 2);
    ctx.restore();
  }

  function drawLine(width: number, height: number) {
    if (!from) {
      if (line === "signal") drawPaths(ctx, [signalPath(width, height)], LINE_WIDTH, POINT, aim, smooth);
      else drawShape(ctx, shape(width, height), LINE_WIDTH, aim);
    } else if (reducedMotion.matches) {
      // One fades out before the other fades in, so they never show through each other.
      drawShape(ctx, moved() < 0.5 ? from.shape : shape(width, height), LINE_WIDTH, aim);
      // Faded as a whole. The line and its point overlap, which would show if each were see-through.
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1 - Math.abs(1 - 2 * moved());
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else {
      drawShape(ctx, between(from.shape, shape(width, height), eased()), LINE_WIDTH, aim);
    }
  }

  /** Where a height of the signal is on the canvas. The line stays clear of the word and the edge. */
  function levels(height: number) {
    const top = height * WORD_SHARE;
    const reach = (height - top) / 2 - 35;
    // A hard shake goes past these.
    return (value: number) => (height + top) / 2 + 2 - clamp(value, -1, 1.1) * reach;
  }

  /** The live signal, left to right, ending at its head. It scrolls once the head has reached its stop. */
  function signalPath(width: number, height: number): Place[] {
    const y = levels(height);
    const perMs = (width * HEAD_STOP) / WINDOW_MS;
    const now = head ?? { time: started, height: 1 };
    const headX = Math.min(width * HEAD_STOP, width * HEAD_START + (now.time - started) * perMs);
    const path = points
      .map((point): Place => [headX - (now.time - point.time) * perMs, y(point.height)])
      .filter(([x]) => x > -LINE_WIDTH / 2);
    const end: Place = [headX, y(now.height)];
    return [[-LINE_WIDTH, (path[0] ?? end)[1]], ...path, end];
  }

  /** The line's shape once it has stopped moving to it. */
  function shape(width: number, height: number): Shape {
    if (line === "signal") {
      const path = signalPath(width, height);
      return unbroken(smooth ? rounded(path) : path, POINT);
    }
    if (isResult(line)) {
      const top = height * WORD_SHARE_WITH_RESULT;
      const size = Math.min(width * 0.92, (height - top) * 0.95);
      const at = (x: number, y: number): Place => [
        width / 2 + (x - 0.5) * size,
        (height + top) / 2 + 4 + (y - 0.5) * size,
      ];
      return line === "check"
        ? shapeOf([at(0.12, 0.53), at(0.4, 0.81)], [at(0.4, 0.81), at(0.9, 0.19)])
        : shapeOf([at(0.2, 0.2), at(0.8, 0.8)], [at(0.2, 0.8), at(0.8, 0.2)]);
    }
    const y = levels(height)(1);
    // The point is there too, past the right edge.
    const end = width + POINT + 5;
    if (line === "ground") return unbroken([[-LINE_WIDTH, y], [end, y]], POINT);
    return shapeOf([[-LINE_WIDTH, y], [width * 0.36, y]], [[width * 0.64, y], [end, y]], POINT);
  }

  /** Changes what is on screen, moving from what is there now. */
  function change(nextWord: string, nextLine: Line) {
    word = nextWord;
    if (line !== nextLine) {
      const [width, height] = [canvas.clientWidth, canvas.clientHeight];
      const [now, t] = [shape(width, height), eased()];
      from = {
        shape: !from ? now : reducedMotion.matches ? (moved() < 0.5 ? from.shape : now) : between(from.shape, now, t),
        boxHeight: mix(from?.boxHeight ?? wordBox(height), wordBox(height), t),
        turn: mix(from?.turn ?? 1, wordTurn(), t),
        at: performance.now(),
      };
      line = nextLine;
      points = [];
      recent = [];
      head = felt = screenUp = undefined;
    }
    lastDrawn = performance.now();
    redraw();
  }

  /** Adds a reading to a smooth line, which gets a point once its time slot is over. */
  function average(reading: Point) {
    const slot = ({ time }: Point) => Math.floor((time - started) / POINT_MS);
    if (recent.length > 0 && slot(reading) !== slot(recent[0]!)) {
      points.push({
        time: started + (slot(recent[0]!) + 0.5) * POINT_MS,
        height: recent.reduce((sum, { height }) => sum + height, 0) / recent.length,
      });
      recent = [];
    }
    recent.push(reading);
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
      if (word === "") {
        // The first screen is just there.
        word = shownWord = nextWord;
        line = nextLine;
        redraw();
      } else {
        change(nextWord, nextLine);
      }
    },
    add({ time, acceleration }) {
      // A result covers the signal, so there is nothing more to draw.
      if (isResult(line)) return;
      if (!head) started = time;
      else if (!smooth) points.push(head);
      const old = Math.exp(((head?.time ?? time) - time) / SMOOTHING_MS);
      felt = felt ? add(scale(felt, old), scale(acceleration, 1 - old)) : acceleration;
      screenUp ??= screenSide(acceleration);
      const strength = length(felt);
      const facing = dot(felt, screenUp ?? { x: 0, y: 0, z: Math.sign(felt.z) }) / (strength || 1);
      const height = facing + PUSH_SHARE * (strength / GRAVITY - 1);
      head = { time, height: mix(1, height, easeInOut(Math.min(1, (time - started) / LEAVE_GROUND_MS))) };
      if (smooth) average(head);
      // Keep two points past the left edge, so the line still starts off screen.
      while (points.length > 2 && points[2]!.time < time - WINDOW_MS * 1.1) points.shift();
      redraw();
    },
  };
}

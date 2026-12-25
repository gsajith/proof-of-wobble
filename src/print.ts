import { followAttitude, LYING, onTurnedPage, squared, type Attitude } from "./attitude";
import type { Card } from "./card";
import { screenSide } from "./flip-detector";
import { clamp, easeInOut, easeWithWobble, mix } from "./ease";
import { drawLine, type Place } from "./line";
import type { Reading, Trace } from "./motion";
import { drawPhone } from "./phone-drawing";
import { look } from "./print-settings";
import { isResult, type Line, type SignalGraph } from "./signal-graph";
import { add, scale } from "./vector";
import { drawTurnedWord, drawWordIn, whenWordFontLoads } from "./word";
import { followWordTurn } from "./word-turn";

/** As in style.css. */
const INK = "#140A06";
const PAPER = "#ff5226";
const GRAVITY = 9.81;
/** The word's share of the canvas. The print has the rest. */
const WORD_SHARE = 0.3;
/** How long the word takes to turn away, and then to turn back as the next one. */
const WORD_MS = 170;
/** The print is kept in this many steps round the circle. */
const STEPS = 360;
/** The innermost ring, as a share of the outermost. */
const INNER = 0.52;
/** How far the rings go in when the phone is upside down, as a share of the outermost. */
const PINCH = 0.15;
/** The black disc under a result, as a share of the outermost ring. */
const DISC = 0.44;
/** Shows where the print will go. */
const FAINT = 0.17;
const RESULT_MS = 1000;
/** How long the last print takes to fade once a new attempt begins. */
const FADE_MS = 300;
/** Hides the sensors' noise in the small phone. */
const FOLLOW_MS = 45;

/** What the signal was at one step: gravity's share along each of the phone's axes. */
interface Step {
  x: number;
  y: number;
  z: number;
}
const FLAT: Step = { x: 0, y: 0, z: 1 };

const marks: Record<"check" | "cross", Place[][]> = {
  check: [[[0.12, 0.53], [0.4, 0.81], [0.9, 0.19]]],
  cross: [[[0.2, 0.2], [0.8, 0.8]], [[0.8, 0.2], [0.2, 0.8]]],
};

/** The first `share` of a path. */
function firstPart(path: Place[], share: number): Place[] {
  const lengths = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i]![0], y - path[i]![1]));
  let left = share * lengths.reduce((sum, length) => sum + length, 0);
  const part = [path[0]!];
  for (const [i, length] of lengths.entries()) {
    const [from, to] = [path[i]!, path[i + 1]!];
    const t = Math.min(1, left / length);
    part.push([mix(from[0], to[0], t), mix(from[1], to[1], t)]);
    left -= length;
    if (left <= 0) break;
  }
  return part;
}

/** A print: the signal so far, laid round a circle. */
interface Print {
  steps: Step[];
  /** The share of the circle that the sweep has passed. */
  gone: number;
}

/**
 * The poster with the signal drawn as a print. A sweep goes round the rings once in the countdown and
 * leaves them inked, bent by the phone's motion. A small phone in the middle moves as the real one
 * does, until the checkmark or the X takes its place. After a pass the page becomes the card.
 */
export function createPrint(canvas: HTMLCanvasElement, card: Card): SignalGraph & { redraw(): void } {
  const ctx = canvas.getContext("2d")!;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  let word = "";
  let shownWord = "";
  /** 1 is the whole word, 0 is turned away. */
  let wordOpen = 1;
  let line: Line = "ground";
  let resultAt = 0;

  let trace: Trace = [];
  let print: Print = { steps: [], gone: 0 };
  /** The readings in the step the sweep is at. */
  let sum = { step: -1, x: 0, y: 0, z: 0, count: 0 };
  let last: { print: Print; line: Line; at: number } | undefined;
  let sign: number | undefined;

  let follow = followAttitude();
  let attitude: Attitude = LYING;
  let shown = { ...LYING, lift: 0 };
  let turnWord = followWordTurn();
  let wordTurn = turnWord(LYING, 0);
  /** 1 is the whole phone, 0 is gone. */
  let phoneOpen = 1;

  let fontReady = false;
  let frame = 0;
  let lastDrawn = 0;

  function redraw() {
    frame ||= requestAnimationFrame(draw);
  }

  /** The signal a share of the way round a print. */
  function at({ steps, gone }: Print, share: number, closed: number): Step {
    if (steps.length === 0) return FLAT;
    const end = steps.at(-1)!;
    const recorded = (share: number) => steps[Math.min(steps.length - 1, Math.floor(share * STEPS))]!;
    const between = (a: Step, b: Step, t: number) => add(scale(a, 1 - t), scale(b, t));
    if (closed === 0 || gone >= 1) return recorded(share);
    if (look.spread) {
      // The last bit leads back to where the print began.
      const seam = clamp((share - 0.95) / 0.05, 0, 1);
      return between(recorded(share * mix(1, gone, closed)), steps[0]!, easeInOut(seam) * closed);
    }
    return share <= gone ? recorded(share) : between(end, steps[0]!, easeInOut((share - gone) / (1 - gone)));
  }

  /** Draws the rings from the top round to `end`. */
  function drawRings([cx, cy]: Place, radius: number, print: Print | undefined, end: number, closed = 0) {
    const width = (look.stroke * radius) / 165;
    const way = look.clockwise ? 1 : -1;
    for (let ring = 0; ring < look.rings; ring++) {
      const home = INNER + ((1 - INNER) * ring) / (look.rings - 1);
      const place = (share: number): Place => {
        const { x, y, z } = print ? at(print, share, closed) : FLAT;
        const pinch = clamp((1 - z) / 2, -0.15, 1.15) * PINCH;
        const sway = (clamp(y, -1.2, 1.2) * 0.06 + clamp(x, -1.2, 1.2) * 0.04) * Math.sin(ring * 0.45 + 0.6);
        const r = radius * clamp(home - look.bend * (pinch - sway), 0.2, 1.03);
        const angle = way * share * Math.PI * 2 - Math.PI / 2;
        return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r];
      };
      // Each ridge breaks twice, as in a real print.
      const half = 0.009 + 0.009 * (1 - ring / look.rings);
      const breaks = print
        ? [((ring * 1.93 + 0.7) % 5.2) + 0.2, ((ring * 3.1 + 2.6) % 5.2) + 0.2].map((at) => at / 5.7).sort((a, b) => a - b)
        : [];
      let from = 0;
      for (const to of [...breaks.map((at) => at - half), 1]) {
        const stop = Math.min(to, end);
        if (stop - from > 0.004) {
          const path = [place(from)];
          for (let step = Math.floor(from * STEPS) + 1; step < stop * STEPS; step++) path.push(place(step / STEPS));
          path.push(place(stop));
          // A closed ring runs on over its start. Two ends that only touch show a hairline.
          if (closed === 1 && stop === 1) path.push(place(1.004));
          drawLine(ctx, path, width);
        }
        from = Math.max(from, to + 2 * half);
      }
    }
  }

  function drawMark([cx, cy]: Place, radius: number, mark: "check" | "cross", t: number) {
    const calm = reducedMotion.matches;
    const grown = calm ? 1 : easeWithWobble(Math.min(1, t * 1.6));
    if (grown <= 0) return;
    const disc = (radius: number) => {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(0, radius), 0, Math.PI * 2);
      ctx.fill();
    };
    // Ridges that bent inwards stop short of the disc.
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    disc(radius * DISC * grown + look.stroke * 0.6);
    ctx.restore();
    // On the card the disc gives way to the foil seal under it, and the checkmark turns black.
    const sealed = mark === "check" && look.finish !== "streak" ? card.opened() : 0;
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * (1 - sealed);
    disc(radius * DISC * grown);
    ctx.globalAlpha = alpha;

    const drawn = calm ? 1 : easeInOut(clamp((t - 0.3) / 0.6, 0, 1));
    if (drawn === 0) return;
    ctx.save();
    const size = radius * DISC * 1.25;
    ctx.lineWidth = radius * DISC * 0.27;
    ctx.lineJoin = "miter";
    const stroke = () => {
      for (const path of marks[mark]) {
        ctx.beginPath();
        for (const [x, y] of firstPart(path, drawn)) ctx.lineTo(cx + (x - 0.5) * size, cy + (y - 0.5) * size);
        ctx.stroke();
      }
    };
    // Cut out of the disc, so that all that is on the canvas is ink.
    ctx.globalCompositeOperation = "destination-out";
    stroke();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = alpha * sealed;
    if (sealed) stroke();
    ctx.restore();
  }

  function draw() {
    frame = 0;
    const now = performance.now();
    const elapsed = Math.min(50, now - lastDrawn);
    lastDrawn = now;
    const calm = reducedMotion.matches;
    const dpr = Math.min(3, devicePixelRatio);
    const [width, height] = [canvas.clientWidth, canvas.clientHeight];
    const [pixelWidth, pixelHeight] = [Math.round(width * dpr), Math.round(height * dpr)];
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = ctx.strokeStyle = INK;

    const top = height * WORD_SHARE;
    // On the card the outermost ring ends at the margin, as the words do.
    const inside = (width - 2 * card.margin()) / (1 + look.stroke / 330);
    const middle: Place = [width / 2, (height + top) / 2 + 5];
    // On a very short canvas the outermost ring would run off the bottom edge.
    const fits = (height - middle[1] - 1) / (1 + look.stroke / 330);
    const radius = Math.min(mix(width * 0.92, inside, card.opened()) / 2, (height - top) * 0.465, fits);
    const result = isResult(line) ? Math.min(1, (now - resultAt) / RESULT_MS) : 0;
    const closed = line === "check" ? (calm ? 1 : easeInOut(Math.min(1, result / 0.6))) : 0;

    // A finished circle has nothing left to show the way for.
    ctx.globalAlpha = FAINT * (1 - closed);
    if (closed < 1) drawRings(middle, radius, undefined, 1);
    if (last) {
      const faded = (now - last.at) / FADE_MS;
      if (faded >= 1) last = undefined;
      else {
        ctx.globalAlpha = 1 - faded;
        const { line } = last;
        const closed = line === "check" ? 1 : 0;
        drawRings(middle, radius, last.print, closed || last.print.gone, closed);
        if (line === "check" || line === "cross") drawMark(middle, radius, line, 1);
      }
    }
    ctx.globalAlpha = 1;
    const end = mix(print.gone, 1, closed);
    if (end > 0) drawRings(middle, radius, print, end, closed);

    // The phone makes room for the result.
    phoneOpen = calm ? (isResult(line) ? 0 : 1) : clamp(phoneOpen + ((isResult(line) ? -1 : 1) * elapsed) / 200, 0, 1);
    const share = calm ? 1 : 1 - Math.exp(-elapsed / FOLLOW_MS);
    shown = {
      ...squared(
        add(scale(shown.up, 1 - share), scale(attitude.up, share)),
        add(scale(shown.ahead, 1 - share), scale(attitude.ahead, share)),
      ),
      held: attitude.held,
      lift: mix(shown.lift, attitude.held ? 1 : 0, calm ? 1 : 1 - Math.exp(-elapsed / 130)),
    };
    const pose = onTurnedPage(shown, screen.orientation?.angle);
    // From the same pose as the small phone, so the two always agree.
    wordTurn = turnWord(pose, elapsed);
    if (phoneOpen > 0) {
      const size = radius * 2 * look.phoneSize * easeInOut(phoneOpen);
      const view = { lift: shown.lift, follow: look.phoneFollow, camera: look.phoneCamera };
      drawPhone(ctx, middle, size, pose, view, { ink: INK, paper: PAPER });
    }
    if (line === "check" || line === "cross") drawMark(middle, radius, line, calm ? 1 : clamp((result - 0.15) / 0.85, 0, 1));

    // Turning the old word away can stop and go back, when its word is wanted again.
    wordOpen = clamp(wordOpen + (shownWord === word ? 1 : -1) * (elapsed / WORD_MS), 0, 1);
    if (wordOpen === 0) shownWord = word;
    if (fontReady) drawWord(width, top);

    card.inked({ x: middle[0], y: middle[1], radius: radius * DISC });
    const moving = Math.abs(shown.lift - (attitude.held ? 1 : 0)) > 0.01 || (phoneOpen > 0 && phoneOpen < 1);
    if (last || moving || shownWord !== word || wordOpen < 1 || (isResult(line) && result < 1)) redraw();
  }

  /** The word turns over with the phone, around the same axis. On the card it makes room for VERIFIED above it. */
  function drawWord(width: number, height: number) {
    const calm = reducedMotion.matches;
    const open = Math.sin((wordOpen * Math.PI) / 2);
    // WebKit remembers a word first drawn at no opacity as blank, and keeps drawing it blank.
    if (calm && open === 0) return;
    const turn = calm ? 1 : open;
    const room = height * 0.38 * card.opened();
    const box = { x: width / 2, width: width - 2 * card.margin() };
    ctx.save();
    if (calm) ctx.globalAlpha = open;
    if (room > 1) drawWordIn(ctx, "VERIFIED", { ...box, y: (room - 8) / 2, height: Math.max(1, room - 8), turn: 1 });
    const place = { ...box, y: (height + room) / 2, height: height - room, turn };
    // Lying flat, and with a result, the word is drawn as it is.
    if (calm || isResult(line) || wordTurn.open > 0.9995) drawWordIn(ctx, shownWord, place);
    else drawTurnedWord(ctx, shownWord, place, wordTurn);
    ctx.restore();
  }

  function startOver() {
    if (print.gone > 0) last = { print, line, at: performance.now() };
    print = { steps: [], gone: 0 };
    sum = { step: -1, x: 0, y: 0, z: 0, count: 0 };
    trace = [];
    sign = undefined;
    follow = followAttitude();
    turnWord = followWordTurn();
    attitude = LYING;
  }

  new ResizeObserver(redraw).observe(canvas);
  card.onZoom(redraw);
  whenWordFontLoads(() => {
    fontReady = true;
    redraw();
  });

  return {
    redraw,
    show(nextWord, nextLine) {
      if (word === "") shownWord = nextWord;
      word = nextWord;
      if (line !== nextLine) {
        if (isResult(nextLine)) resultAt = performance.now();
        else startOver();
        line = nextLine;
        if (line === "check") card.open(trace);
        else card.close();
      }
      lastDrawn = performance.now();
      redraw();
    },
    sweep(gone) {
      if (isResult(line)) return;
      print.gone = gone;
      redraw();
    },
    add(reading: Reading) {
      card.lean(reading);
      if (isResult(line)) return;
      trace.push(reading);
      attitude = follow(reading);
      sign ??= screenSide(reading.acceleration)?.z;
      const step = Math.min(STEPS - 1, Math.floor(print.gone * STEPS));
      if (step !== sum.step) sum = { step, x: 0, y: 0, z: 0, count: 0 };
      sum = { step, count: sum.count + 1, ...add(sum, scale(reading.acceleration, (sign ?? 1) / GRAVITY)) };
      // Steps that no reading fell in repeat the one before.
      while (print.steps.length < step) print.steps.push(print.steps.at(-1) ?? FLAT);
      print.steps[step] = scale(sum, 1 / sum.count);
      redraw();
    },
  };
}

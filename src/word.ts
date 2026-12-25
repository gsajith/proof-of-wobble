import fontUrl from "./fonts/big-shoulders.woff2";
import type { WordTurn } from "./word-turn";

const FACE = '900 200px "Big Shoulders"';

/** Where a word goes: the middle and the size of its box, and its turn, from 1 upright to -1 upside down. */
export interface WordBox {
  x: number;
  y: number;
  width: number;
  height: number;
  turn: number;
}

/**
 * Calls back once the big word's font is there. The word waits for it and is never drawn in another.
 * Waiting for the font file itself is the only sure way: WebKit's document.fonts.load() can answer
 * before the font has arrived.
 */
export const whenWordFontLoads = (ready: () => void) =>
  void new FontFace("Big Shoulders", `url(${fontUrl})`, { weight: "400 900" }).load().then((font) => {
    document.fonts.add(font);
    ready();
  });

/** Draws a word that fills its box edge to edge. */
export function drawWordIn(ctx: CanvasRenderingContext2D, word: string, { x, y, width, height, turn }: WordBox) {
  ctx.font = FACE;
  const box = ctx.measureText(word);
  const wide = box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
  const tall = box.actualBoundingBoxAscent;
  ctx.save();
  ctx.translate(x, y);
  // On edge the word is a thin bar, never nothing.
  ctx.scale(width / wide, (height / tall) * (Math.abs(turn) < 0.03 ? 0.03 : turn));
  ctx.fillText(word, box.actualBoundingBoxLeft - wide / 2, tall / 2);
  ctx.restore();
}

/** The view is this many times the word's size away. */
const DISTANCE = 1.5;
const STRIPS = 60;
let plate: { key: string; canvas: HTMLCanvasElement } | undefined;

/**
 * Draws a word that fills its box as a plate that turns with the phone: around its upright middle when
 * it goes sideways, and around its level middle when it goes end over end. The edge that is turned away
 * is smaller. `box.turn` still squashes it from top to bottom.
 */
export function drawTurnedWord(ctx: CanvasRenderingContext2D, word: string, box: WordBox, { sideways, open, away }: WordTurn) {
  const { x, y, width, height, turn } = box;
  const { a: scale } = ctx.getTransform();
  const [w, h] = [Math.ceil(width * scale), Math.ceil(height * scale)];
  if (w < 1 || h < 1) return;
  const key = [word, w, h].join();
  if (plate?.key !== key) {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    const on = canvas.getContext("2d")!;
    on.fillStyle = ctx.fillStyle;
    drawWordIn(on, word, { x: w / 2, y: h / 2, width: w, height: h, turn: 1 });
    plate = { key, canvas };
  }
  // On edge the word is a thin bar, never nothing.
  const thin = Math.abs(open) < 0.03 ? 0.03 : Math.abs(open);
  const flipped = open < 0 ? -1 : 1;
  const [across, along] = [1 + (thin - 1) * sideways, thin + (1 - thin) * sideways];
  const alongX = sideways > 0.5;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(alongX ? flipped : 1, (alongX ? 1 : flipped) * turn);
  // The nearest edge keeps its size, so that the word never leaves its box.
  const nearest = 1 - Math.abs(away) / 2 / DISTANCE;
  const near = (at: number) => nearest / (1 + (at * away) / DISTANCE);
  for (let i = 0; i < STRIPS; i++) {
    // From left to right, or from bottom to top.
    const [from, to] = [i / STRIPS - 0.5, (i + 1) / STRIPS - 0.5];
    const size = near((from + to) / 2);
    const [start, end] = [from * near(from), to * near(to)];
    if (alongX) {
      const [left, right] = [start * across * width, end * across * width];
      const tall = height * along * size;
      ctx.drawImage(plate.canvas, (i * w) / STRIPS, 0, w / STRIPS, h, left, -tall / 2, right - left + 0.4, tall);
    } else {
      const [low, high] = [-start * along * height, -end * along * height];
      const wide = width * across * size;
      ctx.drawImage(plate.canvas, 0, h - ((i + 1) * h) / STRIPS, w, h / STRIPS, -wide / 2, high, wide, low - high + 0.4);
    }
  }
  ctx.restore();
}

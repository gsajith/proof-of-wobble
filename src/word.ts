import fontUrl from "./fonts/big-shoulders.woff2";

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

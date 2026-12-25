import type { Reading } from "./motion";

/**
 * What the page draws under the word: nothing yet, a signal that can't start, the live signal, or a
 * result.
 */
export type Line = "ground" | "broken" | "signal" | "check" | "cross";

export const isResult = (line: Line) => line === "check" || line === "cross";

/** The big word, and the live drawing of the signal under it. print.ts draws it. */
export interface SignalGraph {
  /** Changes the word and the line, each moving from what it was. A new line forgets the signal so far. */
  show(word: string, line: Line): void;
  /** Draws one more reading at the end of the signal. */
  add(reading: Reading): void;
  /** Hears the share of the countdown that has gone, many times a second. */
  sweep(gone: number): void;
}

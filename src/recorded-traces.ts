import type { Trace } from "./motion";
import handHeldLevel from "./traces/hand-held-level.json";
import table from "./traces/table.json";

/** Saved with ?trace on Gautham's iPhone on 2026-12-24. Neither has a flip in it. */
export const recordedTraces = {
  /** Lying on a table. */
  table,
  /** Held level in the hand, as if it were on a table. */
  "hand-held-level": handHeldLevel,
} satisfies Record<string, Trace>;

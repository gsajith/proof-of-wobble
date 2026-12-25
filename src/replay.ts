import type { MotionSource, Trace } from "./motion";
import { recordedTraces } from "./recorded-traces";
import { fakes, flips, tilts } from "./synthetic-traces";

const traces: Record<string, Trace> = { ...flips, ...tilts, ...fakes, ...recordedTraces };

/**
 * A motion source that plays the named trace at its recorded speed, with its first `skipMs` at once.
 * After it come the readings of `then`, if there is one. For development and previews only.
 */
export function replay(name: string, skipMs = 0, then?: MotionSource): MotionSource {
  const trace = traces[name];
  if (!trace) throw new Error(`No trace "${name}". Choose one of: ${Object.keys(traces).join(", ")}`);
  return {
    async requestAccess() {
      // Refused or not, the trace plays. Without a tap it always is.
      await then?.requestAccess();
      return "granted";
    },
    listen(onReading) {
      const start = performance.now() - skipMs;
      let next = 0;
      let stop: (() => void) | undefined;
      const timer = setInterval(() => {
        const played = performance.now() - start;
        while (next < trace.length && trace[next]!.time - trace[0]!.time <= played) onReading(trace[next++]!);
        if (next === trace.length) {
          clearInterval(timer);
          stop = then?.listen(onReading);
        }
      }, 16);
      return () => {
        clearInterval(timer);
        stop?.();
      };
    },
  };
}

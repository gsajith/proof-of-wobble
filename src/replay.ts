import type { MotionSource, Trace } from "./motion";
import { recordedTraces } from "./recorded-traces";
import { fakes, flips } from "./synthetic-traces";

const traces: Record<string, Trace> = { ...flips, ...fakes, ...recordedTraces };

/**
 * A motion source that plays the named trace at its recorded speed, with its first `skipMs` at once.
 * For development and previews only.
 */
export function replay(name: string, skipMs = 0): MotionSource {
  const trace = traces[name];
  if (!trace) throw new Error(`No trace "${name}". Choose one of: ${Object.keys(traces).join(", ")}`);
  return {
    requestAccess: async () => "granted",
    listen(onReading) {
      const start = performance.now() - skipMs;
      let next = 0;
      const timer = setInterval(() => {
        const played = performance.now() - start;
        while (next < trace.length && trace[next]!.time - trace[0]!.time <= played) onReading(trace[next++]!);
        if (next === trace.length) clearInterval(timer);
      }, 16);
      return () => clearInterval(timer);
    },
  };
}

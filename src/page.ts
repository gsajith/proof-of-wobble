import type { Axes, MotionSource, Reading, Trace } from "./motion";
import { saveTrace } from "./save-trace";

/** How long to wait for the first reading before deciding there are no motion sensors. */
const FIRST_READING_TIMEOUT_MS = 3000;

const messages = {
  ready: "Tap Start, then allow motion access.",
  asking: "Allow motion access to continue.",
  refused:
    "Motion access was refused. Tap Start and choose Allow. " +
    "If your browser doesn't ask again, close this tab and open the page in a new tab. " +
    "If it still doesn't ask, quit the browser and open it again.",
  unsupported: "No motion sensors found. Open this page on an iPhone. Already on one? Reload the page.",
  live: "Move your phone. The numbers follow it.",
};

const saveResults = {
  shared: "Trace shared.",
  cancelled: "",
  copied: "Trace copied to the clipboard.",
  failed: "Could not save the trace. Tap Save trace to try again.",
};

/**
 * Runs the page in index.html. Without a source, the browser has no motion events.
 * Returns a function that ends the attempt and unhooks the page.
 */
export function startPage(source: MotionSource | undefined, { canSaveTrace = false } = {}) {
  const element = (id: string) => document.getElementById(id)!;
  const start = element("start");
  const live = element("live");
  const save = element("save");
  const saveResult = element("save-result");

  const unhook = new AbortController();
  const { signal } = unhook;
  let attempt: AbortController | undefined;

  function show(state: keyof typeof messages) {
    element("message").textContent = messages[state];
    start.hidden = state === "asking" || state === "unsupported" || state === "live";
    live.hidden = state !== "live";
  }

  function endAttempt(next: "ready" | "refused" | "unsupported") {
    attempt?.abort();
    attempt = undefined;
    show(next);
  }

  function begin(source: MotionSource) {
    // First, before anything else: iPhone browsers only allow this directly in a tap.
    const access = source.requestAccess();
    const current = new AbortController();
    attempt = current;
    show("asking");
    void access.then((answer) => {
      if (current.signal.aborted) return;
      if (answer === "refused") endAttempt("refused");
      else watch(source, current.signal);
    });
  }

  function watch(source: MotionSource, ended: AbortSignal) {
    const trace: Trace = [];
    const timeout = setTimeout(() => endAttempt("unsupported"), FIRST_READING_TIMEOUT_MS);
    const stop = source.listen((reading) => {
      if (trace.length === 0) {
        clearTimeout(timeout);
        saveResult.textContent = "";
        show("live");
      }
      trace.push(reading);
      showReading(trace);
    });
    ended.addEventListener("abort", () => {
      clearTimeout(timeout);
      stop();
    });
    save.onclick = async () => {
      saveResult.textContent = saveResults[await saveTrace(trace)];
    };
  }

  function showReading(trace: Trace) {
    const { acceleration, rotationRate } = trace.at(-1)!;
    element("acceleration").textContent = formatAxes(acceleration, 1);
    element("rotation").textContent = formatAxes(rotationRate, 0);
    element("rate").textContent = readingsPerSecond(trace).toFixed(0);
  }

  function leave() {
    if (attempt) endAttempt("ready");
  }

  save.hidden = !canSaveTrace;
  if (source) start.addEventListener("click", () => begin(source), { signal });
  element("start-over").addEventListener("click", leave, { signal });
  // Locking the phone hides the page too.
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState === "hidden") leave();
    },
    { signal },
  );
  window.addEventListener("pagehide", leave, { signal });
  show(source ? "ready" : "unsupported");

  return () => {
    leave();
    unhook.abort();
  };
}

function formatAxes({ x, y, z }: Axes, digits: number) {
  return `x ${x.toFixed(digits)}, y ${y.toFixed(digits)}, z ${z.toFixed(digits)}`;
}

/** The average rate over the last second of the trace. */
function readingsPerSecond(trace: Trace) {
  const last = trace.at(-1)!;
  const first = trace.findLastIndex((reading: Reading) => last.time - reading.time > 1000) + 1;
  const elapsed = last.time - trace[first]!.time;
  return elapsed > 0 ? ((trace.length - 1 - first) * 1000) / elapsed : 0;
}

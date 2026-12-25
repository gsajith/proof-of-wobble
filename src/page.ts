import { createFlipDetector, type FlipProgress } from "./flip-detector";
import type { MotionSource, Trace } from "./motion";
import { saveTrace } from "./save-trace";
import type { Line, SignalGraph } from "./signal-graph";

/** How long to wait for the first reading before deciding there are no motion sensors. */
const FIRST_READING_TIMEOUT_MS = 3000;

type PageState = "ready" | "asking" | "refused" | "unsupported" | FlipProgress;

interface Screen {
  /** The big word on the poster. */
  word: string;
  line: Line;
  /** For screen readers, which can't read the word. */
  title: string;
  instruction: string;
  button?: string;
}

const screens: Record<PageState, Screen> = {
  ready: {
    word: "FLAT",
    line: "ground",
    title: "Lay your phone flat",
    instruction: "Put your phone down, screen up. Then tap Start.",
    button: "Start",
  },
  asking: {
    word: "ALLOW",
    line: "ground",
    title: "Allow motion access",
    instruction: "Allow motion access to continue.",
    button: "Start over",
  },
  refused: {
    word: "ALLOW",
    line: "broken",
    title: "Allow motion access",
    instruction:
      "Motion access was refused. Try again, then tap Allow. " +
      "If your browser doesn't ask, quit it and open this page again.",
    button: "Try again",
  },
  unsupported: {
    word: "PHONE",
    line: "broken",
    title: "This needs a phone",
    instruction: "No motion sensors found. Open this page on a phone. Already on one? Reload the page.",
  },
  "waiting for rest": {
    word: "FLAT",
    line: "signal",
    title: "Lay your phone flat",
    instruction: "Lay it on a table, screen up, and keep it still.",
    button: "Start over",
  },
  watching: {
    word: "FLIP",
    line: "signal",
    title: "Flip your phone",
    instruction: "Pick it up. Turn the screen to the floor. Turn it back.",
    button: "Start over",
  },
  "upside down": {
    word: "FLIP",
    line: "signal",
    title: "Keep flipping",
    instruction: "Screen to the floor, then back up to you.",
    button: "Start over",
  },
  // Plain until the checkmark moment is built (issue #8).
  passed: {
    word: "FLIP",
    line: "signal",
    title: "Flip check",
    instruction: "You passed. You're human.",
    button: "Go again",
  },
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
export function startPage(
  source: MotionSource | undefined,
  graph: SignalGraph,
  { canSaveTrace = false } = {},
) {
  const element = (id: string) => document.getElementById(id)!;
  const button = element("button");
  const save = element("save");
  const saveResult = element("save-result");

  const unhook = new AbortController();
  const { signal } = unhook;
  let attempt: AbortController | undefined;
  let state: PageState;

  function show(next: PageState) {
    const screen = screens[next];
    state = next;
    graph.show(screen.word, screen.line);
    element("title").textContent = screen.title;
    element("instruction").textContent = screen.instruction;
    button.textContent = screen.button ?? "";
    button.hidden = !screen.button;
    button.classList.toggle("quiet", underWay(next));
    const hasTrace = screen.line === "signal";
    save.hidden = !canSaveTrace || !hasTrace;
    if (!hasTrace) saveResult.textContent = "";
  }

  function endAttempt(next: "ready" | "refused" | "unsupported") {
    attempt?.abort();
    attempt = undefined;
    show(next);
  }

  function begin(source: MotionSource) {
    // First, before anything else: iPhone browsers only allow this directly in a tap.
    const access = source.requestAccess();
    // After a pass, the last attempt is still reading the sensors.
    attempt?.abort();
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
    const detect = createFlipDetector();
    // Before the first reading, so the page stops asking for access as soon as it has it.
    let progress: FlipProgress = "waiting for rest";
    show(progress);
    const timeout = setTimeout(() => endAttempt("unsupported"), FIRST_READING_TIMEOUT_MS);
    const stop = source.listen((reading) => {
      if (trace.length === 0) clearTimeout(timeout);
      // Readings keep coming after a pass, so a saved trace holds the whole movement.
      trace.push(reading);
      const next = detect(reading);
      // Only on a change, so VoiceOver reads each message once.
      if (next !== progress) show(next);
      progress = next;
      graph.add(reading);
    });
    ended.addEventListener("abort", () => {
      clearTimeout(timeout);
      stop();
    });
    save.onclick = async () => {
      saveResult.textContent = saveResults[await saveTrace(trace)];
    };
  }

  function leave() {
    if (attempt) endAttempt("ready");
  }

  // One button for every state, so VoiceOver's focus stays on it when its label changes.
  if (source) button.addEventListener("click", () => (underWay(state) ? leave() : begin(source)), { signal });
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

/** An attempt has begun and has not passed, so the button is the way out. */
const underWay = (state: PageState) =>
  state === "asking" || state === "waiting for rest" || state === "watching" || state === "upside down";

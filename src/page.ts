import { createFlipDetector, limits, type FlipProgress } from "./flip-detector";
import type { MotionSource, Reading, Trace } from "./motion";
import { saveTrace } from "./save-trace";
import type { Line, SignalGraph } from "./signal-graph";

/** How long to wait for the first reading before deciding there are no motion sensors. */
const FIRST_READING_TIMEOUT_MS = 3000;

/** Decided, but not shown yet. The page stays as it is, without the countdown. */
type Undisclosed = "flipped" | "too late";
type PageState = "ready" | "asking" | "refused" | "unsupported" | Exclude<FlipProgress, Undisclosed>;

interface Screen {
  /** The big word on the poster. */
  word: string;
  line: Line;
  /** For screen readers, which can't read the word. */
  title: string;
  /** What the page says under the word. A pass says how long it took. */
  instruction: string;
  button?: string;
}

const screens: Record<PageState, Screen> = {
  ready: {
    word: "HELLO",
    line: "ground",
    title: "Hello",
    instruction: "You can prove you're human by moving your phone.",
    button: "Start",
  },
  asking: {
    word: "ALLOW",
    line: "signal",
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
  passed: {
    word: "HUMAN",
    line: "check",
    title: "You're human",
    instruction: "",
    button: "Go again",
  },
  failed: {
    word: "NOPE",
    line: "cross",
    title: "No flip",
    get instruction() {
      return `No flip in ${limits.flipMs / 1000} seconds. Try it again.`;
    },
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
  const action = element("action");
  const countdown = element("countdown");
  const save = element("save");
  const saveResult = element("save-result");

  const unhook = new AbortController();
  const { signal } = unhook;
  let attempt: AbortController | undefined;
  let state: PageState | undefined;
  let startedAt = 0;
  let flippedAt = 0;
  /** What happens when the attempt's countdown runs out. */
  let timeUp = () => {};

  /** New text comes in with a new element, so the CSS plays its entrance. */
  function write(id: string, text: string) {
    if (element(id).textContent === text) return;
    const words = document.createElement("span");
    words.textContent = text;
    element(id).replaceChildren(words);
  }

  function show(next: PageState) {
    const screen = screens[next];
    // The screen faces the floor. Nobody would see the text come in.
    element("message").classList.toggle("unseen", next === "upside down");
    state = next;
    // Before the text, which can change the canvas's size.
    graph.show(screen.word, screen.line);
    element("title").textContent = screen.title;
    const seconds = ((flippedAt - startedAt) / 1000).toFixed(1);
    write("instruction", next === "passed" ? `Passed in ${seconds} seconds.` : screen.instruction);
    write("button", screen.button ?? "");
    action.hidden = !screen.button;
    button.classList.toggle("quiet", underWay(next));
    countdown.hidden = !underWay(next);
    const hasTrace = screen.line === "signal" || next === "passed" || next === "failed";
    save.hidden = !canSaveTrace || !hasTrace;
    if (!hasTrace) saveResult.textContent = "";
  }

  function endAttempt(next: "ready" | "refused" | "unsupported" | "failed") {
    attempt?.abort();
    attempt = undefined;
    show(next);
  }

  function begin(source: MotionSource) {
    // First, before anything else: iPhone browsers only allow this directly in a tap.
    const access = source.requestAccess();
    // After a result, the last attempt is still reading the sensors.
    attempt?.abort();
    const current = new AbortController();
    attempt = current;
    startedAt = performance.now();
    show("asking");
    timeUp = () => {
      endAttempt("failed");
      // Without access there were no readings to save.
      save.hidden = true;
    };
    countDown(current.signal);
    void access.then((answer) => {
      if (current.signal.aborted) return;
      if (answer === "refused") endAttempt("refused");
      else watch(source, current.signal);
    });
  }

  /** Drains the bar from now until the time is up, at one pace whatever the phone does. */
  function countDown(ended: AbortSignal) {
    const start = performance.now();
    const drain = () => {
      if (ended.aborted) return;
      const left = Math.max(0, 1 - (performance.now() - start) / limits.flipMs);
      countdown.style.setProperty("--left", String(left));
      graph.sweep?.(1 - left);
      if (left > 0) requestAnimationFrame(drain);
      else timeUp();
    };
    drain();
  }

  function watch(source: MotionSource, ended: AbortSignal) {
    const trace: Trace = [];
    const detect = createFlipDetector();
    // Before the first reading, so the page stops asking for access as soon as it has it.
    let progress: FlipProgress = "waiting for rest";
    show(progress);
    let timeIsUp = false;
    function follow(reading: Reading) {
      const next = detect(reading, timeIsUp);
      // Only on a change, so VoiceOver reads each message once.
      if (next !== progress) {
        // A pass is shown a moment after the flip is done.
        if (next === "flipped" || (next === "passed" && progress !== "flipped")) flippedAt = performance.now();
        if (next === "flipped" || next === "too late") countdown.hidden = true;
        else show(next);
        // The resting start is done, or the flip is.
        if ((progress === "waiting for rest" && next === "watching") || next === "passed") tick();
      }
      progress = next;
    }
    timeUp = () => {
      timeIsUp = true;
      // Not left to the next reading, in case none comes.
      const last = trace.at(-1);
      if (last) follow(last);
    };
    const timeout = setTimeout(() => endAttempt("unsupported"), FIRST_READING_TIMEOUT_MS);
    const stop = source.listen((reading) => {
      if (trace.length === 0) clearTimeout(timeout);
      // Readings keep coming after a result, so a saved trace holds the whole movement.
      trace.push(reading);
      follow(reading);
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
  if (source) {
    button.addEventListener(
      "click",
      () => {
        if (underWay(state)) return leave();
        begin(source);
        tick();
      },
      { signal },
    );
    // Still inside the tap, so it can ask for motion access.
    element("haptic").addEventListener(
      "click",
      () => {
        button.click();
        // Screen readers don't know about the switch, so it never keeps the focus a mouse gives it.
        element("haptic").blur();
      },
      { signal },
    );
  }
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

/**
 * A short vibration, on browsers that let a page ask for one. iPhone browsers don't. There the only
 * tick is the system's own, when a finger lands on the switch that covers the button in index.html.
 */
const tick = () => navigator.vibrate?.(15);

/** An attempt has begun and has no result, so the button is the way out. */
const underWay = (state: PageState | undefined) =>
  state === "asking" || state === "waiting for rest" || state === "watching" || state === "upside down";

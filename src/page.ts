import { createFlipDetector, type FlipProgress } from "./flip-detector";
import type { MotionSource, Trace } from "./motion";
import { saveTrace } from "./save-trace";
import type { Line, SignalGraph } from "./signal-graph";
import type { Moment, ThumbPad } from "./thumb-pad";

/** How long to wait for the first reading before deciding there are no motion sensors. */
const FIRST_READING_TIMEOUT_MS = 3000;

/** Decided, but not shown yet. The page stays as it is, without the countdown. */
type Undisclosed = "flipped" | "too late";
/** `hold` comes only with a thumb pad: the page waits for the thumb, and the flip can already happen. */
type PageState = "ready" | "asking" | "refused" | "unsupported" | "hold" | Exclude<FlipProgress, Undisclosed>;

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
  hold: {
    word: "HOLD",
    line: "signal",
    title: "Hold the pad",
    instruction: "Put your thumb on the black pad and keep it there.",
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
    instruction: "One flip, over and back.",
    button: "Go again",
  },
  failed: {
    word: "NOPE",
    line: "cross",
    title: "No flip",
    instruction: "No flip in 15 seconds. Try it again.",
    button: "Go again",
  },
};

/** Instead of the usual instruction while the thumb is on the pad. */
const flipHolding = "Keep holding. Pick it up, screen to the floor and back.";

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
  { canSaveTrace = false, pad }: { canSaveTrace?: boolean; pad?: ThumbPad } = {},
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
    write("instruction", pad && next === "watching" ? flipHolding : screen.instruction);
    write("button", screen.button ?? "");
    const isResult = next === "passed" || next === "failed";
    // The pad stays under a thumb that is still down after a result, or the phone could not tick.
    // Go again takes its place when the thumb lifts.
    const letGo = isResult && !!pad?.held;
    const flipping = next === "hold" || next === "watching" || next === "upside down";
    pad?.show(letGo ? "let go" : flipping ? "hold" : "hidden");
    action.hidden = !screen.button || letGo;
    button.classList.toggle("quiet", underWay(next));
    countdown.hidden = !flipping;
    const hasTrace = screen.line === "signal" || isResult;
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
    // After a result, the last attempt is still reading the sensors.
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
    /** Down from before the phone was upside down until the flip was done. Nothing requires it yet. */
    let thumbHeldThrough = false;
    /** How long after each moment the thumb moved, which is when an iPhone ticks. */
    const ticksAfter: number[] = [];

    function showProgress() {
      if (progress === "flipped" || progress === "too late") countdown.hidden = true;
      else show(progress === "watching" && pad && !pad.held ? "hold" : progress);
      if (pad && canSaveTrace && (progress === "passed" || progress === "failed")) {
        const ticks = ticksAfter.map((ms) => `${Math.round(ms)} ms`).join(", ") || "none";
        saveResult.textContent = `Thumb held through the flip: ${thumbHeldThrough ? "yes" : "no"}. Ticks due after: ${ticks}.`;
      }
    }
    if (pad) {
      // A lift never ends the attempt: a thumb slips, and iOS can end a touch by itself.
      pad.onHold = (held) => {
        if (!held && progress === "upside down") thumbHeldThrough = false;
        if (progress !== "watching" && progress !== "passed" && progress !== "failed") return;
        showProgress();
        if (held && progress === "watching") tick("FLIP");
      };
      pad.onTick = (after) => {
        ticksAfter.push(after);
        showProgress();
      };
    }
    const timeout = setTimeout(() => endAttempt("unsupported"), FIRST_READING_TIMEOUT_MS);
    const stop = source.listen((reading) => {
      if (trace.length === 0) clearTimeout(timeout);
      // Readings keep coming after a result, so a saved trace holds the whole movement.
      trace.push(reading);
      const { progress: next, timeLeft } = detect(reading);
      countdown.style.setProperty("--left", String(timeLeft));
      // Only on a change, so VoiceOver reads each message once.
      if (next !== progress) {
        const last = progress;
        progress = next;
        if (next === "upside down") thumbHeldThrough = !!pad?.held;
        showProgress();
        // The resting start is done, or the flip is.
        if (next === "passed") tick("HUMAN");
        else if (last === "waiting for rest") tick("FLIP");
        else if (pad && next === "failed") tick("NOPE");
      }
      graph.add(reading);
    });
    ended.addEventListener("abort", () => {
      clearTimeout(timeout);
      stop();
      if (pad) pad.onHold = pad.onTick = () => {};
    });
    save.onclick = async () => {
      saveResult.textContent = saveResults[await saveTrace(trace)];
    };
  }

  function tick(moment: Moment) {
    vibrate();
    pad?.tick(moment);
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
        vibrate();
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
 * tick is the system's own, when a finger lands on the switch that covers the button in index.html, or
 * when a thumb shifts on the pad in thumb-pad.ts.
 */
const vibrate = () => navigator.vibrate?.(15);

/** An attempt has begun and has no result, so the button is the way out. */
const underWay = (state: PageState | undefined) =>
  state === "asking" ||
  state === "waiting for rest" ||
  state === "hold" ||
  state === "watching" ||
  state === "upside down";

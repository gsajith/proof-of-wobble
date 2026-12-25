import { afterEach, beforeEach, expect, test, vi } from "vitest";
import html from "../index.html?raw";
import { fakes, flips } from "./synthetic-traces";
import { createFlipDetector } from "./flip-detector";
import type { MotionSource, Reading, Trace } from "./motion";
import { startPage } from "./page";
import { recordedTraces } from "./recorded-traces";
import { replay as replayNamed } from "./replay";
import type { SignalGraph } from "./signal-graph";

const reading = (time: number): Reading => ({
  time,
  acceleration: { x: 0.12, y: -0.5, z: -9.81 },
  rotationRate: { x: 1, y: -22.25, z: 300 },
});
/** One second of readings, 20 ms apart. */
const trace: Trace = Array.from({ length: 51 }, (_, i) => reading(1000 + i * 20));

const element = (id: string) => document.getElementById(id)!;
const shown = (id: string) => element(id).closest("[hidden]") === null;
const message = () => element("message").textContent;
/** What the one button offers, or nothing while it is hidden. */
const button = () => (shown("button") ? element("button").textContent : undefined);

/** Stands in for the canvas: keeps the line and the readings the page asked for. */
const drawn = { line: "", readings: [] as Reading[] };
const graph: SignalGraph = {
  show(_, line) {
    // A result covers the signal. Any other change of line starts it afresh.
    if (line !== drawn.line && line !== "check" && line !== "cross") drawn.readings = [];
    drawn.line = line;
  },
  add: (reading) => void drawn.readings.push(reading),
  setSmooth: () => {},
};
/** Lets the permission answer reach the page. */
const settle = () => vi.advanceTimersByTimeAsync(0);

/** A motion source that replays `trace` as soon as the page listens. */
function replay(trace: Trace, access: "granted" | "refused" = "granted") {
  return {
    stop: vi.fn(),
    requestAccess: vi.fn<MotionSource["requestAccess"]>(async () => access),
    listen(onReading: (reading: Reading) => void) {
      trace.forEach(onReading);
      return this.stop;
    },
  };
}

function leavePage() {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
}

let closePage: () => void;
function open(source: MotionSource | undefined, options?: { canSaveTrace: boolean }) {
  closePage = startPage(source, graph, options);
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
});
afterEach(() => {
  closePage();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("permission is requested in the Start tap itself, and not before it", () => {
  const source = replay(trace);
  open(source);
  expect(source.requestAccess).not.toHaveBeenCalled();

  element("button").click();
  // Nothing has been awaited since the tap.
  expect(source.requestAccess).toHaveBeenCalledOnce();
});

test("once access is granted, the signal graph gets every reading without a second tap", async () => {
  open(replay(trace));
  expect(drawn.line).not.toBe("signal");
  element("button").click();
  await settle();

  expect(drawn.line).toBe("signal");
  expect(drawn.readings).toEqual(trace);
});

test("refusing access explains how to allow it and leaves a way to try again", async () => {
  open(replay([], "refused"));
  element("button").click();
  await settle();

  expect(message()).toMatch(/refused/);
  expect(message()).toMatch(/quit it/);
  expect(button()).toBe("Try again");
  expect(drawn.line).not.toBe("signal");
});

test("a browser without motion events is sent to a phone, with no Start button", () => {
  open(undefined);
  expect(message()).toMatch(/on a phone/);
  expect(button()).toBeUndefined();
});

test("the page asks for the resting start as soon as access is granted, before any reading", async () => {
  open(byHand().source);
  element("button").click();
  expect(message()).toMatch(/allow/i);
  await settle();
  expect(message()).toMatch(/keep it still/);
});

test("a browser that sends no readings is sent to a phone", async () => {
  const source = replay([]);
  open(source);
  element("button").click();
  await vi.advanceTimersByTimeAsync(3000);

  expect(message()).toMatch(/on a phone/);
  expect(button()).toBeUndefined();
  expect(source.stop).toHaveBeenCalled();
});

test("an attempt with readings outlasts the wait for the first one", async () => {
  open(replay(trace));
  element("button").click();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(drawn.line).toBe("signal");
});

test.each([
  ["leaving the page", leavePage],
  ["closing the page", () => window.dispatchEvent(new Event("pagehide"))],
  ["Start over", () => element("button").click()],
])("%s ends the attempt and returns to ready", async (_, leave) => {
  const source = replay(trace);
  open(source);
  element("button").click();
  await settle();
  leave();

  expect(source.stop).toHaveBeenCalled();
  expect(drawn.line).not.toBe("signal");
  expect(button()).toBe("Start");
});

test("a tap on the switch over the button counts as a tap on the button", () => {
  const source = replay(trace);
  open(source);
  element("haptic").click();
  expect(source.requestAccess).toHaveBeenCalledOnce();
});

test("access granted after the page was left does not start an attempt", async () => {
  open(replay(trace));
  element("button").click();
  leavePage();
  await settle();
  expect(drawn.line).not.toBe("signal");
  expect(button()).toBe("Start");
});

/** A motion source whose readings the test sends by hand. */
function byHand() {
  const listeners = new Set<(reading: Reading) => void>();
  const source: MotionSource = {
    requestAccess: async () => "granted",
    listen(onReading) {
      listeners.add(onReading);
      return () => listeners.delete(onReading);
    },
  };
  return { source, listeners, send: (trace: Trace) => trace.forEach((r) => listeners.forEach((l) => l(r))) };
}

test("the page asks for the resting start, then the flip, then says it passed", async () => {
  const { source, send } = byHand();
  const flip = flips["long-edge"];
  open(source);
  element("button").click();
  await settle();
  send(flip.slice(0, 1));
  expect(message()).toMatch(/flat/);
  send(flip.slice(1, 60));
  expect(message()).toMatch(/screen to the floor/);
  expect(button()).toBe("Start over");

  // Halfway through, the phone turns the page sideways.
  send(flip.slice(60, 140));
  window.dispatchEvent(new Event("orientationchange"));
  window.dispatchEvent(new Event("resize"));
  send(flip.slice(140));
  expect(message()).toMatch(/You're human/);
});

test("a phone held level in the hand is asked to go on a table", async () => {
  open(replay(recordedTraces["hand-held-level"]));
  element("button").click();
  await settle();
  expect(message()).toMatch(/on a table/);
});

test("after passing, Go again starts a new attempt that needs its own flip", async () => {
  const { source, send, listeners } = byHand();
  open(source);
  element("button").click();
  await settle();
  send(flips["long-edge"]);
  expect(button()).toBe("Go again");

  element("button").click();
  await settle();
  expect(listeners.size).toBe(1);
  expect(drawn.readings).toEqual([]);
  send(flips["long-edge"].slice(0, 60));
  expect(message()).not.toMatch(/You're human/);
  send(flips["long-edge"].slice(60));
  expect(message()).toMatch(/You're human/);
});

test("a phone that can vibrate does so at Start, after the resting start and on the pass", async () => {
  const vibrate = vi.fn();
  vi.stubGlobal("navigator", { vibrate });
  const { source, send } = byHand();
  const flip = flips["long-edge"];
  open(source);
  element("button").click();
  await settle();
  expect(vibrate).toHaveBeenCalledTimes(1);
  send(flip.slice(0, 60));
  expect(vibrate).toHaveBeenCalledTimes(2);
  send(flip.slice(60));
  expect(vibrate).toHaveBeenCalledTimes(3);
  vi.unstubAllGlobals();
});

const share = () => Number(element("countdown").style.getPropertyValue("--left"));

/** Sends a trace at its own pace, and its last second again and again until `ms` have passed. */
async function play(send: (trace: Trace) => void, trace: Trace, ms: number) {
  const tail = trace.slice(-50);
  for (let t = 0, i = 0; t < ms; t += 1000 / 60, i++) {
    send([{ ...(trace[i] ?? tail[i % tail.length]!), time: t }]);
    await vi.advanceTimersByTimeAsync(1000 / 60);
  }
}

test.each([
  ["stays on the table", fakes.rest],
  ["is held in the hand", recordedTraces["hand-held-level"]],
  ["is picked up and held", fakes["no-flip"]],
  ["is put back down", fakes.partial],
])("the attempt fails 15 seconds after the tap on Start when the phone %s", async (_, trace) => {
  const { source, send } = byHand();
  open(source);
  element("button").click();
  await settle();
  await play(send, trace, 14_900);
  expect(shown("countdown")).toBe(true);
  expect(message()).not.toMatch(/no flip/i);
  await vi.advanceTimersByTimeAsync(200);
  expect(message()).toMatch(/no flip in 15 seconds/i);
  expect(shown("countdown")).toBe(false);
});

test("the time also runs while the browser asks for access, and a late answer changes nothing", async () => {
  let allow = (_: "granted") => {};
  const { source, listeners } = byHand();
  open({ ...source, requestAccess: () => new Promise((resolve) => (allow = resolve)) }, { canSaveTrace: true });
  element("button").click();
  expect(shown("countdown")).toBe(true);
  await vi.advanceTimersByTimeAsync(15_050);
  expect(message()).toMatch(/no flip/i);
  expect(shown("save")).toBe(false);
  allow("granted");
  await settle();
  expect(listeners.size).toBe(0);
  expect(message()).toMatch(/no flip/i);
});

test("the countdown bar falls linearly from the tap on Start, and never refills", async () => {
  const { source, send } = byHand();
  open(source);
  expect(shown("countdown")).toBe(false);
  element("button").click();
  await settle();
  expect(share()).toBe(1);
  // Picked up, half turned and put back down, which is a new resting start.
  const start = performance.now();
  const errors: number[] = [];
  const measure = () => errors.push(Math.abs(share() - (1 - (performance.now() - start) / 15_000)));
  await play((trace) => (send(trace), measure()), fakes.partial, 14_900);
  expect(errors.length).toBeGreaterThan(800);
  // Two frames' worth.
  expect(Math.max(...errors)).toBeLessThan(0.0025);
});

test("the countdown goes as soon as the flip is done, before the page says so", async () => {
  const { source, send } = byHand();
  open(source);
  element("button").click();
  await settle();
  const flip = flips["long-edge"];
  const detect = createFlipDetector();
  const done = flip.findIndex((reading) => detect(reading) === "flipped");
  send(flip.slice(0, done));
  expect(shown("countdown")).toBe(true);
  send(flip.slice(done, done + 1));
  expect(shown("countdown")).toBe(false);
  expect(message()).not.toMatch(/You're human/);
});

test("a fail says why, and Go again starts a new attempt that can pass", async () => {
  const { source, send } = byHand();
  open(source);
  element("button").click();
  await settle();
  send(fakes["no-flip"].slice(0, 100));
  await vi.advanceTimersByTimeAsync(15_050);
  expect(drawn.line).toBe("cross");
  expect(message()).toMatch(/no flip in 15 seconds/i);
  expect(button()).toBe("Go again");

  element("button").click();
  await settle();
  send(flips["long-edge"]);
  expect(drawn.line).toBe("check");
});

test("starting over partway through a flip needs a whole new flip", async () => {
  const { source, send } = byHand();
  const flip = flips["long-edge"];
  open(source);
  element("button").click();
  await settle();
  send(flip.slice(0, 140));
  element("button").click();
  element("button").click();
  await settle();
  send(flip.slice(140));
  expect(message()).not.toMatch(/You're human/);
});

test("Save trace appears only when asked for, and shares the readings so far", async () => {
  open(replay(trace));
  element("button").click();
  await settle();
  expect(shown("save")).toBe(false);
  closePage();

  const writeText = vi.fn(async (_: string) => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  open(replay(trace), { canSaveTrace: true });
  element("button").click();
  await settle();
  expect(shown("save")).toBe(true);
  element("save").click();
  await settle();
  expect(JSON.parse(writeText.mock.calls[0]![0])).toEqual(trace);
  expect(element("save-result").textContent).toMatch(/copied/i);
  vi.unstubAllGlobals();
});

const named = (traces: Record<string, Trace>, passes: boolean) =>
  Object.entries(traces).map(([name, trace]) => ({ name, trace, passes }));

test.each([...named(flips, true), ...named(fakes, false)])(
  "replaying $name through the page passes: $passes",
  async ({ name, trace, passes }) => {
    const source = replayNamed(name);
    const played = vi.fn<(reading: Reading) => void>();
    open({
      ...source,
      listen: (onReading) =>
        source.listen((reading) => {
          played(reading);
          onReading(reading);
        }),
    });
    element("button").click();
    // A second past the end of the trace.
    await vi.advanceTimersByTimeAsync(trace.at(-1)!.time - trace[0]!.time + 1000);

    // A fake that never played would not pass either.
    expect(played).toHaveBeenCalledTimes(trace.length);
    expect(drawn.readings).toEqual(trace);
    expect(message()?.includes("You're human")).toBe(passes);
  },
);

test("a saved trace holds the readings that came after the pass", async () => {
  const writeText = vi.fn(async (_: string) => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const { source, send } = byHand();
  const flip = flips["long-edge"];
  const after = trace.map((r) => ({ ...r, time: flip.at(-1)!.time + r.time }));
  open(source, { canSaveTrace: true });
  element("button").click();
  await settle();
  send(flip);
  expect(message()).toMatch(/You're human/);
  send(after);
  element("save").click();
  await settle();

  expect(JSON.parse(writeText.mock.calls[0]![0])).toEqual([...flip, ...after]);
  vi.unstubAllGlobals();
});

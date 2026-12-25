import { afterEach, beforeEach, expect, test, vi } from "vitest";
import html from "../index.html?raw";
import { fakes, flips } from "./synthetic-traces";
import type { MotionSource, Reading, Trace } from "./motion";
import { startPage } from "./page";
import { recordedTraces } from "./recorded-traces";
import { replay as replayNamed } from "./replay";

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
  closePage = startPage(source, options);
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

  element("start").click();
  // Nothing has been awaited since the tap.
  expect(source.requestAccess).toHaveBeenCalledOnce();
});

test("once access is granted, the live numbers appear without a second tap", async () => {
  open(replay(trace));
  expect(shown("live")).toBe(false);
  element("start").click();
  await settle();

  expect(shown("live")).toBe(true);
  expect(element("acceleration").textContent).toBe("x 0.1, y -0.5, z -9.8");
  expect(element("rotation").textContent).toBe("x 1, y -22, z 300");
  expect(element("rate").textContent).toBe("50");
});

test("refusing access explains how to allow it and leaves a way to try again", async () => {
  open(replay([], "refused"));
  element("start").click();
  await settle();

  expect(message()).toMatch(/refused/);
  expect(message()).toMatch(/quit the browser/);
  expect(shown("start")).toBe(true);
  expect(shown("live")).toBe(false);
});

test("a browser without motion events is sent to an iPhone, with no Start button", () => {
  open(undefined);
  expect(message()).toMatch(/iPhone/);
  expect(shown("start")).toBe(false);
});

test("a browser that sends no readings is sent to an iPhone", async () => {
  const source = replay([]);
  open(source);
  element("start").click();
  await vi.advanceTimersByTimeAsync(3000);

  expect(message()).toMatch(/iPhone/);
  expect(shown("start")).toBe(false);
  expect(source.stop).toHaveBeenCalled();
});

test("an attempt with readings outlasts the wait for the first one", async () => {
  open(replay(trace));
  element("start").click();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(shown("live")).toBe(true);
});

test.each([
  ["leaving the page", leavePage],
  ["closing the page", () => window.dispatchEvent(new Event("pagehide"))],
  ["Start over", () => element("start-over").click()],
])("%s ends the attempt and returns to ready", async (_, leave) => {
  const source = replay(trace);
  open(source);
  element("start").click();
  await settle();
  leave();

  expect(source.stop).toHaveBeenCalled();
  expect(shown("live")).toBe(false);
  expect(shown("start")).toBe(true);
});

test("access granted after the page was left does not start an attempt", async () => {
  open(replay(trace));
  element("start").click();
  leavePage();
  await settle();
  expect(shown("live")).toBe(false);
  expect(shown("start")).toBe(true);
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
  element("start").click();
  await settle();
  send(flip.slice(0, 1));
  expect(message()).toMatch(/flat/);
  send(flip.slice(1, 60));
  expect(message()).toMatch(/upside down/);
  expect(shown("start")).toBe(false);

  // Halfway through, the phone turns the page sideways.
  send(flip.slice(60, 140));
  window.dispatchEvent(new Event("orientationchange"));
  window.dispatchEvent(new Event("resize"));
  send(flip.slice(140));
  expect(message()).toMatch(/passed/);
});

test("a phone held level in the hand is asked to go on a table", async () => {
  open(replay(recordedTraces["hand-held-level"]));
  element("start").click();
  await settle();
  expect(message()).toMatch(/on a table/);
});

test("after passing, Go again starts a new attempt that needs its own flip", async () => {
  const { source, send, listeners } = byHand();
  open(source);
  element("start").click();
  await settle();
  send(flips["long-edge"]);
  expect(element("start").textContent).toBe("Go again");

  element("start").click();
  await settle();
  expect(listeners.size).toBe(1);
  send(flips["long-edge"].slice(0, 60));
  expect(message()).not.toMatch(/passed/);
  send(flips["long-edge"].slice(60));
  expect(message()).toMatch(/passed/);
});

test("starting over partway through a flip needs a whole new flip", async () => {
  const { source, send } = byHand();
  const flip = flips["long-edge"];
  open(source);
  element("start").click();
  await settle();
  send(flip.slice(0, 140));
  element("start-over").click();
  element("start").click();
  await settle();
  send(flip.slice(140));
  expect(message()).not.toMatch(/passed/);
});

test("Save trace appears only when asked for, and shares the readings so far", async () => {
  open(replay(trace));
  element("start").click();
  await settle();
  expect(shown("save")).toBe(false);
  closePage();

  const writeText = vi.fn(async (_: string) => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  open(replay(trace), { canSaveTrace: true });
  element("start").click();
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
    element("start").click();
    // A second past the end of the trace.
    await vi.advanceTimersByTimeAsync(trace.at(-1)!.time - trace[0]!.time + 1000);

    // A fake that never played would not pass either.
    expect(played).toHaveBeenCalledTimes(trace.length);
    expect(message()?.includes("passed")).toBe(passes);
  },
);

test("a saved trace holds the readings that came after the pass", async () => {
  const writeText = vi.fn(async (_: string) => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const { source, send } = byHand();
  const flip = flips["long-edge"];
  const after = trace.map((r) => ({ ...r, time: flip.at(-1)!.time + r.time }));
  open(source, { canSaveTrace: true });
  element("start").click();
  await settle();
  send(flip);
  expect(message()).toMatch(/passed/);
  send(after);
  element("save").click();
  await settle();

  expect(JSON.parse(writeText.mock.calls[0]![0])).toEqual([...flip, ...after]);
  vi.unstubAllGlobals();
});

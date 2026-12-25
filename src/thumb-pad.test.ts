import { afterEach, beforeEach, expect, test, vi } from "vitest";
import html from "../index.html?raw";
import type { MotionSource, Reading, Trace } from "./motion";
import { startPage } from "./page";
import { recordedTraces } from "./recorded-traces";
import { fakes, flips } from "./synthetic-traces";
import { createThumbPad, thumbSettings, type ThumbPad } from "./thumb-pad";

const WIDTH = 300;
const element = (id: string) => document.getElementById(id)!;
const shown = (id: string) => element(id).closest("[hidden]") === null;
const message = () => element("message").textContent;
const unseen = () => element("pad").querySelector("input")!;

/** Sends what a finger at `clientX` sends. Browsers don't let a script make real touches. */
function touch(type: "touchstart" | "touchmove" | "touchend" | "touchcancel", clientX = 150, identifier = 7) {
  const event = Object.assign(new Event(type, { bubbles: true }), { changedTouches: [{ identifier, clientX }] });
  unseen().dispatchEvent(event);
}
/** Whether a thumb at `x` is past the middle of the switch, as WebKit would see it. */
const past = (x: number) => x > parseFloat(unseen().style.left) + WIDTH / 2;

const usual = structuredClone(thumbSettings);
let pad: ThumbPad;
beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(WIDTH);
  pad = createThumbPad(element("action"));
});
afterEach(() => {
  Object.assign(thumbSettings, structuredClone(usual));
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("the thumb crosses the switch's middle only when a tick was asked for, however far it drifts", () => {
  touch("touchstart", 150);
  vi.advanceTimersByTime(1000);
  for (const x of [150, 20, 290]) {
    touch("touchmove", x);
    expect(past(x)).toBe(false);
  }
  pad.tick("HUMAN");
  vi.advanceTimersByTime(0);
  touch("touchmove", 288);
  expect(past(288)).toBe(true);
  touch("touchmove", 10);
  expect(past(10)).toBe(true);
});

test("a tick asked for as the thumb lands waits until WebKit follows the thumb", () => {
  touch("touchstart");
  pad.tick("FLIP");
  vi.advanceTimersByTime(200);
  touch("touchmove");
  expect(past(150)).toBe(false);
  vi.advanceTimersByTime(100);
  expect(past(150)).toBe(true);
});

test("a second moment before the thumb has shifted does not undo the first one's tick", () => {
  const onTick = vi.fn();
  pad.onTick = onTick;
  touch("touchstart");
  vi.advanceTimersByTime(1000);
  pad.tick("FLIP");
  vi.advanceTimersByTime(50);
  pad.tick("HUMAN");
  vi.advanceTimersByTime(80);
  expect(past(150)).toBe(true);
  touch("touchmove");
  touch("touchmove");
  // Counted from the later moment.
  expect(onTick.mock.calls).toEqual([[80]]);
});

test("a moment can have several ticks, or none", () => {
  Object.assign(thumbSettings, { ticks: 3, gapMs: 100 });
  thumbSettings.moments.NOPE = false;
  const onTick = vi.fn();
  pad.onTick = onTick;
  const shiftFor = (ms: number) => {
    for (let at = 0; at < ms; at += 10) {
      vi.advanceTimersByTime(10);
      touch("touchmove");
    }
  };
  touch("touchstart");
  vi.advanceTimersByTime(1000);
  pad.tick("NOPE");
  shiftFor(1000);
  expect(onTick).not.toHaveBeenCalled();
  pad.tick("HUMAN");
  shiftFor(1000);
  expect(onTick).toHaveBeenCalledTimes(3);
});

test("a lift leaves nothing to tick, and the next touch gets a new switch", () => {
  touch("touchstart");
  const first = unseen();
  vi.advanceTimersByTime(1000);
  pad.tick("FLIP");
  touch("touchend");
  expect(first.disabled).toBe(true);
  expect(pad.held).toBe(false);
  vi.advanceTimersByTime(1000);
  expect(unseen()).not.toBe(first);
  touch("touchstart");
  vi.advanceTimersByTime(1000);
  expect(past(150)).toBe(false);
});

test("a second finger neither replaces the thumb nor lifts it", () => {
  touch("touchstart", 150, 1);
  touch("touchstart", 50, 2);
  touch("touchend", 50, 2);
  expect(pad.held).toBe(true);
  touch("touchend", 150, 1);
  expect(pad.held).toBe(false);
});

/** Opens the page as ?thumb does and taps Start. Returns how to send readings. */
async function start(canSaveTrace = false) {
  let onReading: (reading: Reading) => void;
  const source: MotionSource = {
    requestAccess: async () => "granted",
    listen(listener) {
      onReading = listener;
      return () => {};
    },
  };
  startPage(source, { show() {}, add() {} }, { pad, canSaveTrace });
  expect(shown("pad")).toBe(false);
  element("button").click();
  await vi.advanceTimersByTimeAsync(0);
  return (trace: Trace) => trace.forEach((reading) => onReading(reading));
}
const flip = flips["long-edge"];

test("after the resting start the page asks for the thumb, then for the flip", async () => {
  const send = await start();
  expect(shown("pad")).toBe(false);
  send(flip.slice(0, 60));
  expect(message()).toMatch(/put your thumb/i);
  expect(shown("pad")).toBe(true);
  expect(shown("countdown")).toBe(true);
  touch("touchstart");
  expect(message()).toMatch(/keep holding/i);
  touch("touchend");
  expect(message()).toMatch(/put your thumb/i);
});

test("the pad stays under the thumb after a pass, and Go again comes when it lifts", async () => {
  const send = await start(true);
  send(flip.slice(0, 60));
  touch("touchstart");
  send(flip.slice(60));
  expect(message()).toMatch(/You're human/);
  expect(shown("pad")).toBe(true);
  expect(shown("button")).toBe(false);
  touch("touchend");
  expect(shown("pad")).toBe(false);
  expect(element("button").textContent).toBe("Go again");
  expect(shown("button")).toBe(true);
  expect(element("save-result").textContent).toMatch(/through the flip: yes/);
});

test.each(["touchend", "touchcancel"] as const)(
  "a %s in the middle of the flip does not end the attempt, and is remembered",
  async (end) => {
    const send = await start(true);
    send(flip.slice(0, 60));
    touch("touchstart");
    send(flip.slice(60, 140));
    touch(end);
    touch("touchstart");
    send(flip.slice(140));
    expect(message()).toMatch(/You're human/);
    expect(element("save-result").textContent).toMatch(/through the flip: no/);
  },
);

test("a flip without the thumb still passes", async () => {
  const send = await start();
  send(flip);
  expect(message()).toMatch(/You're human/);
  expect(element("button").textContent).toBe("Go again");
  expect(shown("button")).toBe(true);
});

const cheats = { ...fakes, ...recordedTraces } as Record<string, Trace>;
test.each(Object.keys(cheats).filter((name) => !(name in flips)))("holding the pad through %s does not pass", async (name) => {
  const send = await start();
  touch("touchstart");
  send(cheats[name]!);
  expect(message()).not.toMatch(/You're human/);
});

test("a phone that can vibrate also does so when the page asks for the flip, and on a fail", async () => {
  const vibrate = vi.fn();
  vi.stubGlobal("navigator", { vibrate });
  const send = await start();
  expect(vibrate).toHaveBeenCalledTimes(1);
  send(fakes["no-flip"].slice(0, 60));
  expect(vibrate).toHaveBeenCalledTimes(2);
  touch("touchstart");
  expect(vibrate).toHaveBeenCalledTimes(3);
  send(fakes["no-flip"].slice(60));
  expect(message()).toMatch(/no flip in 15 seconds/i);
  expect(vibrate).toHaveBeenCalledTimes(4);
});

import { afterEach, expect, test, vi } from "vitest";
import type { Reading } from "./motion";
import { phoneMotion } from "./phone-motion";

afterEach(() => vi.unstubAllGlobals());

function sendMotion(fields: object) {
  const event = Object.assign(new Event("devicemotion"), fields);
  Object.defineProperty(event, "timeStamp", { value: 1200 });
  window.dispatchEvent(event);
}

const moving = {
  accelerationIncludingGravity: { x: 1, y: 2, z: -9.8 },
  rotationRate: { alpha: 10, beta: 20, gamma: 30 },
};

test("a motion event becomes a reading, with alpha, beta and gamma as x, y and z", () => {
  const readings: Reading[] = [];
  const stop = phoneMotion.listen((reading) => readings.push(reading));
  sendMotion(moving);
  stop();
  sendMotion(moving);

  expect(readings).toEqual([
    { time: 1200, acceleration: { x: 1, y: 2, z: -9.8 }, rotationRate: { x: 10, y: 20, z: 30 } },
  ]);
});

test.each([
  ["no fields", { accelerationIncludingGravity: null, rotationRate: null }],
  [
    "empty axes",
    {
      accelerationIncludingGravity: { x: null, y: null, z: null },
      rotationRate: { alpha: null, beta: null, gamma: null },
    },
  ],
  ["no gyroscope", { ...moving, rotationRate: null }],
  ["no accelerometer", { ...moving, accelerationIncludingGravity: null }],
])("an event with %s is not a reading", (_, fields) => {
  const onReading = vi.fn();
  const stop = phoneMotion.listen(onReading);
  sendMotion(fields);
  stop();
  expect(onReading).not.toHaveBeenCalled();
});

test.each([
  ["granted", () => Promise.resolve("granted"), "granted"],
  ["denied", () => Promise.resolve("denied"), "refused"],
  ["rejected", () => Promise.reject(new DOMException("", "NotAllowedError")), "refused"],
])("a permission request that is %s", async (_, requestPermission, expected) => {
  vi.stubGlobal("DeviceMotionEvent", { requestPermission });
  expect(await phoneMotion.requestAccess()).toBe(expected);
});

test("the browser is asked at once, while the tap still counts", () => {
  const requestPermission = vi.fn(async () => "granted");
  vi.stubGlobal("DeviceMotionEvent", { requestPermission });
  void phoneMotion.requestAccess();
  expect(requestPermission).toHaveBeenCalledOnce();
});

test("a browser that needs no permission grants access", async () => {
  vi.stubGlobal("DeviceMotionEvent", {});
  expect(await phoneMotion.requestAccess()).toBe("granted");
});

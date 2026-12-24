import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Trace } from "./motion";
import { saveTrace } from "./save-trace";

const trace: Trace = [
  { time: 5, acceleration: { x: 0, y: 0, z: -9.8 }, rotationRate: { x: 1, y: 2, z: 3 } },
];
const writeText = vi.fn();

function stubBrowser(share?: (data: ShareData) => Promise<void>) {
  vi.stubGlobal("navigator", {
    clipboard: { writeText },
    ...(share && { share, canShare: () => true }),
  });
}

beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

test("the share sheet gets the trace as a file that reads back unchanged", async () => {
  const share = vi.fn(async (_: ShareData) => {});
  stubBrowser(share);

  expect(await saveTrace(trace)).toBe("shared");
  const file = share.mock.calls[0]![0].files![0]!;
  expect(JSON.parse(await file.text())).toEqual(trace);
  expect(writeText).not.toHaveBeenCalled();
});

test("closing the share sheet copies nothing", async () => {
  stubBrowser(() => Promise.reject(new DOMException("", "AbortError")));
  expect(await saveTrace(trace)).toBe("cancelled");
  expect(writeText).not.toHaveBeenCalled();
});

test("without a share sheet, the trace is copied", async () => {
  stubBrowser();
  expect(await saveTrace(trace)).toBe("copied");
  expect(JSON.parse(writeText.mock.calls[0]![0])).toEqual(trace);
});

test("a share sheet that fails falls back to copying", async () => {
  stubBrowser(() => Promise.reject(new DOMException("", "DataError")));
  expect(await saveTrace(trace)).toBe("copied");
});

test("when copying fails too, the result says so", async () => {
  stubBrowser();
  writeText.mockRejectedValue(new DOMException("", "NotAllowedError"));
  expect(await saveTrace(trace)).toBe("failed");
});

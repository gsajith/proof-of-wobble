// @vitest-environment node
import { chromium, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, expect, test } from "vitest";

// A canvas cuts off what is drawn past its edge, and no element's size shows it. The word and the
// line run off the sides on purpose, so only the bottom row is checked.

let server: ViteDevServer;
let browser: Browser;
beforeAll(async () => {
  [server, browser] = await Promise.all([
    createServer({ logLevel: "silent", server: { port: 0 } }).then((server) => server.listen()),
    // The Chrome already on the machine. GitHub's Ubuntu runners have one too.
    chromium.launch({ channel: "chrome" }),
  ]);
}, 30_000);
afterAll(() => Promise.all([browser?.close(), server?.close()]));

test.concurrent.each([
  [375, 553],
  [390, 664],
  [430, 840],
])(
  "at %ix%i nothing touches the canvas's bottom row, from Start through the pass",
  { timeout: 20_000 },
  async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 3 });
    await page.goto(`${server.resolvedUrls!.local[0]}?replay=long-edge`);
    const seen = await page.evaluate(async () => {
      const canvas = document.querySelector("canvas")!;
      const ctx = canvas.getContext("2d")!;
      const inked = (top: number, rows: number) =>
        ctx.getImageData(0, top, canvas.width, rows).data.some((value, i) => i % 4 === 3 && value > 0);
      const seen = { signalFrames: 0, framesAtBottom: 0, passedFrames: 0 };
      // Half a second past the pass, frame by frame.
      while (seen.passedFrames < 30) {
        await new Promise(requestAnimationFrame);
        if (document.getElementById("message")!.textContent.includes("passed")) seen.passedFrames++;
        if (inked(Math.floor(canvas.height * 0.8), 1)) seen.signalFrames++;
        if (inked(canvas.height - 1, 1)) seen.framesAtBottom++;
      }
      return seen;
    });
    // The flip reached the lower part of the canvas, so the check looked at a drawn graph.
    expect(seen.signalFrames).toBeGreaterThan(0);
    expect(seen.framesAtBottom).toBe(0);
  },
);

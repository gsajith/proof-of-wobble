// @vitest-environment node
import { chromium, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, expect, test } from "vitest";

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

// A canvas cuts off what is drawn past its edge, and no element's size shows it. The word and the
// line run off the sides on purpose, so only the bottom row is checked.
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

// WebKit leaves a wedge of a thick line empty where two of its points nearly touch. Chrome doesn't, so
// this looks for the points and not for the wedge.
test.concurrent("a live signal that comes unevenly gives a line whose points never nearly touch", { timeout: 20_000 }, async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  await page.goto(server.resolvedUrls!.local[0]!);
  const seen = await page.evaluate(async () => {
    const seen = { pieces: 0, shortest: Infinity };
    let at = [0, 0];
    const go = (x: number, y: number) => {
      seen.pieces++;
      seen.shortest = Math.min(seen.shortest, Math.hypot(x - at[0]!, y - at[1]!));
      at = [x, y];
    };
    const { moveTo, lineTo, quadraticCurveTo } = CanvasRenderingContext2D.prototype;
    Object.assign(CanvasRenderingContext2D.prototype, {
      moveTo(this: CanvasRenderingContext2D, x: number, y: number) {
        at = [x, y];
        moveTo.call(this, x, y);
      },
      lineTo(this: CanvasRenderingContext2D, x: number, y: number) {
        go(x, y);
        lineTo.call(this, x, y);
      },
      quadraticCurveTo(this: CanvasRenderingContext2D, cx: number, cy: number, x: number, y: number) {
        go(x, y);
        quadraticCurveTo.call(this, cx, cy, x, y);
      },
    });

    document.getElementById("button")!.click();
    // A hand tilting the phone, sent as sensor events: some late, some two at once.
    const waits = [16, 3, 25, 16, 9, 40];
    for (let i = 0; i < 100; i++) {
      await new Promise((done) => setTimeout(done, waits[i % waits.length]));
      for (let event = 0; event <= i % 3; event++) {
        const tilt = Math.sin(i / 8) * 0.6 + Math.sin(i * 1.7) * 0.05;
        window.dispatchEvent(
          new DeviceMotionEvent("devicemotion", {
            accelerationIncludingGravity: { x: 9.81 * Math.sin(tilt), y: 0, z: -9.81 * Math.cos(tilt) },
            rotationRate: { alpha: 0, beta: 0, gamma: 0 },
          }),
        );
      }
    }
    return seen;
  });
  expect(seen.pieces).toBeGreaterThan(100);
  expect(seen.shortest).toBeGreaterThan(2);
});

/** Not the module of the same name that the dev server makes for the import. */
const fontFile = "**/big-shoulders.woff2";

test.concurrent("the big word is never drawn in another font", { timeout: 20_000 }, async () => {
  const page = await browser.newPage();
  await page.addInitScript(() => {
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (...word) {
      document.body.dataset.drawn = "";
      fillText.apply(this, word);
    };
  });
  const drawn = page.locator("body[data-drawn]");
  let sendFont = () => {};
  const held = new Promise<void>((send) => (sendFont = send));
  await page.route(fontFile, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(server.resolvedUrls!.local[0]!, { waitUntil: "commit" });
  await page.getByRole("button", { name: "Start" }).waitFor();
  await page.waitForTimeout(500);
  expect(await drawn.count()).toBe(0);

  sendFont();
  await drawn.waitFor({ state: "attached" });
});

test.concurrent("the big word stays away when its font can't be loaded", { timeout: 20_000 }, async () => {
  const page = await browser.newPage();
  await page.route(fontFile, (route) => route.abort());
  await page.addInitScript(() => {
    CanvasRenderingContext2D.prototype.fillText = () => void (document.body.dataset.drawn = "");
  });
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.getByRole("button", { name: "Start" }).waitFor();
  await page.waitForTimeout(500);
  expect(await page.locator("body[data-drawn]").count()).toBe(0);
});

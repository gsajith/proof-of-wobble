// @vitest-environment node
import { chromium, webkit, type Browser } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, expect, test } from "vitest";

let server: ViteDevServer;
let browser: Browser;
beforeAll(async () => {
  [server, browser] = await Promise.all([
    createServer({ logLevel: "silent", server: { port: 0 } }).then((server) => server.listen()),
    // The Chrome already on the machine. GitHub's Ubuntu runners have one too. WEBKIT=1 uses
    // Playwright's WebKit instead, which draws as iPhones do.
    process.env.WEBKIT ? webkit.launch() : chromium.launch({ channel: "chrome" }),
  ]);
}, 30_000);
afterAll(() => Promise.all([browser?.close(), server?.close()]), 30_000);

// A canvas cuts off what is drawn past its edge, and no element's size shows it.
const sizes = [
  [320, 454],
  [375, 553],
  [390, 664],
  [430, 840],
];
const endings = [
  ["the checkmark", "?replay=long-edge", "You're human"],
  ["the X", "?replay=wobbly-no-flip&tune&countdown=5", "No flip in"],
] as const;
test.concurrent.each(sizes.flatMap(([width, height]) => endings.map((ending) => [width!, height!, ...ending] as const)))(
  "at %ix%i nothing touches the canvas's bottom row, from Start through %s",
  async (width, height, _, query, message) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 3 });
    await page.goto(server.resolvedUrls!.local[0]! + query);
    const seen = await page.evaluate(async (message) => {
      const canvas = document.querySelector("canvas")!;
      const ctx = canvas.getContext("2d")!;
      const inked = (top: number, rows: number) =>
        ctx.getImageData(0, top, canvas.width, rows).data.some((value, i) => i % 4 === 3 && value > 0);
      const seen = { framesAtBottom: 0, resultInLowerPart: false };
      let end = Infinity;
      // Three seconds past the result, frame by frame, while a pass becomes the card.
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame);
        if (end === Infinity && document.getElementById("message")!.textContent.includes(message)) {
          end = performance.now() + 3000;
        }
        if (inked(canvas.height - 1, 1)) seen.framesAtBottom++;
      }
      seen.resultInLowerPart = inked(Math.floor(canvas.height * 0.85), 1);
      return seen;
    }, message);
    // The mark reached the lower part of the canvas, so the check looked at a finished mark.
    expect(seen).toEqual({ framesAtBottom: 0, resultInLowerPart: true });
  },
);

// WebKit remembers a word first drawn at no opacity as blank. Chrome doesn't, so this looks for the cause.
test.concurrent("with reduced motion the word is never drawn at no opacity", async () => {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (...word) {
      const { least = "1" } = document.body.dataset;
      Object.assign(document.body.dataset, { least: Math.min(Number(least), this.globalAlpha), last: this.globalAlpha });
      fillText.apply(this, word);
    };
  });
  await page.goto(`${server.resolvedUrls!.local[0]!}?replay=long-edge`);
  await page.getByText("Passed in").waitFor();
  await page.waitForTimeout(1000);
  const { least, last } = await page.evaluate(() => ({ ...document.body.dataset }));
  expect(Number(least)).toBeGreaterThan(0);
  // The words did fade.
  expect(Number(least)).toBeLessThan(1);
  expect(Number(last)).toBe(1);
});

test.concurrent("only ?tune shows the tuning panel", async () => {
  const page = await browser.newPage();
  for (const [query, panels] of [["", 0], ["?tune", 1]] as const) {
    await page.goto(server.resolvedUrls!.local[0]! + query);
    await page.getByRole("button", { name: "Start" }).waitFor();
    expect(await page.locator("#tune").count()).toBe(panels);
  }
});

/** Not the module of the same name that the dev server makes for the import. */
const fontFile = "**/big-shoulders.woff2";

test.concurrent("the big word is never drawn in another font", async () => {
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

test.concurrent("the big word stays away when its font can't be loaded", async () => {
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

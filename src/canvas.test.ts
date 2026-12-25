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
afterAll(() => Promise.all([browser?.close(), server?.close()]));

// A canvas cuts off what is drawn past its edge, and no element's size shows it. The word and the
// line run off the sides on purpose, so only the bottom row is checked.
const sizes = [
  [375, 553],
  [390, 664],
  [430, 840],
];
const endings = [
  ["the checkmark", "?replay=long-edge", "human"],
  ["the X", "?replay=no-flip&skip=15", "No flip in"],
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
      // Two seconds past the result, frame by frame: it waits for the phone to settle, then moves.
      while (performance.now() < end) {
        await new Promise(requestAnimationFrame);
        if (end === Infinity && document.getElementById("message")!.textContent.includes(message)) {
          end = performance.now() + 2000;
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

/** What `openGraph` adds to the page. */
interface Driven {
  graph: { show(word: string, line: string): void };
  /** Sends the graph readings with this much gravity along z, turning at `rate`, for this long. */
  hold(z: number, ms: number, rate?: number): void;
  /** Each word drawn, and how see-through it was. */
  words: { word: string; opacity: number }[];
}
declare const window: Window & typeof globalThis & Driven;

/** Opens the page with a canvas and a graph that the test drives itself. */
async function openGraph(options = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, ...options });
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.addScriptTag({
    type: "module",
    content: `
      import { createSignalGraph } from "/src/signal-graph.ts";
      const { fillText } = CanvasRenderingContext2D.prototype;
      const old = document.querySelector("canvas");
      const canvas = old.cloneNode();
      old.replaceWith(canvas);
      window.words = [];
      canvas.getContext("2d").fillText = function (word, ...place) {
        words.push({ word, opacity: this.globalAlpha });
        fillText.call(this, word, ...place);
      };
      let time = 0;
      window.hold = (z, ms, rate = 0) => {
        for (const end = time + ms; time < end; time += 16) {
          graph.add({ time, acceleration: { x: 0, y: 0, z }, rotationRate: { x: rate, y: 0, z: 0 } });
        }
      };
      window.graph = createSignalGraph(canvas);`,
  });
  await page.waitForFunction(() => window.graph);
  return page;
}

test.concurrent.each(["check", "cross"])("a %s waits until the screen is up and the phone has slowed down", async (mark) => {
  const page = await openGraph();
  await page.evaluate((mark) => {
    window.graph.show("FLIP", "signal");
    window.hold(-9.81, 400);
    window.hold(9.81, 400);
    window.graph.show("DONE", mark);
  }, mark);
  const wordAfter = async (z: number, rate: number) => {
    await page.evaluate(([z, rate]) => window.hold(z!, 400, rate), [z, rate]);
    // Longer than a word takes to change.
    await page.waitForTimeout(600);
    return page.evaluate(() => window.words.at(-1)?.word);
  };
  expect(await wordAfter(9.81, 0)).toBe("FLIP"); // Screen to the floor.
  expect(await wordAfter(-9.81, 200)).toBe("FLIP"); // Turning.
  expect(await wordAfter(-9.81, 0)).toBe("DONE");
});

test.concurrent("an attempt begun before the last result has shown starts the signal afresh", async () => {
  const page = await openGraph();
  const right = await page.evaluate(async () => {
    window.graph.show("FLIP", "signal");
    window.hold(-9.81, 20_000);
    window.graph.show("DONE", "cross");
    window.graph.show("FLAT", "signal");
    await new Promise((done) => setTimeout(done, 1000));
    const canvas = document.querySelector("canvas")!;
    const row = canvas.getContext("2d")!.getImageData(0, Math.floor(canvas.height * 0.6), canvas.width, 1).data;
    let right = 0;
    for (let i = 3; i < row.length; i += 4) if (row[i]) right = (i - 3) / 4;
    return right / canvas.width;
  });
  expect(right).toBeGreaterThan(0);
  expect(right).toBeLessThan(0.3);
});

test.concurrent("the head is a right-angled point with no seam or step where it joins the line", async () => {
  const page = await openGraph({ deviceScaleFactor: 3 });
  /** For each column of the line's last 40 px: where its ink starts and ends, and any gap inside it. */
  const columns = await page.evaluate(async () => {
    window.graph.show("FLIP", "signal");
    window.hold(-9.81, 20_000);
    await new Promise((done) => setTimeout(done, 1000));
    const canvas = document.querySelector("canvas")!;
    const [width, top, rows] = [canvas.width, Math.floor(canvas.height * 0.54), Math.floor(canvas.height * 0.3)];
    const { data } = canvas.getContext("2d")!.getImageData(0, top, width, rows);
    const opacity = (x: number, y: number) => data[(y * width + x) * 4 + 3]!;
    const columns = [];
    const tip = Math.round(width * 0.85);
    for (let x = tip - 120; x < tip - 3; x++) {
      const inked = Array.from({ length: rows }, (_, y) => y).filter((y) => opacity(x, y) > 127);
      const [start, end] = [inked[0]!, inked.at(-1)!];
      let gap = false;
      for (let y = start + 1; y < end; y++) gap ||= opacity(x, y) < 250;
      columns.push({ start, end, gap });
    }
    return columns;
  });
  expect(columns.some(({ gap }) => gap)).toBe(false);
  // The line is 120 rows thick at 3x, and its point narrows by two rows a column over the last 60.
  for (const [i, { start, end }] of columns.entries()) {
    expect(Math.abs(end - start + 1 - Math.min(120, 2 * (columns.length + 3 - i)))).toBeLessThan(6);
    if (i > 0) expect(Math.max(start - columns[i - 1]!.start, columns[i - 1]!.end - end)).toBeLessThan(3);
  }
});

test.concurrent("the live line's head stops at 85% of the width", async () => {
  const page = await openGraph();
  const head = await page.evaluate(async () => {
    window.graph.show("FLIP", "signal");
    window.hold(-9.81, 20_000);
    await new Promise((done) => setTimeout(done, 1000));
    const { width, height } = document.querySelector("canvas")!;
    const lower = document.querySelector("canvas")!.getContext("2d")!.getImageData(0, Math.floor(height * 0.54), width, Math.floor(height * 0.4));
    let right = 0;
    for (let i = 3; i < lower.data.length; i += 4) if (lower.data[i]) right = Math.max(right, ((i - 3) / 4) % width);
    return right / width;
  });
  expect(head).toBeCloseTo(0.85, 1);
  expect(head).toBeLessThan(0.86);
});

// WebKit remembers a word first drawn at no opacity as blank. Chrome doesn't, so this looks for the cause.
test.concurrent("with reduced motion the word is never drawn at no opacity", async () => {
  const page = await openGraph({ reducedMotion: "reduce" });
  const opacities = await page.evaluate(async () => {
    window.graph.show("FLAT", "ground");
    window.graph.show("FLIP", "signal");
    await new Promise((done) => setTimeout(done, 1000));
    return window.words.map(({ opacity }) => opacity);
  });
  expect(Math.min(...opacities)).toBeGreaterThan(0);
  expect(opacities.at(-1)).toBe(1);
});

// WebKit leaves a wedge of a thick line empty where two of its points nearly touch. Chrome doesn't, so
// this looks for the points and not for the wedge.
test.concurrent("a live signal that comes unevenly gives a line whose points never nearly touch", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 3 });
  await page.goto(server.resolvedUrls!.local[0]!);
  const seen = await page.evaluate(async () => {
    const seen = { pieces: 0, shortest: Infinity };
    /** The pieces of the path so far. Only a stroked path counts: a filled one has no line to break. */
    let pieces: number[] = [];
    let at = [0, 0];
    const go = (x: number, y: number) => {
      pieces.push(Math.hypot(x - at[0]!, y - at[1]!));
      at = [x, y];
    };
    const { beginPath, stroke, moveTo, lineTo, quadraticCurveTo } = CanvasRenderingContext2D.prototype;
    Object.assign(CanvasRenderingContext2D.prototype, {
      beginPath(this: CanvasRenderingContext2D) {
        pieces = [];
        beginPath.call(this);
      },
      stroke(this: CanvasRenderingContext2D) {
        seen.pieces += pieces.length;
        seen.shortest = Math.min(seen.shortest, ...pieces);
        Reflect.apply(stroke, this, []);
      },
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
          // Not a DeviceMotionEvent, which WebKit won't let a script make.
          Object.assign(new Event("devicemotion"), {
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

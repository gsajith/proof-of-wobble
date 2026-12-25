// @vitest-environment node
import { chromium, webkit, type Browser, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, beforeAll, expect, test } from "vitest";
import { verificationNumber } from "./card";
import { flips } from "./synthetic-traces";

let server: ViteDevServer;
let browser: Browser;
beforeAll(async () => {
  [server, browser] = await Promise.all([
    createServer({ logLevel: "silent", server: { port: 0 } }).then((server) => server.listen()),
    // As in canvas.test.ts.
    process.env.WEBKIT ? webkit.launch() : chromium.launch({ channel: "chrome" }),
  ]);
}, 30_000);
afterAll(() => Promise.all([browser?.close(), server?.close()]), 30_000);

async function open(query: string, options = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 664 }, ...options });
  await page.goto(`${server.resolvedUrls!.local[0]!}?tap&${query}`);
  await page.getByRole("button", { name: "Start" }).waitFor();
  return page;
}
const tapButton = (page: Page) => page.evaluate(() => document.getElementById("haptic")!.click());
/** How wide the card looks, as a share of the page. Its tilt changes that a little. */
const cardWidth = (page: Page) =>
  page.evaluate(() => document.getElementById("card")!.getBoundingClientRect().width / innerWidth);

test.concurrent("the sweep goes once round, clockwise from the top, in the countdown's time", async () => {
  const page = await open("tune&countdown=6&replay=no-flip");
  const reached = await page.evaluate(async () => {
    const canvas = document.querySelector("canvas")!;
    const ctx = canvas.getContext("2d")!;
    const [width, height] = [canvas.width, canvas.height];
    const top = height * 0.3;
    const radius = Math.min(width * 0.92, (height - top) * 0.93) / 2;
    /** Whether any ring is inked, and not just faint, this share of the way round. */
    const inked = (share: number) => {
      const angle = share * Math.PI * 2 - Math.PI / 2;
      return Array.from({ length: 60 }, (_, i) => radius * (0.6 + i / 150)).some((r) => {
        const [x, y] = [width / 2 + Math.cos(angle) * r, (height + top) / 2 + 5 * devicePixelRatio + Math.sin(angle) * r];
        return ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data[3]! > 200;
      });
    };
    const shares = [0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9];
    const reached: Record<number, number> = {};
    const start = performance.now();
    document.getElementById("haptic")!.click();
    while (performance.now() - start < 6500) {
      await new Promise(requestAnimationFrame);
      // Only the next one: reading pixels back is slow, and would hold up the sweep it times.
      const next = shares[Object.keys(reached).length];
      if (next && inked(next)) reached[next] = (performance.now() - start) / 6000;
    }
    return reached;
  });
  expect(Object.keys(reached)).toHaveLength(7);
  // A busy machine sees each step a little late, so what counts is that all are as late as each other.
  const late = Object.entries(reached).map(([share, time]) => time - Number(share));
  expect(Math.max(...late) - Math.min(...late)).toBeLessThan(0.04);
  expect(Math.max(...late)).toBeLessThan(0.08);
});

test.concurrent("a pass turns the page into the card, and Go again turns it back", async () => {
  const page = await open("tune&wait=1&replay=long-edge");
  await tapButton(page);
  await page.getByText("Passed in").waitFor();
  expect(await cardWidth(page)).toBe(1);
  expect(await page.locator("#details").textContent()).toBe("");

  // A busy machine zooms slower, so this waits for the end and not for a time.
  await page.waitForFunction(() => document.getElementById("card")!.style.getPropertyValue("--open") === "1");
  expect(await cardWidth(page)).toBeGreaterThan(0.6);
  expect(await cardWidth(page)).toBeLessThan(0.85);
  expect(await page.locator("#details .number").textContent()).toMatch(/^([0-9A-Z]{4}-){3}[0-9A-Z]{4}$/);
  expect(await page.locator("#details").textContent()).toContain(String(new Date().getFullYear()));

  await tapButton(page);
  await page.getByText("keep it still").waitFor();
  await page.waitForFunction(() => document.getElementById("card")!.style.transform === "", null, { timeout: 3000 });
  expect(await cardWidth(page)).toBe(1);
  expect(await page.locator("#details").textContent()).toBe("");
});

test.concurrent("going again before the zoom begins leaves the page whole", async () => {
  const page = await open("tune&wait=1&replay=long-edge");
  await tapButton(page);
  await page.getByText("Passed in").waitFor();
  await tapButton(page);
  await page.waitForTimeout(1800);
  expect(await cardWidth(page)).toBe(1);
});

test.concurrent("Save trace covers neither the instruction nor the card", async () => {
  const page = await open("trace&tune&wait=0&zoom=0.3&replay=long-edge");
  const edge = (id: string, side: "top" | "bottom") =>
    page.evaluate(([id, side]) => document.getElementById(id)!.getBoundingClientRect()[side], [id, side] as const);
  await tapButton(page);
  await page.getByText("Pick it up").waitFor();
  expect(await edge("instruction", "bottom")).toBeLessThanOrEqual(await edge("save", "top"));
  await page.waitForFunction(() => document.getElementById("card")!.style.getPropertyValue("--open") === "1");
  expect(await edge("card", "bottom")).toBeLessThanOrEqual(await edge("save", "top"));
});

test.concurrent("a fail has no card", async () => {
  const page = await open("tune&countdown=5&wait=0&replay=no-flip");
  await tapButton(page);
  await page.getByText("No flip in 5 seconds").waitFor();
  await page.waitForTimeout(1500);
  expect(await cardWidth(page)).toBe(1);
});

test.concurrent("the open card turns as the phone turns, and with reduced motion it doesn't", async () => {
  const turns = async (options = {}) => {
    const page = await open("tune&wait=0&zoom=0.3&replay=flip-then-tilt", options);
    await tapButton(page);
    await page.getByText("Passed in").waitFor();
    // The hand holds still for a while, then tilts.
    await page.waitForTimeout(1500);
    return page.evaluate(async () => {
      const angles: number[] = [];
      for (const end = performance.now() + 5000; performance.now() < end; ) {
        await new Promise(requestAnimationFrame);
        angles.push(Number(/rotateY\((.*?)deg\)/.exec(document.getElementById("card")!.style.transform)![1]));
      }
      return [Math.min(...angles), Math.max(...angles)] as const;
    });
  };
  const [[least, most], calm] = await Promise.all([turns(), turns({ reducedMotion: "reduce" })]);
  expect(least).toBeLessThan(-5);
  expect(most).toBeGreaterThan(5);
  // Compared with ==, because the angle can be -0.
  expect(calm.every((angle) => angle == 0)).toBe(true);
});

test.concurrent("a tilt to one side turns the open card around one axis", async () => {
  const angles = async (trace: string) => {
    const page = await open(`tune&wait=0&zoom=0.3&replay=${trace}`);
    await tapButton(page);
    await page.getByText("Passed in").waitFor();
    await page.waitForTimeout(7000);
    const transform = await page.evaluate(() => document.getElementById("card")!.style.transform);
    return ["X", "Y"].map((axis) => Number(new RegExp(`rotate${axis}\\((.*?)deg\\)`).exec(transform)![1])) as [number, number];
  };
  const [right, back] = await Promise.all([angles("flip-then-right"), angles("flip-then-back")]);
  expect(Math.abs(right[0])).toBeLessThan(0.01);
  expect(right[1]).toBeLessThan(-10);
  expect(back[0]).toBeGreaterThan(10);
  expect(Math.abs(back[1])).toBeLessThan(0.01);
});

test.concurrent("the card opens straight, however the phone is held by then", async () => {
  const page = await open("tune&wait=0&replay=flip-then-hold");
  await tapButton(page);
  await page.getByText("Passed in").waitFor();
  await page.waitForFunction(() => document.getElementById("card")!.style.getPropertyValue("--open") === "1");
  await page.waitForTimeout(500);
  const transform = await page.evaluate(() => document.getElementById("card")!.style.transform);
  expect(Math.abs(Number(/rotateY\((.*?)deg\)/.exec(transform)![1]))).toBeLessThan(2);
});

test("the number is four groups of four, and differs with the motion and the time", () => {
  const number = verificationNumber(flips["long-edge"], 1);
  expect(number).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);
  expect(verificationNumber(flips["long-edge"], 1)).toBe(number);
  expect(verificationNumber(flips["long-edge"], 2)).not.toBe(number);
  expect(verificationNumber(flips.fast, 1)).not.toBe(number);
});

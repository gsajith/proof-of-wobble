#!/usr/bin/env node
// Shoots every state and films every transition in WebKit at 3x, the engine iPhones draw with.
//   npx vite build --mode preview && npx vite preview --port 4180
//   node scripts/film.mjs http://localhost:4180/ <folder>
// It needs Playwright's WebKit: npx playwright-core install webkit. The films need ffmpeg.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { chromium, webkit } from "playwright-core";

const [base, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FRAME_MS = 1000 / 30;
/** The films' clock, which the card shows. */
const NOW = Date.parse("2026-12-24T20:30");
// Headless WebKit on Linux paints 3D turns skewed, so shoot the card with CHROMIUM=1 there.
const browser = await (process.env.CHROMIUM ? chromium : webkit).launch();
const run = (name) => `?replay=${name}&tap`;

/** Opens the page with its clock stopped. Its time then moves only through `step`. */
async function open(query, { width = 390, height = 664, motion = "no-preference", access } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 3, reducedMotion: motion });
  page.on("pageerror", (error) => console.error(query, error.message));
  await page.clock.install({ time: NOW });
  if (access) {
    await page.addInitScript((access) => {
      window.DeviceMotionEvent ??= class extends Event {};
      DeviceMotionEvent.requestPermission = () => (access === "never" ? new Promise(() => {}) : Promise.resolve(access));
    }, access);
  }
  await page.goto(base + query);
  await page.waitForTimeout(300); // The fonts arrive in real time.
  await page.clock.pauseAt(NOW + 60_000);
  await step(page, 500);
  return page;
}

/** Moves the page's clock on, and its CSS animations with it. */
async function step(page, ms) {
  await page.clock.runFor(ms);
  await page.evaluate((ms) => {
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime += ms;
      if (animation.currentTime >= animation.effect.getComputedTiming().endTime) animation.finish();
    }
  }, ms);
}
const tap = (page) => page.evaluate(() => document.getElementById("haptic").click());

const sizes = { "390x664": [390, 664], "375x553": [375, 553], "430x840": [430, 840], "844x340": [844, 340], "320x454": [320, 454] };
/** Each state: the page to open, and how long after the tap on Start to shoot. */
const states = {
  "1b-asking": ["", 1500, { access: "never" }],
  "12-refused": ["", 1500, { access: "denied" }],
  "13-unsupported": ["", 4500, { access: "granted" }],
  "1-ready": ["", 0],
  "2-lifted": [run("flip-then-tilt"), 1500],
  "3-turning": [run("flip-then-tilt"), 1850],
  "word-sideways-right": [run("long-edge"), 1740],
  "word-sideways-left": [run("long-edge-left"), 1740],
  "word-top-away": [run("short-edge"), 1760],
  "word-top-near": [run("short-edge-back"), 1760],
  "word-sideways-return": [run("long-edge"), 2690],
  "word-end-over-end-return": [run("short-edge"), 2790],
  "4-upside-down": [run("flip-then-tilt"), 2250],
  "phone-flat": [run("table"), 3000],
  "phone-face-down": [run("left-upside-down"), 4500],
  "phone-half-lifted": [run("upright"), 1870],
  "phone-upright": [run("upright"), 4500],
  "5-half-time": [run("wobbly-no-flip"), 8500],
  "6-passed": [run("flip-then-tilt"), 5000],
  "7-zooming": [run("flip-then-tilt"), 5800],
  "8-card": [run("flip-then-tilt"), 7300],
  "9-card-tilted": [run("flip-then-tilt"), 8300],
  "10-card-tilted-back": [run("flip-then-tilt"), 9900],
  "card-right": [run("flip-then-right"), 9500],
  "card-left": [run("flip-then-left"), 9500],
  "card-back": [run("flip-then-back"), 9500],
  "card-forward": [run("flip-then-forward"), 9500],
  "11-failed": [run("wobbly-no-flip"), 16_500],
  "reduced-motion-card": [run("flip-then-tilt"), 7300, { motion: "reduce" }],
};
/** Each film: the page, when after the tap it begins and how long it runs. */
const films = {
  start: [run("rest"), 0, 1400],
  "start-with-prompt": ["", 0, 1400, { access: "never" }],
  pass: [run("flip-then-tilt"), 0, 12_500],
  "pass-slow-flip": [run("slow"), 8500, 8000],
  fail: [run("wobbly-no-flip"), 12_500, 4000],
  refused: ["", 0, 1400, { access: "denied" }],
  "pass-reduced-motion": [run("long-edge"), 2600, 3500, { motion: "reduce" }],
};

async function shoot(size, name) {
  const [width, height] = sizes[size];
  const [query, after, options] = states[name];
  const page = await open(query, { width, height, ...options });
  if (after) {
    await tap(page);
    // Access is granted in real time, before the clock moves on.
    await page.waitForTimeout(50);
    await step(page, after);
  }
  await page.screenshot({ path: `${out}/${size}-${name}.png` });
  await page.close();
}

async function film(name) {
  const [query, from, ms, options] = films[name];
  const page = await open(query, options);
  const frames = `${out}/frames-${name}`;
  mkdirSync(frames, { recursive: true });
  let count = 0;
  const shot = () => page.screenshot({ path: `${frames}/${String(count++).padStart(3, "0")}.png` });
  if (from === 0) for (let i = 0; i < 8; i++) await shot();
  await tap(page);
  await page.waitForTimeout(50);
  if (from) await step(page, from);
  for (let at = 0; at < ms; at += FRAME_MS) {
    await step(page, FRAME_MS);
    await shot();
  }
  await page.close();
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", `${frames}/%03d.png`, "-pix_fmt", "yuv420p", "-vf", "scale=780:-2", `${out}/${name}.mp4`]);
  if (!process.env.KEEP_FRAMES) rmSync(frames, { recursive: true });
}

const only = process.env.ONLY;
const jobs = [
  ...Object.keys(films).map((name) => [name, () => film(name)]),
  ...Object.keys(sizes).flatMap((size) => Object.keys(states).map((name) => [name, () => shoot(size, name)])),
].filter(([name]) => !only || only.split(",").includes(name));
// Eight at a time: more only slow each other down.
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job[1]();
  }),
);
await browser.close();

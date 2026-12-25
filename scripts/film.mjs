#!/usr/bin/env node
// Shoots every state and films every transition in WebKit at 3x, the engine iPhones draw with.
//   npx vite build --mode preview && npx vite preview --port 4180
//   node scripts/film.mjs http://localhost:4180/ <folder>
// It needs Playwright's WebKit: npx playwright-core install webkit. The films need ffmpeg.
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { webkit } from "playwright-core";

const [base, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const FRAME_MS = 1000 / 30;
const browser = await webkit.launch();
const run = (name) => `?replay=${name}&tap`;

/** Opens the page with its clock stopped. Its time then moves only through `step`. */
async function open(query, { width = 390, height = 664, motion = "no-preference", access } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 3, reducedMotion: motion });
  page.on("pageerror", (error) => console.error(query, error.message));
  await page.clock.install({ time: 0 });
  if (access) {
    await page.addInitScript((access) => {
      window.DeviceMotionEvent ??= class extends Event {};
      DeviceMotionEvent.requestPermission = () => (access === "never" ? new Promise(() => {}) : Promise.resolve(access));
    }, access);
  }
  await page.goto(base + query);
  await page.waitForTimeout(300); // The fonts arrive in real time.
  await page.clock.pauseAt(60_000);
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
/** Puts a thumb on the pad that ?thumb shows, or lifts it. */
const thumb = (page, type) =>
  page.evaluate((type) => {
    const changedTouches = [{ identifier: 1, clientX: 200 }];
    document.querySelector("#pad input").dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { changedTouches }));
  }, type);
const tap = (page) => page.evaluate(() => document.getElementById("haptic").click());

const sizes = { "390x664": [390, 664], "375x553": [375, 553], "430x840": [430, 840], "844x340": [844, 340], "320x454": [320, 454] };
/**
 * Each state: the page to open, and how long after the tap on Start to shoot. `press` puts the thumb
 * on the pad that long after the tap, and `lift` takes it off when it is time to shoot.
 */
const states = {
  "1-ready": ["", 0],
  "2-asking": ["", 1500, { access: "never" }],
  "3-resting-start": [run("rest"), 300],
  "4-watching": [run("long-edge"), 1500],
  "4b-watching-half-time": [run("no-flip"), 8500],
  "5-upside-down": [run("long-edge"), 2250],
  "6-passed": [run("long-edge"), 6500],
  "7-failed": [run("no-flip"), 18_500],
  "8-refused": ["", 1500, { access: "denied" }],
  "9-unsupported": ["", 4500, { access: "granted" }],
  "thumb-1-ready": ["?thumb", 0],
  "thumb-2-resting-start": [`${run("rest")}&thumb`, 300],
  "thumb-3-hold": [`${run("long-edge")}&thumb`, 1100],
  "thumb-4-flip": [`${run("long-edge")}&thumb`, 1500, { press: 800 }],
  "thumb-5-upside-down": [`${run("long-edge")}&thumb`, 2250, { press: 800 }],
  "thumb-6-passed-held": [`${run("long-edge")}&thumb`, 6500, { press: 800 }],
  "thumb-7-passed-lifted": [`${run("long-edge")}&thumb`, 6500, { press: 800, lift: true }],
  "thumb-8-failed-held": [`${run("no-flip")}&thumb`, 18_500, { press: 800 }],
  "thumb-9-tune": [`${run("long-edge")}&thumb&tune`, 1100, { tune: true }],
  "reduced-motion-halfway": [run("long-edge"), 1950, { motion: "reduce" }],
  "reduced-motion-passed": [run("long-edge"), 6500, { motion: "reduce" }],
};
/** Each film: the page, when after the tap it begins and how long it runs. */
const films = {
  start: [run("rest"), 0, 1400],
  "start-with-prompt": ["", 0, 1400, { access: "never" }],
  pass: [run("long-edge"), 1400, 4700],
  "pass-slow-flip": [run("slow"), 8500, 5500],
  "pass-fast-flip": [run("fast"), 1300, 4200],
  fail: [run("no-flip"), 15_600, 2200],
  "fail-from-wobbles": [run("wobbly-no-flip"), 13_500, 4000],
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
    const press = options?.press ?? 0;
    await step(page, press);
    if (press) await thumb(page, "touchstart");
    await step(page, after - press);
    if (options?.lift) {
      await thumb(page, "touchend");
      await step(page, 500);
    }
    if (options?.tune) await page.evaluate(() => (document.getElementById("tune").open = true));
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

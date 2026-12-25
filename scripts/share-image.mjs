#!/usr/bin/env node
// Renders the share image, the icons and the README's strip from the real page, in WebKit as film.mjs does.
//   npx vite --port 4180
//   node scripts/share-image.mjs http://localhost:4180/ [folder for all of them, else public/ and docs/]
import { mkdirSync } from "node:fs";
import { webkit } from "playwright-core";

const [base, out = "public", docs = process.argv[3] ?? "docs"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
/** The card shows this moment. */
const NOW = Date.parse("2026-12-24T20:30");
const browser = await webkit.launch();

/** Plays a pass on the page, and stops this long after the tap on Start. At 0 it doesn't tap. */
async function pass(after, { css = "", ...options }) {
  const page = await browser.newPage(options);
  await page.clock.install({ time: NOW });
  await page.goto(`${base}?replay=flip-then-tilt&tap`);
  if (css) await page.addStyleTag({ content: css });
  await page.waitForTimeout(500); // The fonts arrive in real time.
  await page.clock.pauseAt(NOW + 5000);
  if (after) {
    await start(page);
    await page.clock.runFor(after);
  }
  return page;
}

async function start(page) {
  await page.evaluate(() => document.getElementById("haptic").click());
  await page.waitForTimeout(50);
}

const share = await pass(9900, {
  viewport: { width: 1200, height: 630 },
  // The page's column, larger than the image, so that the card fills the image's height.
  css: `
    main { position: absolute; width: 480px; height: 770px; top: -26px; right: 44px; }
    #controls { visibility: hidden; }
    #space { background: radial-gradient(circle at 76% 50%, #6b5347, #1a1210 60%); }
    #headline { position: fixed; left: 64px; top: 46px; color: var(--paper);
      font: 900 122px/0.88 "Big Shoulders"; text-transform: uppercase; }
    /* X puts the title over the bottom left corner, so nothing goes there. */
    #headline p { margin-top: 26px; font: 700 32px/1 "Public Sans"; text-transform: none; }`,
});
await share.evaluate(() => {
  const headline = Object.assign(document.createElement("div"), { id: "headline" });
  headline.innerHTML = "Flip your<br>phone to<br>prove you're<br>human<p>A proof of concept</p>";
  document.body.append(headline);
});
await share.screenshot({ path: `${out}/share.png` });

// The checkmark's disc, on the page's orange without the rings around it.
const disc = await pass(5000, {
  viewport: { width: 480, height: 760 },
  css: "body::after { content: ''; position: fixed; inset: 0; background: radial-gradient(circle at 240px 402px, transparent 85px, var(--paper) 85px); }",
});
for (const [name, size] of [["icon.png", 192], ["apple-touch-icon.png", 180]]) {
  await disc.screenshot({ path: `${out}/${name}`, clip: { x: 240 - size / 2, y: 402 - size / 2, width: size, height: size } });
}

// One pass from HELLO to the card, side by side, with nothing drawn between the stills.
const stills = [];
const flow = await pass(0, { viewport: { width: 340, height: 600 }, deviceScaleFactor: 2 });
let shown = 0;
for (const after of [0, 450, 1740, 5000, 9900]) {
  if (after && !shown) await start(flow);
  await flow.clock.runFor(after - shown);
  shown = after;
  await flow.waitForTimeout(1000); // The text's entrance runs in real time.
  stills.push(`<img src="data:image/png;base64,${(await flow.screenshot()).toString("base64")}">`);
}
const strip = await browser.newPage({ viewport: { width: 1680, height: 565 } });
await strip.setContent(`<style>body { margin: 0; display: flex; gap: 20px } img { width: 320px; border-radius: 28px }</style>${stills.join("")}`);
await strip.screenshot({ path: `${docs}/flow.png`, omitBackground: true });
await browser.close();

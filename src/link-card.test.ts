import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import html from "../index.html?raw";

const page = new DOMParser().parseFromString(html, "text/html");
const meta = (name: string) => page.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content");
const file = (path: string) => readFileSync(`public/${path}`);

test("the link card's image is in public/ at the size the tags give", () => {
  const image = file(new URL(meta("og:image")!).pathname.slice(1));
  // A PNG keeps its width and height at bytes 16 and 20.
  expect([image.readUInt32BE(16), image.readUInt32BE(20)]).toEqual([1200, 630]);
  expect([meta("og:image:width"), meta("og:image:height")]).toEqual(["1200", "630"]);
});

test("the link card says what the page's own title and description say", () => {
  expect(meta("twitter:card")).toBe("summary_large_image");
  expect(meta("og:title")).toBe(page.title);
  expect(meta("og:description")).toBe(meta("description"));
  expect(page.querySelector("noscript")!.textContent).toContain(meta("description"));
});

test("the canonical URL, the link card and the sitemap name one address", () => {
  const url = page.querySelector<HTMLLinkElement>("link[rel=canonical]")!.href;
  expect(meta("og:url")).toBe(url);
  expect(new URL(meta("og:image")!).origin + "/").toBe(url);
  expect(String(file("sitemap.xml"))).toContain(`<loc>${url}</loc>`);
});

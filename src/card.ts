import { mix } from "./line";
import type { Reading, Trace } from "./motion";
import { look } from "./print-settings";
import { clamp, easeInOut } from "./signal-graph";

/** The card swings back to the middle over about this long, however the phone is then held. */
const LEVEL_MS = 2500;
/** Degrees the phone turns for the card to turn about three quarters of the way. */
const LEAN_DEGREES = 25;
const CLOSE_MS = 450;
const FLOAT_MS = 5200;

/** No I, L, O or U, which are easy to misread. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A code made from the recorded motion and the time, such as 7K3F-9Q2M-X0TB-41HC. Nothing checks it. */
export function verificationNumber(trace: Trace, time: number): string {
  const data = JSON.stringify([time, trace]);
  return [1, 2, 3, 4]
    .map((seed) => {
      // FNV-1a, with a last stir because its low bits mix poorly.
      let hash = Math.imul(0x811c9dc5 ^ seed, 0x01000193);
      for (let i = 0; i < data.length; i++) hash = Math.imul(hash ^ data.charCodeAt(i), 0x01000193);
      hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
      hash ^= hash >>> 13;
      return [0, 5, 10, 15].map((shift) => LETTERS[(hash >>> shift) & 31]).join("");
    })
    .join("-");
}

export interface Card {
  /** After a short wait, zooms the page out until it is the card for this trace. */
  open(trace: Trace): void;
  /** Makes the card the whole page again. */
  close(): void;
  /** Plays an open card's zoom again. */
  zoomAgain(): void;
  /** How far the page has become the card, from 0 to 1. */
  opened(): number;
  /** Calls back whenever that changes. */
  onZoom(callback: () => void): void;
  /** Turns the open card against the phone's own turn. */
  lean(reading: Reading): void;
}

/** Rebuilds index.html's page as a card that fills the screen, with the button in front of it. */
export function createCard(): Card {
  const element = (id: string) => document.getElementById(id)!;
  const create = (id: string) => Object.assign(document.createElement("div"), { id });
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const [space, shadow, card, glare, details, controls] = ["space", "shadow", "card", "glare", "details", "controls"].map(create) as
    [HTMLDivElement, HTMLDivElement, HTMLDivElement, HTMLDivElement, HTMLDivElement, HTMLDivElement];
  const main = document.querySelector("main")!;
  const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  const paper = theme?.content ?? "";
  details.setAttribute("role", "status");
  card.append(element("stage"), element("message"), details, glare);
  controls.append(element("trace"), element("action"));
  main.append(space, shadow, card, controls);
  document.documentElement.classList.add("print");

  let wait: ReturnType<typeof setTimeout> | undefined;
  let isOpen = false;
  /** Without the easing. */
  let progress = 0;
  let zoomed = () => {};
  let frame = 0;
  let lastFrame = 0;
  /** Degrees the phone has turned around its x and y axes lately. */
  let turned = { x: 0, y: 0 };
  let shownTurn = { x: 0, y: 0 };
  let lastReading: number | undefined;

  const opened = () => easeInOut(progress);

  function move() {
    frame = 0;
    const now = performance.now();
    const elapsed = Math.min(50, now - lastFrame);
    lastFrame = now;
    const calm = reducedMotion.matches;
    const before = progress;
    progress = calm
      ? Number(isOpen)
      : clamp(progress + (isOpen ? elapsed / look.zoomMs : -elapsed / CLOSE_MS), 0, 1);
    const open = opened();

    const ease = 1 - Math.exp(-elapsed / 60);
    shownTurn = { x: mix(shownTurn.x, turned.x, ease), y: mix(shownTurn.y, turned.y, ease) };
    const lean = (degrees: number) => (calm ? 0 : open * Math.tanh(degrees / LEAN_DEGREES));
    const [leanX, leanY] = [lean(shownTurn.x), lean(shownTurn.y)];
    // It tips back on the way out, and most of that goes again.
    const back = calm ? 0 : 5 * open + 34 * Math.sin(Math.PI * open);
    const float = calm ? 0 : 4 * open * Math.sin((now / FLOAT_MS) * Math.PI * 2);
    /** The height above the button. On a short screen it holds the card back. */
    const free = controls.offsetTop + element("action").offsetTop;
    const size = mix(1, Math.min(look.cardSize, (free - 24) / main.clientHeight), open);
    const rise = ((free - main.clientHeight) / 2 + 6) * open;

    card.style.transform = open
      ? `translateY(${rise + float}px) scale(${size}) rotateX(${back + leanX * look.tilt}deg) ` +
        `rotateY(${-leanY * look.tilt}deg) rotateZ(${calm ? 0 : -2 * open}deg)`
      : "";
    card.style.borderRadius = `${30 * Math.min(1, open * 3)}px`;
    shadow.style.transform =
      `translate(${-leanY * 34}px, ${rise + 30 * open - leanX * 34 - float}px) scale(${size * 0.97}) ` +
      `rotateX(${back}deg) rotateZ(${calm ? 0 : -2 * open}deg)`;
    shadow.style.opacity = String(look.shadow * open);
    space.style.opacity = String(Math.min(1, open * 8));
    glare.style.opacity = String(look.glare * open);
    glare.style.transform = `translateX(${(leanY * 0.9 + leanX * 0.5) * 33}%)`;
    // The button is on the card at first, and on the dark ground once the card has shrunk past it.
    controls.classList.toggle("on-dark", open > 0.35);
    details.style.opacity = String(clamp((open - 0.55) / 0.45, 0, 1));
    if (progress !== before) zoomed();
    if (progress > 0 || isOpen) step();
    else details.replaceChildren();
  }
  function step() {
    frame ||= requestAnimationFrame(move);
  }

  function setOpen(next: boolean) {
    clearTimeout(wait);
    isOpen = next;
    document.documentElement.classList.toggle("carded", next);
    if (theme) theme.content = next ? "#1a1210" : paper;
    lastFrame = performance.now();
    step();
  }

  function write(trace: Trace, passed: Date) {
    const line = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text });
    details.replaceChildren(
      // The canvas draws these words, so this is only for screen readers.
      Object.assign(line("p", "Verified human."), { className: "unseen-text" }),
      Object.assign(line("p", verificationNumber(trace, passed.getTime())), { className: "number" }),
      line("p", new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(passed)),
    );
  }

  return {
    open(trace) {
      const passed = new Date();
      wait = setTimeout(() => {
        turned = { x: 0, y: 0 };
        write(trace, passed);
        setOpen(true);
      }, look.zoomWaitMs);
    },
    close() {
      clearTimeout(wait);
      if (isOpen) setOpen(false);
    },
    zoomAgain() {
      if (isOpen) progress = 0;
    },
    opened,
    onZoom(callback) {
      zoomed = callback;
    },
    lean({ time, rotationRate }) {
      const elapsed = Math.min(100, time - (lastReading ?? time));
      lastReading = time;
      const kept = Math.exp(-elapsed / LEVEL_MS);
      const turn = (old: number, rate: number) => clamp(old * kept + (rate * elapsed) / 1000, -90, 90);
      turned = { x: turn(turned.x, rotationRate.x), y: turn(turned.y, rotationRate.y) };
    },
  };
}

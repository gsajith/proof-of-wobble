import { clamp, easeInOut, mix } from "./ease";
import { createEmboss, fleckTile } from "./emboss";
import type { Reading, Trace } from "./motion";
import { look } from "./print-settings";
import { followTilt } from "./tilt";

/** The card's edge is this many copies of it, one behind the other. */
const EDGES = 5;
/** Pixels from the eye to the card. */
const PERSPECTIVE = 1600;
/** As in style.css. */
const PAGE_MARGIN = 20;
const CLOSE_MS = 450;
const LIGHT_MS = 350;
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
  /** From the page's edge to what is on it, in pixels. The card has a margin of its own. */
  margin(): number;
  /** Calls back whenever the page becomes more or less of a card. */
  onZoom(callback: () => void): void;
  /** Call this when the ink on the canvas has changed. The seal goes behind the checkmark. */
  inked(seal: { x: number; y: number; radius: number }): void;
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
  const drawing = document.querySelector("canvas")!;
  const raised = Object.assign(document.createElement("canvas"), { id: "raised" });
  const [foil, bands, shade, seal, spectrum, glints, halo] = ["foil", "bands", "shade", "seal", "spectrum", "glints", "halo"].map(create) as
    [HTMLDivElement, HTMLDivElement, HTMLDivElement, HTMLDivElement, HTMLDivElement, HTMLDivElement, HTMLDivElement];
  /** Specks of glitter. Each layer flashes at its own tilts. */
  const flecks = (on: HTMLElement) =>
    [0, 1, 2].map((phase) => {
      const layer = Object.assign(document.createElement("div"), { className: "flecks" });
      layer.style.backgroundImage = `url(${fleckTile().toDataURL()})`;
      on.append(layer);
      return { layer, phase };
    });
  foil.append(bands, shade);
  seal.append(spectrum, glints);
  const glitter = [...flecks(foil), ...flecks(seal)];
  card.append(foil, seal, element("stage"), element("message"), details, raised, halo, glare);
  const emboss = createEmboss(raised, drawing, () => [
    ...card.querySelectorAll<HTMLElement>("#details .number"),
  ]);
  controls.append(element("trace"), element("action"));
  const edges = Array.from({ length: EDGES }, () => Object.assign(document.createElement("div"), { className: "edge" }));
  main.append(space, shadow, ...edges, card, controls);
  new ResizeObserver(() => {
    document.documentElement.style.setProperty("--trace-room", `${element("action").offsetTop}px`);
  }).observe(controls);

  let wait: ReturnType<typeof setTimeout> | undefined;
  let isOpen = false;
  /** Without the easing. */
  let progress = 0;
  let zoomed = () => {};
  let frame = 0;
  let lastFrame = 0;
  const tilt = followTilt();
  let shown = { x: 0, y: 0 };
  /** How far the light on the ink has come on. */
  let lit = 0;

  const opened = () => easeInOut(progress);
  const margin = () => mix(PAGE_MARGIN, look.cardPadding, opened());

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
    const lean = tilt.lean(screen.orientation?.angle);
    shown = { x: mix(shown.x, lean.x, ease), y: mix(shown.y, lean.y, ease) };
    const [leanX, leanY] = calm ? [0, 0] : [shown.x * open, shown.y * open];
    // It tips back on the way out, and ends straight, so that each tilt turns it around one axis alone.
    const arc = calm ? 0 : Math.sin(Math.PI * open);
    const back = 36 * arc;
    const float = calm ? 0 : 4 * open * Math.sin((now / FLOAT_MS) * Math.PI * 2);
    /** The height above the controls. On a short screen it holds the card back. */
    const free = controls.offsetTop;
    const size = mix(1, Math.min(look.cardSize, (free - 24) / main.clientHeight), open);
    const rise = ((free - main.clientHeight) / 2 + 6) * open;

    const turned =
      `translateY(${rise + float}px) perspective(${PERSPECTIVE}px) scale(${size}) ` +
      `rotateX(${back + leanX * look.tilt}deg) rotateY(${-leanY * look.tilt}deg) rotateZ(${-3 * arc}deg)`;
    const radius = `${30 * Math.min(1, open * 3)}px`;
    card.style.transform = open ? turned : "";
    card.style.borderRadius = radius;
    card.style.setProperty("--open", String(open));
    card.style.setProperty("--margin", `${margin()}px`);
    for (const [i, edge] of edges.entries()) {
      edge.style.transform = `${turned} translateZ(${-look.thickness * open * (1 - i / EDGES)}px)`;
      edge.style.borderRadius = radius;
      edge.style.visibility = open ? "visible" : "hidden";
    }
    shadow.style.transform =
      `translate(${-leanY * 34}px, ${rise + 30 * open - leanX * 34 - float}px) perspective(${PERSPECTIVE}px) ` +
      `scale(${size * 0.97}) rotateX(${back}deg) rotateZ(${-3 * arc}deg)`;
    shadow.style.opacity = String(look.shadow * open);
    space.style.opacity = String(Math.min(1, open * 8));
    /** The one light, in shares of the card. It is above the middle, and slides as the card turns. */
    const light = { x: 0.5 + leanY * 0.6, y: 0.3 + leanX * 0.6 };
    if (card.dataset.finish !== look.finish) card.dataset.finish = look.finish;
    if (document.documentElement.dataset.ground !== look.ground) document.documentElement.dataset.ground = look.ground;
    const around = !isOpen ? paper : look.ground === "dark" ? "#1a1210" : "#ffffff";
    if (theme && theme.content !== around) theme.content = around;
    // Soft layers are half the card's size, drawn six times as large. See print.css.
    const slide = (x: number, y: number) => `translate(${x * 200}%, ${y * 200}%) scale(6)`;
    const follow = slide(light.x - 0.5, light.y - 0.5);
    // The streak runs from edge to edge, so it only slides sideways.
    glare.style.transform = look.finish === "streak" ? `translateX(${(leanY * 0.9 + leanX * 0.5) * 33}%)` : follow;
    halo.style.transform = shade.style.transform = follow;
    glare.style.opacity = halo.style.opacity = String(look.glare * open);
    // The colours go the other way, as a hologram's do, so the hue at any one spot changes with the tilt.
    bands.style.transform = slide(-leanY * 0.7, -leanX * 0.7);
    const spin = (leanY + leanX) * 150;
    spectrum.style.transform = `rotate(${-spin}deg)`;
    glints.style.transform = `rotate(${spin * 0.6 - 30}deg)`;
    for (const { layer, phase } of glitter) {
      const flash = 0.5 + 0.5 * Math.sin(leanY * 9 + leanX * 7 + (phase * Math.PI * 2) / 3);
      layer.style.opacity = String(look.sparkle * flash);
    }
    foil.style.opacity = String(look.foil * open);
    seal.style.opacity = String(open);
    // The button is on the card at first, and on the ground behind it once the card has shrunk past it.
    controls.classList.toggle("off-card", open > 0.35);
    // The card has no room for the message, so the drawing grows into its place.
    const message = element("message");
    message.style.marginTop = open ? `${-message.offsetHeight * open}px` : "";
    message.style.opacity = String(clamp(1 - open * 3, 0, 1));
    const written = clamp((open - 0.55) / 0.45, 0, 1);
    details.style.opacity = String(written);
    // Copying the ink on every frame of the zoom would slow it, so the light comes on once it is over.
    lit = clamp(lit + (progress === 1 ? elapsed / LIGHT_MS : -elapsed / 80), 0, 1);
    raised.style.opacity = String(calm ? Number(progress === 1) : lit);
    if (progress === 1) emboss.draw({ x: leanX, y: leanY }, light);
    if (progress !== before) zoomed();
    // With reduced motion an open card stands still, and `inked` asks for a frame when it has to change.
    if (calm && progress === 1) return;
    if (progress > 0 || isOpen) step();
    else details.replaceChildren();
  }
  function step() {
    frame ||= requestAnimationFrame(move);
  }

  reducedMotion.addEventListener("change", step);

  function setOpen(next: boolean) {
    clearTimeout(wait);
    isOpen = next;
    document.documentElement.classList.toggle("carded", next);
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
    margin,
    onZoom(callback) {
      zoomed = callback;
    },
    inked({ x, y, radius }) {
      const stage = element("stage");
      const at = { x: stage.offsetLeft + x, y: stage.offsetTop + y, radius };
      emboss.changed(at);
      Object.assign(seal.style, {
        left: `${at.x - radius}px`,
        top: `${at.y - radius}px`,
        width: `${radius * 2}px`,
        height: `${radius * 2}px`,
      });
      if (isOpen) step();
    },
    lean(reading) {
      tilt.add(reading);
      // The hand is still coming back from the flip during the zoom. What counts is how it then holds the card.
      if (progress < 1) tilt.restart();
    },
  };
}

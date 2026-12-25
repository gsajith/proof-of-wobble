import { look } from "./print-settings";
import type { Lean } from "./tilt";

/** The light falls from above when the card is straight. */
const ABOVE = 0.45;
/** How wide the lit rim gets, in pixels, at a strength of 1. */
const RIM = 2.4;
const LIT = "#ffe9dc";
const SHADED = "#5a1200";
/** Sharper than 2x costs more than it shows. */
const MOST_PIXELS = 2;
/** How far the light reaches over the ink, as a share of the card's width. */
const REACH = 0.95;
/** Foil on black, so these are bright: the card's own orange is the only colour next to them. */
const FOIL = ["#ff4d6d", "#ffd23f", "#4dffa6", "#38c6ff", "#a26bff", "#ff5fd2"];
const FOIL_PERIOD = 190;

/** A small tile of glitter: a few bright specks and many faint ones, on nothing. */
export function fleckTile(): HTMLCanvasElement {
  const tile = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
  const ctx = tile.getContext("2d")!;
  for (let i = 0; i < 900; i++) {
    const bright = Math.random() ** 6;
    ctx.fillStyle = `rgb(255 255 255 / ${0.25 + 0.75 * bright})`;
    const size = 1 + 2.5 * bright;
    ctx.fillRect(Math.random() * 252, Math.random() * 252, size, size);
  }
  return tile;
}

/**
 * Lights the ink on the card. Near the light, the ink's edges towards it get a bright rim and the ones
 * away from it a faint shadow, so that the ink looks raised. The ink can also be foil. Away from the
 * light it stays black. It only copies images and fills, so each frame is cheap.
 */
export function createEmboss(canvas: HTMLCanvasElement, source: HTMLCanvasElement, words: () => HTMLElement[]) {
  const ctx = canvas.getContext("2d")!;
  const copy = () => document.createElement("canvas").getContext("2d")!;
  /** The ink in the rim's colour and in the shadow's, and a place to put a layer together. */
  const [lit, shaded, layer] = [copy(), copy(), copy()];
  const flecks = ctx.createPattern(fleckTile(), "repeat")!;
  let stale = true;
  let seal = { x: 0, y: 0, radius: 0 };
  let drawn = "";

  /** Where an element is on the card. Its rectangle on the screen would include the card's tilt. */
  function placeOf(element: HTMLElement) {
    let [x, y] = [0, 0];
    for (let at: HTMLElement | null = element; at && at.id !== "card"; at = at.offsetParent as HTMLElement | null) {
      x += at.offsetLeft;
      y += at.offsetTop;
    }
    return { x, y };
  }

  /** Copies the drawing and the text. Text on more than one line stays flat. */
  function copyInk(width: number, height: number, scale: number) {
    for (const { canvas } of [ctx, lit, shaded, layer]) {
      canvas.width = width * scale;
      canvas.height = height * scale;
    }
    const at = placeOf(source);
    lit.scale(scale, scale);
    lit.drawImage(source, at.x, at.y, source.clientWidth, source.clientHeight);
    for (const element of words()) {
      const style = getComputedStyle(element);
      const lineHeight = parseFloat(style.lineHeight);
      if (!element.textContent || element.clientHeight > lineHeight * 1.5) continue;
      lit.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = lit.measureText("H");
      const { x, y } = placeOf(element);
      lit.fillText(element.textContent, x, y + (lineHeight + up - down) / 2);
    }
    shaded.drawImage(lit.canvas, 0, 0);
    for (const [ctx, colour] of [[lit, LIT], [shaded, SHADED]] as const) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, width * scale, height * scale);
    }
  }

  /** Puts the layer on the card. */
  function add(alpha: number) {
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer.canvas, 0, 0);
    ctx.globalAlpha = 1;
  }
  function clear(ctx: CanvasRenderingContext2D) {
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  /** Bands of colour that slide against the light, cut to the shape of the ink. */
  function drawFoil({ x, y }: Lean, scale: number) {
    const [w, h] = [canvas.width, canvas.height];
    clear(layer);
    const period = FOIL_PERIOD * scale;
    // Slanted as the glare is. A gradient doesn't repeat, so this one is several periods long.
    const count = Math.ceil((w + h) / period) + 2;
    const from = -period * (1 + (((y * 1.6 + x * 1.1) % 1) + 1) % 1);
    const bands = layer.createLinearGradient(from, from * 0.4, from + count * period * 0.86, from * 0.4 + count * period * 0.35);
    for (let i = 0; i <= count * FOIL.length; i++) bands.addColorStop(i / (count * FOIL.length), FOIL[i % FOIL.length]!);
    layer.fillStyle = bands;
    layer.fillRect(0, 0, w, h);
    layer.globalAlpha = look.sparkle;
    layer.fillStyle = flecks;
    layer.setTransform(1, 0, 0, 1, y * 40, x * 40);
    layer.fillRect(-60, -60, w + 120, h + 120);
    layer.setTransform(1, 0, 0, 1, 0, 0);
    layer.globalAlpha = 1;
    layer.globalCompositeOperation = "destination-in";
    layer.drawImage(lit.canvas, 0, 0);
    layer.globalCompositeOperation = "destination-out";
    layer.fillStyle = "#000";
    layer.beginPath();
    layer.arc(seal.x * scale, seal.y * scale, seal.radius * scale, 0, Math.PI * 2);
    layer.fill();
    add(look.foil);
  }

  /** The rim is what the ink has over itself moved away from the light. The shadow is the other way round. */
  function drawRims({ x, y }: Lean, scale: number) {
    const rim = RIM * look.embossStrength * scale;
    // Turning the card away from the light on one side brings it nearer on the other.
    const [dx, dy] = [y * rim, (x - ABOVE) * rim];
    for (const [ink, from, cut, alpha] of [[shaded, -1, 0, 0.6], [lit, 0, -1, 1]] as const) {
      clear(layer);
      layer.drawImage(ink.canvas, from * dx, from * dy);
      layer.globalCompositeOperation = "destination-out";
      layer.drawImage(lit.canvas, cut * dx, cut * dy);
      add(alpha);
    }
  }

  return {
    /** The ink changed. The checkmark on the seal is never foil. */
    changed(nextSeal: typeof seal) {
      stale = true;
      seal = nextSeal;
    },
    /** `light` is where the light is, in shares of the card. */
    draw(lean: Lean, light: { x: number; y: number }) {
      const { finish, foil, sparkle, emboss, embossStrength } = look;
      const scale = Math.min(MOST_PIXELS, devicePixelRatio);
      const [width, height] = [canvas.clientWidth, canvas.clientHeight];
      // A card that hangs still needs no new drawing.
      const now = [lean.x.toFixed(3), lean.y.toFixed(3), finish, foil, sparkle, emboss, embossStrength, width, height].join();
      if (!stale && now === drawn) return;
      if (stale || canvas.width !== Math.floor(width * scale)) copyInk(width, height, scale);
      stale = false;
      drawn = now;

      clear(ctx);
      if (finish === "ink") drawFoil(lean, scale);
      if (emboss) drawRims(lean, scale);

      const [w, h] = [canvas.width, canvas.height];
      const [cx, cy] = [w * light.x, h * light.y];
      const near = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * REACH);
      for (const [stop, much] of [[0, 1], [0.35, 0.9], [0.7, 0.3], [1, 0]] as const) near.addColorStop(stop, `rgb(0 0 0 / ${much})`);
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = near;
      ctx.fillRect(0, 0, w, h);
    },
  };
}

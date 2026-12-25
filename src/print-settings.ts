import type { Tunable } from "./tune";

/**
 * How the card shines. All but the streak have a foil seal behind the checkmark. With `holo` and `gold`
 * the orange is foil too, and with `ink` the black is.
 */
export type Finish = "holo" | "seal" | "ink" | "gold" | "streak";

/** Everything about the print and the card that is a matter of taste. The ?tune panel changes it. */
export const look = {
  rings: 6,
  /** The ridges' width in pixels, on a print 330 pixels across. */
  stroke: 10,
  /** How strongly motion bends the ridges. */
  bend: 0.6,
  clockwise: true,
  /** On a pass, the recorded part spreads round the whole circle. Otherwise plain ridges close it. */
  spread: false,
  /** The small phone's length as a share of the print's width. */
  phoneSize: 0.32,
  /** 1 copies the phone's tilt exactly. More shows small tilts larger. */
  phoneFollow: 1,
  /** How far the view of the small phone slants, in degrees. 0 looks straight down on it. */
  phoneCamera: 0,
  /** From HUMAN to the start of the zoom. */
  zoomWaitMs: 1000,
  zoomMs: 1300,
  /** The card's size as a share of the page. */
  cardSize: 0.74,
  /** Between the card's edge and what is on it, in pixels before the card shrinks. */
  cardPadding: 23,
  /** The most the card turns against the phone, in degrees. */
  tilt: 20,
  /** In pixels. */
  thickness: 8,
  finish: "streak" as Finish,
  /** What is behind the card. */
  ground: "dark" as "dark" | "white",
  foil: 0.75,
  sparkle: 0.6,
  glare: 0.55,
  shadow: 0.7,
  /** The black ink looks raised where the glare crosses it. */
  emboss: true,
  embossStrength: 1,
};

export const tunableLook: Tunable<typeof look> = {
  values: look,
  choices: [
    {
      label: "Finish",
      name: "finish",
      key: "finish",
      options: { streak: "Plain streak", holo: "Holo card", seal: "Holo seal only", ink: "Holo seal and ink", gold: "Gold card" },
    },
    { label: "Ground", name: "ground", key: "ground", options: { dark: "Dark", white: "White" } },
  ],
  sliders: [
    { label: "Rings", name: "rings", key: "rings", min: 3, max: 10, step: 1 },
    { label: "Ring width", name: "stroke", key: "stroke", min: 3, max: 18, step: 0.5, unit: " px" },
    { label: "Ring bend", name: "bend", key: "bend", min: 0, max: 2, step: 0.1 },
    { label: "Phone size", name: "phone", key: "phoneSize", min: 0.15, max: 0.45, step: 0.01 },
    { label: "Phone follows", name: "follow", key: "phoneFollow", min: 0.4, max: 2, step: 0.1 },
    { label: "Phone camera", name: "camera", key: "phoneCamera", min: 0, max: 80, step: 1, unit: "°" },
    { label: "Zoom wait", name: "wait", key: "zoomWaitMs", min: 0, max: 3, step: 0.1, unit: " s", per: 1000 },
    { label: "Zoom time", name: "zoom", key: "zoomMs", min: 0.3, max: 3, step: 0.1, unit: " s", per: 1000 },
    { label: "Card size", name: "card", key: "cardSize", min: 0.5, max: 0.9, step: 0.01 },
    { label: "Card padding", name: "padding", key: "cardPadding", min: 10, max: 60, step: 1, unit: " px" },
    { label: "Card tilt", name: "tilt", key: "tilt", min: 0, max: 40, step: 1, unit: "°" },
    { label: "Card thickness", name: "thickness", key: "thickness", min: 0, max: 60, step: 1, unit: " px" },
    { label: "Glare", name: "glare", key: "glare", min: 0, max: 1, step: 0.05 },
    { label: "Foil", name: "foil", key: "foil", min: 0, max: 1, step: 0.05 },
    { label: "Sparkle", name: "sparkle", key: "sparkle", min: 0, max: 1, step: 0.05 },
    { label: "Shadow", name: "shadow", key: "shadow", min: 0, max: 1, step: 0.05 },
    { label: "Emboss strength", name: "raise", key: "embossStrength", min: 0, max: 2, step: 0.1 },
  ],
  switches: [
    { label: "Clockwise", name: "clockwise", key: "clockwise" },
    { label: "Emboss", name: "emboss", key: "emboss" },
    { label: "Spread print", name: "spread", key: "spread" },
  ],
};

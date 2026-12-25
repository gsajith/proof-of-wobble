import type { Tunable } from "./tune";

/** Everything about the print and the card that is a matter of taste. The ?tune panel changes it. */
export const look = {
  rings: 6,
  /** The ridges' width in pixels, on a print 330 pixels across. */
  stroke: 10,
  /** How strongly motion bends the ridges. */
  bend: 1,
  clockwise: true,
  /** On a pass, the recorded part spreads round the whole circle. Otherwise plain ridges close it. */
  spread: false,
  /** The small phone's length as a share of the print's width. */
  phoneSize: 0.32,
  /** 1 copies the phone's tilt exactly. More shows small tilts larger. */
  phoneFollow: 1,
  /** From HUMAN to the start of the zoom. */
  zoomWaitMs: 1000,
  zoomMs: 1300,
  /** The card's size as a share of the page. */
  cardSize: 0.74,
  /** The most the card turns against the phone, in degrees. */
  tilt: 16,
  glare: 0.45,
  shadow: 0.7,
};

export const tunableLook: Tunable<typeof look> = {
  values: look,
  sliders: [
    { label: "Rings", name: "rings", key: "rings", min: 3, max: 10, step: 1 },
    { label: "Ring width", name: "stroke", key: "stroke", min: 3, max: 18, step: 0.5, unit: " px" },
    { label: "Ring bend", name: "bend", key: "bend", min: 0, max: 2, step: 0.1 },
    { label: "Phone size", name: "phone", key: "phoneSize", min: 0.15, max: 0.45, step: 0.01 },
    { label: "Phone follows", name: "follow", key: "phoneFollow", min: 0.4, max: 2, step: 0.1 },
    { label: "Zoom wait", name: "wait", key: "zoomWaitMs", min: 0, max: 3, step: 0.1, unit: " s", per: 1000 },
    { label: "Zoom time", name: "zoom", key: "zoomMs", min: 0.3, max: 3, step: 0.1, unit: " s", per: 1000 },
    { label: "Card size", name: "card", key: "cardSize", min: 0.5, max: 0.9, step: 0.01 },
    { label: "Card tilt", name: "tilt", key: "tilt", min: 0, max: 40, step: 1, unit: "°" },
    { label: "Glare", name: "glare", key: "glare", min: 0, max: 1, step: 0.05 },
    { label: "Shadow", name: "shadow", key: "shadow", min: 0, max: 1, step: 0.05 },
  ],
  switches: [
    { label: "Clockwise", name: "clockwise", key: "clockwise" },
    { label: "Spread print", name: "spread", key: "spread" },
  ],
};

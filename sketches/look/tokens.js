// Colour and type sets for the look sketches. Every layout draws only with these roles, so any
// layout works with any colour set and any type set: page.html?colour=<key>&type=<key>.
// Rules the layouts keep: ink and btn sit on bg. panelInk, sig and ok sit on panel. okInk sits on ok.
// contrast.mjs checks those pairs for WCAG AA.
globalThis.COLOURS = {
  checkbox: { bg: "#E4EAF1", ink: "#16202C", panel: "#FFFFFF", panelInk: "#16202C", sig: "#1257C7", btn: "#1257C7", btnInk: "#FFFFFF", ok: "#0B7A3B", okInk: "#FFFFFF" },
  pancake: { bg: "#A5D8EE", ink: "#431808", panel: "#F2B04A", panelInk: "#431808", sig: "#5A210B", btn: "#C4202A", btnInk: "#FFFFFF", ok: "#5A210B", okInk: "#FFE9A8" },
  recorder: { bg: "#C3D8CB", ink: "#12302A", panel: "#F1F7EC", panelInk: "#12302A", sig: "#C4161C", btn: "#12302A", btnInk: "#F1F7EC", ok: "#1F3FB0", okInk: "#FFFFFF" },
  poster: { bg: "#FF5226", ink: "#140A06", panel: "#FF5226", panelInk: "#140A06", sig: "#140A06", btn: "#140A06", btnInk: "#FFFFFF", ok: "#140A06", okInk: "#FFFFFF" },
  flaps: { bg: "#101113", ink: "#F4F1E6", panel: "#25272B", panelInk: "#F4F1E6", sig: "#FFC629", btn: "#FFC629", btnInk: "#101113", ok: "#FFC629", okInk: "#101113" },
  passport: { bg: "#5E1A2E", ink: "#F5D595", panel: "#F8EBE6", panelInk: "#3A1420", sig: "#1C6E73", btn: "#F5D595", btnInk: "#3A0F1C", ok: "#5A2CA0", okInk: "#FFFFFF" },
  tank: { bg: "#FFC9DE", ink: "#06342A", panel: "#FFC9DE", panelInk: "#06342A", sig: "#0B6B57", btn: "#06342A", btnInk: "#FFFFFF", ok: "#0B6B57", okInk: "#FFFFFF" },
  print: { bg: "#1636D9", ink: "#FFFFFF", panel: "#1636D9", panelInk: "#FFFFFF", sig: "#FFFFFF", btn: "#FFFFFF", btnInk: "#1230C4", ok: "#FFE14D", okInk: "#101B5C" },
};

// scale evens out how wide the display faces run, so headings keep fitting when type is swapped.
globalThis.TYPES = {
  checkbox: { display: "Public Sans", weight: 700, body: "Public Sans", scale: 0.95, tracking: "-0.02em" },
  pancake: { display: "Shrikhand", weight: 400, body: "Figtree", scale: 1, tracking: "0" },
  recorder: { display: "B612", weight: 700, body: "B612", scale: 0.86, tracking: "-0.02em" },
  poster: { display: "Big Shoulders", weight: 900, body: "Public Sans", scale: 1.35, tracking: "-0.01em" },
  flaps: { display: "Barlow Condensed", weight: 600, body: "Barlow", scale: 1.2, tracking: "0.01em" },
  passport: { display: "Zilla Slab", weight: 700, body: "Zilla Slab", scale: 1.02, tracking: "-0.01em" },
  tank: { display: "Unbounded", weight: 600, body: "Figtree", scale: 0.76, tracking: "-0.03em" },
  print: { display: "Bricolage", weight: 700, body: "Bricolage", scale: 1, tracking: "-0.02em" },
};

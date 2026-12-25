// Checks every colour pair the sketches use against WCAG AA. Run: node sketches/look/contrast.mjs
import "./tokens.js";
const PAIRS = [["ink", "bg", 4.5], ["btnInk", "btn", 4.5], ["btn", "bg", 3], ["panelInk", "panel", 4.5], ["sig", "panel", 3], ["ok", "panel", 3], ["okInk", "ok", 4.5]];
const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
let bad = 0;
for (const [name, set] of Object.entries(COLOURS))
  console.log(name.padEnd(10), PAIRS.map(([a, b, min]) => { const r = ratio(set[a], set[b]); if (r < min) bad++; return `${a}/${b} ${r.toFixed(1)}${r < min ? " FAIL" : ""}`; }).join("  "));
console.log(bad ? `${bad} pairs fail AA` : "All pairs pass AA");
process.exitCode = bad ? 1 : 0;

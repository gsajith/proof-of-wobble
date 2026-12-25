import { thumbSettings, type Moment } from "./thumb-pad";

const style = (name: string) => (pixels: number) =>
  document.querySelector("main")!.style.setProperty(name, `${pixels}px`);
/** The height the CSS gives the pad. */
const usualHeight = Math.max(104, Math.min(168, innerHeight * 0.2));

/** Each slider: its name in the address, its label, its range and where its value goes. */
const sliders = [
  // A taller pad would not tick: WebKit then looks for the thumb crossing somewhere else.
  ["height", "Pad height, px", 80, 200, 1, usualHeight, style("--pad")],
  ["lift", "Room under the pad, px", 0, 120, 4, 0, style("--lift")],
  ["ticks", "Ticks per moment", 1, 5, 1, 1, (value: number) => (thumbSettings.ticks = value)],
  ["gap", "Between ticks, ms", 50, 1000, 50, 200, (value: number) => (thumbSettings.gapMs = value)],
  ["move", "Switch moves, % of pad width", 30, 90, 5, 70, (value: number) => (thumbSettings.move = value / 100)],
] as const;
const moments: Moment[] = ["FLIP", "HUMAN", "NOPE"];

/** The panel for ?thumb&tune. Its values live in the address, so a reload or a shared link keeps them. */
export function openThumbTuning() {
  const params = new URLSearchParams(location.search);
  const panel = document.createElement("details");
  panel.id = "tune";
  const summary = document.createElement("summary");
  summary.textContent = "Tune";
  panel.append(summary);

  function keep(name: string, value: string) {
    params.set(name, value);
    history.replaceState(null, "", `?${params}`);
  }
  function row(text: string, input: HTMLInputElement) {
    const label = document.createElement("label");
    const words = document.createElement("span");
    words.textContent = text;
    label.append(words, input);
    panel.append(label);
    return words;
  }

  for (const [name, text, min, max, step, start, set] of sliders) {
    const input = document.createElement("input");
    Object.assign(input, { type: "range", min, max, step, value: params.get(name) ?? start });
    const words = row("", input);
    const apply = () => {
      set(input.valueAsNumber);
      words.textContent = `${text}: ${input.value}`;
    };
    input.oninput = apply;
    input.onchange = () => keep(name, input.value);
    apply();
  }
  for (const moment of moments) {
    const input = document.createElement("input");
    Object.assign(input, { type: "checkbox", checked: params.get(moment) !== "off" });
    const apply = () => (thumbSettings.moments[moment] = input.checked);
    input.onchange = () => {
      apply();
      keep(moment, input.checked ? "on" : "off");
    };
    row(`Tick at ${moment}`, input);
    apply();
  }
  document.body.append(panel);
}

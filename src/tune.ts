import { limits } from "./flip-detector";
import type { SignalGraph } from "./signal-graph";

/** A slider for one number in `values`. `per` turns the slider's unit into the number's. */
interface Slider<Values> {
  label: string;
  /** Its parameter in the URL. */
  name: string;
  key: keyof Values;
  min: number;
  max: number;
  step: number;
  unit?: string;
  per?: number;
}

/** Settings that the panel changes while the page runs. */
export interface Tunable<Values> {
  values: Values;
  sliders: readonly Slider<Values>[];
  switches?: readonly { label: string; name: string; key: keyof Values }[];
  /** One of a few named values. `options` maps each to its label. */
  choices?: readonly { label: string; name: string; key: keyof Values; options: Readonly<Record<string, string>> }[];
}

const times: Tunable<typeof limits> = {
  values: limits,
  sliders: [
    { label: "Countdown", name: "countdown", key: "flipMs", min: 5, max: 30, step: 1, unit: " s", per: 1000 },
    { label: "Pass pause", name: "pause", key: "passPauseMs", min: 0, max: 3, step: 0.1, unit: " s", per: 1000 },
  ],
};

/**
 * Hidden aid: opening the page with ?tune adds controls for the countdown, the pause before a pass
 * and the line, or for the settings of `look` in place of the line. They apply at once, and the URL
 * keeps them, so a link carries the settings.
 */
export function showTunePanel<Look extends object>(graph: SignalGraph, look?: Tunable<Look>) {
  const params = new URLSearchParams(location.search);
  const panel = document.createElement("div");
  panel.id = "tune";
  document.getElementById("trace")!.prepend(panel);

  function keep(name: string, value: string) {
    params.set(name, value);
    history.replaceState(null, "", `?${params}`);
  }

  /** A labelled control, with room for its value. */
  function control(text: string, name: string, type: string) {
    const label = document.createElement("label");
    const input = Object.assign(document.createElement("input"), { type, name });
    const value = document.createElement("output");
    label.append(text, input, value);
    panel.append(label);
    return { input, value };
  }

  function addControls<Values extends object>({ values, sliders, switches = [], choices = [] }: Tunable<Values>) {
    const settings = values as Record<keyof Values, number | boolean | string>;
    for (const { label, name, key, options } of choices) {
      const row = document.createElement("label");
      const select = Object.assign(document.createElement("select"), { name });
      select.append(...Object.entries(options).map(([value, text]) => new Option(text, value)));
      row.append(label, select);
      panel.append(row);
      const asked = params.get(name);
      if (asked && Object.hasOwn(options, asked)) settings[key] = asked;
      select.value = String(settings[key]);
      select.addEventListener("change", () => {
        settings[key] = select.value;
        keep(name, select.value);
      });
    }
    for (const { label, name, key, min, max, step, unit = "", per = 1 } of sliders) {
      const { input, value } = control(label, name, "range");
      Object.assign(input, { min, max, step });
      const asked = parseFloat(params.get(name) ?? "");
      // The slider keeps a number from the URL within its range.
      input.value = String(Number.isFinite(asked) ? asked : Number(settings[key]) / per);
      const apply = () => {
        // Rounded, because 0.3 * 1000 is not quite 300.
        settings[key] = Number((input.valueAsNumber * per).toFixed(3));
        value.textContent = input.value + unit;
      };
      apply();
      input.addEventListener("input", apply);
      // Only once the slider is let go: WebKit throws after 100 changes of the URL in 10 seconds.
      input.addEventListener("change", () => keep(name, input.value));
    }
    for (const { label, name, key } of switches) {
      const { input } = control(label, name, "checkbox");
      const asked = params.get(name);
      if (asked) settings[key] = asked === "on";
      input.checked = Boolean(settings[key]);
      input.addEventListener("change", () => {
        settings[key] = input.checked;
        keep(name, input.checked ? "on" : "off");
      });
    }
  }

  addControls(times);
  if (look) {
    addControls(look);
    return;
  }

  const { input: smooth } = control("Smooth line", "line", "checkbox");
  smooth.checked = params.get("line") === "smooth";
  smooth.addEventListener("change", () => {
    graph.setSmooth(smooth.checked);
    keep("line", smooth.checked ? "smooth" : "raw");
  });
}

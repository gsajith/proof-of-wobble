import { limits } from "./flip-detector";
import type { SignalGraph } from "./signal-graph";

/** The sliders. Their names are the URL's parameters, in seconds. */
const sliders = [
  { label: "Countdown", name: "countdown", limit: "flipMs", min: 5, max: 30, step: 1 },
  { label: "Pass pause", name: "pause", limit: "passPauseMs", min: 0, max: 3, step: 0.1 },
] as const;

/**
 * Hidden aid: opening the page with ?tune adds controls for the countdown, the pause before a pass
 * and the line. They apply at once, and the URL keeps them, so a link carries the settings.
 */
export function showTunePanel(graph: SignalGraph) {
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

  for (const { label, name, limit, min, max, step } of sliders) {
    const { input, value } = control(label, name, "range");
    Object.assign(input, { min, max, step });
    const asked = parseFloat(params.get(name) ?? "");
    // The slider keeps a number from the URL within its range.
    input.value = String(Number.isFinite(asked) ? asked : limits[limit] / 1000);
    const apply = () => {
      limits[limit] = Math.round(input.valueAsNumber * 1000);
      value.textContent = `${input.value} s`;
    };
    apply();
    input.addEventListener("input", apply);
    // Only once the slider is let go: WebKit throws after 100 changes of the URL in 10 seconds.
    input.addEventListener("change", () => keep(name, input.value));
  }

  const { input: smooth } = control("Smooth line", "line", "checkbox");
  smooth.checked = params.get("line") === "smooth";
  smooth.addEventListener("change", () => {
    graph.setSmooth(smooth.checked);
    keep("line", smooth.checked ? "smooth" : "raw");
  });
}

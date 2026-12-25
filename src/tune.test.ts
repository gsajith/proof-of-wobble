import { beforeEach, expect, test, vi } from "vitest";
import html from "../index.html?raw";
import { limits } from "./flip-detector";
import type { SignalGraph } from "./signal-graph";
import { showTunePanel } from "./tune";

const graph = { show() {}, add() {}, setSmooth: vi.fn() } satisfies SignalGraph;
const defaults = { ...limits };
const input = (name: string) => document.querySelector<HTMLInputElement>(`#tune [name="${name}"]`)!;

function open(query: string) {
  Object.assign(limits, defaults);
  history.replaceState(null, "", `/${query}`);
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  showTunePanel(graph);
}
beforeEach(() => open("?tune"));

test("the panel starts at the defaults", () => {
  expect(limits).toEqual(defaults);
  expect([input("countdown").value, input("pause").value]).toEqual(["15", "1"]);
});

test("changes apply at once and survive a reload through the URL", () => {
  for (const [name, value] of [["countdown", "8"], ["pause", "0.4"]] as const) {
    input(name).value = value;
    input(name).dispatchEvent(new Event("input"));
  }
  expect(limits).toMatchObject({ flipMs: 8000, passPauseMs: 400 });
  // Not on every step of a drag, which WebKit refuses.
  expect(location.search).toBe("?tune");
  for (const name of ["countdown", "pause"]) input(name).dispatchEvent(new Event("change"));
  input("line").click();
  expect(graph.setSmooth).toHaveBeenLastCalledWith(true);

  open(location.search);
  expect(limits).toMatchObject({ flipMs: 8000, passPauseMs: 400 });
  expect(input("line").checked).toBe(true);
});

test("a link's numbers stay within the sliders, and anything else is the default", () => {
  open("?tune&countdown=900&pause=soon");
  expect(limits).toMatchObject({ flipMs: 30_000, passPauseMs: defaults.passPauseMs });
  open("?tune&countdown=Infinity");
  expect(limits).toEqual(defaults);
});

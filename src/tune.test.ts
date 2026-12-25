import { beforeEach, expect, test, vi } from "vitest";
import html from "../index.html?raw";
import { limits } from "./flip-detector";
import { look, tunableLook } from "./print-settings";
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

test("with ?print every setting of the look applies at once and survives a reload", () => {
  const defaultLook = { ...look };
  const openPrint = (query: string) => {
    Object.assign(look, defaultLook);
    history.replaceState(null, "", `/${query}`);
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
    showTunePanel(graph, tunableLook);
  };
  openPrint("?print&tune");
  expect(look).toEqual(defaultLook);
  for (const { name } of tunableLook.sliders) {
    input(name).value = input(name).max;
    input(name).dispatchEvent(new Event("input"));
    input(name).dispatchEvent(new Event("change"));
  }
  for (const { name } of tunableLook.switches!) input(name).click();
  for (const { name, options } of tunableLook.choices!) {
    const select = document.querySelector<HTMLSelectElement>(`#tune [name="${name}"]`)!;
    select.value = Object.keys(options).at(-1)!;
    select.dispatchEvent(new Event("change"));
  }
  const changed = { ...look };
  for (const key of Object.keys(look) as (keyof typeof look)[]) expect([key, look[key]]).not.toEqual([key, defaultLook[key]]);

  openPrint(location.search);
  expect(look).toEqual(changed);
  openPrint("?print&tune&finish=glitter");
  expect(look.finish).toBe(defaultLook.finish);
  Object.assign(look, defaultLook);
});

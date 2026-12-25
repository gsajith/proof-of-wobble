import { beforeEach, expect, test } from "vitest";
import html from "../index.html?raw";
import { limits } from "./flip-detector";
import { look, tunableLook } from "./print-settings";
import { showTunePanel } from "./tune";

const defaults = { ...limits };
const input = (name: string) => document.querySelector<HTMLInputElement>(`#tune [name="${name}"]`)!;

function open(query: string) {
  Object.assign(limits, defaults);
  history.replaceState(null, "", `/${query}`);
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  showTunePanel(tunableLook);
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

  open(location.search);
  expect(limits).toMatchObject({ flipMs: 8000, passPauseMs: 400 });
});

test("a link's numbers stay within the sliders, and anything else is the default", () => {
  open("?tune&countdown=900&pause=soon");
  expect(limits).toMatchObject({ flipMs: 30_000, passPauseMs: defaults.passPauseMs });
  open("?tune&countdown=Infinity");
  expect(limits).toEqual(defaults);
});

test("every setting of the look applies at once and survives a reload", () => {
  const defaultLook = { ...look };
  const openLook = (query: string) => {
    Object.assign(look, defaultLook);
    history.replaceState(null, "", `/${query}`);
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
    showTunePanel(tunableLook);
  };
  openLook("?tune");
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

  openLook(location.search);
  expect(look).toEqual(changed);
  openLook("?tune&finish=glitter");
  expect(look.finish).toBe(defaultLook.finish);
  Object.assign(look, defaultLook);
});

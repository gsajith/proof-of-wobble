import { startPage } from "./page";
import { hasMotionEvents, phoneMotion } from "./phone-motion";
import { createSignalGraph } from "./signal-graph";
import { createThumbPad } from "./thumb-pad";

const params = new URLSearchParams(location.search);
// For comparing the two on a phone: ?line=smooth draws the signal as a curve through averages.
const graph = createSignalGraph(document.querySelector("canvas")!, { smooth: params.get("line") === "smooth" });
// Hidden aid: opening the page with ?trace adds a Save trace button.
// ?thumb adds a pad to hold through the flip, so an iPhone can tick when the flip is confirmed.
const pad = params.has("thumb") ? createThumbPad(document.getElementById("action")!) : undefined;
const options = { canSaveTrace: params.has("trace"), pad };

// ?thumb&tune opens a panel with the pad's settings, which it keeps in the address.
if (pad && params.has("tune")) (await import("./thumb-tune")).openThumbTuning();

// On the dev server and on Vercel's previews, ?replay=<name> plays one of the traces named in
// replay.ts, such as ?replay=fast. &skip=14 plays its first 14 seconds at once, and &tap waits for
// a tap on Start.
// The production build drops all of it, so only real readings can pass.
const replayed = import.meta.env.MODE !== "production" ? params.get("replay") : null;
if (replayed) {
  const { replay } = await import("./replay");
  startPage(replay(replayed, Number(params.get("skip")) * 1000), graph, options);
  if (!params.has("tap")) document.getElementById("button")!.click();
} else {
  startPage(hasMotionEvents() ? phoneMotion : undefined, graph, options);
}

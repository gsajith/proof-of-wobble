import { startPage } from "./page";
import { hasMotionEvents, phoneMotion } from "./phone-motion";
import { createSignalGraph } from "./signal-graph";
import { showTunePanel } from "./tune";

const params = new URLSearchParams(location.search);
// For comparing the two on a phone: ?line=smooth draws the signal as a curve through averages.
const graph = createSignalGraph(document.querySelector("canvas")!, { smooth: params.get("line") === "smooth" });
if (params.has("tune")) showTunePanel(graph);
// Hidden aid: opening the page with ?trace adds a Save trace button.
const options = { canSaveTrace: params.has("trace") };

// On the dev server and on Vercel's previews, ?replay=<name> plays one of the traces named in
// replay.ts, such as ?replay=fast. &skip=14 plays its first 14 seconds at once, though the
// countdown still takes its whole time, and &tap waits for a tap on Start.
// The production build drops all of it, so only real readings can pass.
const replayed = import.meta.env.MODE !== "production" ? params.get("replay") : null;
if (replayed) {
  const { replay } = await import("./replay");
  startPage(replay(replayed, Number(params.get("skip")) * 1000), graph, options);
  if (!params.has("tap")) document.getElementById("button")!.click();
} else {
  startPage(hasMotionEvents() ? phoneMotion : undefined, graph, options);
}

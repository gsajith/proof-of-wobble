import { startPage } from "./page";
import { hasMotionEvents, phoneMotion } from "./phone-motion";
import { openPrintPage } from "./print-page";

const params = new URLSearchParams(location.search);
// Hidden aids: ?tune adds the tuning panel, and ?trace a Save trace button.
const graph = openPrintPage({ tune: params.has("tune") });
const options = { canSaveTrace: params.has("trace") };

// On the dev server and on Vercel's previews, ?replay=<name> plays one of the traces named in
// replay.ts, such as ?replay=fast. &skip=14 plays its first 14 seconds at once, though the
// countdown still takes its whole time, and &tap waits for a tap on Start.
// The production build drops all of it, so only real readings can pass.
const replayed = import.meta.env.MODE !== "production" ? params.get("replay") : null;
if (replayed) {
  const { replay } = await import("./replay");
  // The card is there to be tilted, so after the trace the phone's own sensors take over.
  const then = hasMotionEvents() ? phoneMotion : undefined;
  startPage(replay(replayed, Number(params.get("skip")) * 1000, then), graph, options);
  if (!params.has("tap")) document.getElementById("button")!.click();
} else {
  startPage(hasMotionEvents() ? phoneMotion : undefined, graph, options);
}

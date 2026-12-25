import { startPage } from "./page";
import { hasMotionEvents, phoneMotion } from "./phone-motion";

const params = new URLSearchParams(location.search);
// Hidden aid: opening the page with ?trace adds a Save trace button.
const options = { canSaveTrace: params.has("trace") };

// On the dev server, ?replay=<name> plays one of the traces named in replay.ts, such as ?replay=fast.
// The production build drops all of it, so only real readings can pass.
const replayed = import.meta.env.DEV ? params.get("replay") : null;
if (replayed) {
  const { replay } = await import("./replay");
  startPage(replay(replayed), options);
  document.getElementById("start")!.click();
} else {
  startPage(hasMotionEvents() ? phoneMotion : undefined, options);
}

import { createCard } from "./card";
import { createPrint } from "./print";
import "./print.css";
import { tunableLook } from "./print-settings";
import type { SignalGraph } from "./signal-graph";
import { showTunePanel } from "./tune";

/** Sets the page up for ?print, and answers what draws on it. */
export function openPrintPage({ tune }: { tune: boolean }): SignalGraph {
  const card = createCard();
  const print = createPrint(document.querySelector("canvas")!, card);
  if (tune) {
    showTunePanel(print, tunableLook);
    const panel = document.getElementById("tune")!;
    panel.addEventListener("input", print.redraw);
    const again = Object.assign(document.createElement("button"), { type: "button", textContent: "Replay the zoom" });
    again.addEventListener("click", card.replay);
    panel.append(again);
    // The controls are many, so they fold away.
    const fold = document.createElement("details");
    fold.id = "tune-fold";
    fold.append(Object.assign(document.createElement("summary"), { textContent: "Tune" }), panel);
    document.body.append(fold);
  }
  return print;
}

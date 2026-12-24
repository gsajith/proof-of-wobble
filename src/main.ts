import { startPage } from "./page";
import { hasMotionEvents, phoneMotion } from "./phone-motion";

startPage(hasMotionEvents() ? phoneMotion : undefined, {
  // Hidden aid: opening the page with ?trace adds a Save trace button.
  canSaveTrace: new URLSearchParams(location.search).has("trace"),
});

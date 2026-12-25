/**
 * WebKit follows a finger on a switch once it has been down for 200 ms. Moving the switch before that
 * would be taken as where the finger began, and nothing would tick.
 */
const FOLLOWED_AFTER_MS = 300;

/** The moments an iPhone can tick at, by the word that comes on screen. */
export type Moment = "FLIP" | "HUMAN" | "NOPE";

/** What Gautham settles on his phone with ?thumb&tune. Changes apply at once. */
export const thumbSettings = {
  /** How many ticks a moment gets, and how long after one tick the switch moves for the next. */
  ticks: 1,
  gapMs: 200,
  /** How far the switch moves, as a share of the pad's width. Its middle has to pass the thumb. */
  move: 0.7,
  moments: { FLIP: true, HUMAN: true, NOPE: true } as Record<Moment, boolean>,
};

/** A pad to keep a thumb on through the flip. */
export interface ThumbPad {
  readonly held: boolean;
  show(as: "hidden" | "hold" | "let go"): void;
  /** Makes an iPhone tick the next time the thumb shifts, if it is down. */
  tick(moment: Moment): void;
  /** The thumb went down or came up. */
  onHold: (held: boolean) => void;
  /** The thumb shifted, this long after `tick` was called, so an iPhone ticks now. */
  onTick: (afterMs: number) => void;
}

/**
 * The only known way for an iPhone to tick without a new tap. An unseen switch lies under the thumb,
 * and the pad moves it so that the thumb is suddenly on the other side of its middle. At the next real
 * touchmove WebKit takes that as the thumb flipping the switch, and ticks. A thumb held perfectly
 * still sends no touchmove, so it gets no tick. The idea is from github.com/lochie/web-haptics/pull/43.
 */
export function createThumbPad(after: HTMLElement): ThumbPad {
  const element = document.createElement("div");
  element.id = "pad";
  element.hidden = true;
  // VoiceOver can't hold it, and the flip counts without it.
  element.ariaHidden = "true";
  const label = document.createElement("span");
  let unseen = newSwitch();
  element.append(label, unseen);
  after.after(element);

  let touch: number | undefined;
  /** The thumb's place on the pad, in pixels from its left edge. */
  let x = 0;
  /** Which side of the switch's middle the thumb is on. */
  let on = false;
  /** The ticks still to come for the last moment, and when it was. */
  let due = 0;
  let askedAt = 0;
  /** The switch has moved for the next of them. */
  let moved = false;
  let pressedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function place() {
    unseen.style.left = `${x - (0.5 + (on ? 0.5 : -0.5) * thumbSettings.move) * element.clientWidth}px`;
    // Lays the page out now. WebKit looks at the switch right after our touchmove listener.
    unseen.getBoundingClientRect();
  }

  const thumb = (event: TouchEvent) => [...event.changedTouches].find(({ identifier }) => identifier === touch);

  function follow({ clientX }: Touch) {
    x = clientX - element.getBoundingClientRect().left;
    place();
  }

  function press(event: TouchEvent) {
    if (touch !== undefined) return;
    const first = event.changedTouches[0]!;
    touch = first.identifier;
    pressedAt = performance.now();
    on = false;
    follow(first);
    element.classList.add("held");
    pad.onHold(true);
  }

  function shift(event: TouchEvent) {
    const now = thumb(event);
    if (!now) return;
    // Also without a tick to give, so a drifting thumb never crosses the middle by itself.
    follow(now);
    if (!moved) return;
    moved = false;
    if (--due > 0) crossIn(thumbSettings.gapMs);
    pad.onTick(performance.now() - askedAt);
  }

  /** Moves the switch's middle to the thumb's other side, so its next shift ticks. */
  function crossIn(ms: number) {
    timer = setTimeout(() => {
      on = !on;
      moved = true;
      place();
    }, ms);
  }

  function lift(event: TouchEvent) {
    if (!thumb(event)) return;
    touch = undefined;
    due = 0;
    moved = false;
    clearTimeout(timer);
    // Or WebKit takes the lift for a tap on the switch, and ticks.
    unseen.disabled = true;
    // WebKit remembers the first touch a switch gets, so each touch needs a new one. It still has to
    // handle this touch's end on the old one.
    const old = unseen;
    unseen = newSwitch();
    setTimeout(() => old.replaceWith(unseen));
    element.classList.remove("held");
    pad.onHold(false);
  }

  element.addEventListener("touchstart", press, { passive: true });
  element.addEventListener("touchmove", shift, { passive: true });
  element.addEventListener("touchend", lift);
  element.addEventListener("touchcancel", lift);

  const pad: ThumbPad = {
    get held() {
      return touch !== undefined;
    },
    show(as) {
      element.hidden = as === "hidden";
      element.classList.toggle("let-go", as === "let go");
      label.textContent = as === "let go" ? "Let go" : "Hold here";
    },
    tick(moment) {
      if (touch === undefined || !thumbSettings.moments[moment]) return;
      const waiting = due > 0;
      due = thumbSettings.ticks;
      askedAt = performance.now();
      // One is still to come. Moving the switch again before the thumb shifts would undo it.
      if (!waiting) crossIn(Math.max(0, pressedAt + FOLLOWED_AFTER_MS - askedAt));
    },
    onHold() {},
    onTick() {},
  };
  return pad;
}

function newSwitch() {
  const unseen = document.createElement("input");
  unseen.type = "checkbox";
  unseen.setAttribute("switch", "");
  unseen.tabIndex = -1;
  return unseen;
}

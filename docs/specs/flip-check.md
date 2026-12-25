# Flip check: the first demo

Source: Gautham's kickoff answers of 2026-12-24. Terms are in [GLOSSARY.md](../../GLOSSARY.md), decisions in [docs/adr](../adr).

## Problem statement

Gautham wants to show that a phone's motion sensors can work as a playful captcha. Today there is nothing to film or hand to someone. The idea only lands when a person sees a real phone react to a real flip.

## Solution

A web page for iPhone. It greets the person with HELLO and a Start button. After the tap it asks them to lay the phone on a table, then pick it up, flip it upside down and flip it back. A signal graph moves with the phone throughout. When the phone is back, the graph's line bends into a checkmark that says they are human. With no flip within 15 seconds of tapping Start, it breaks into an X. Rules in the browser make the decision from the signal, so a phone that never flipped never gets the checkmark.

## User stories

1. As a person taking the flip check, I want to know what the check is before I start, and to lay my phone flat once I have, so that I begin correctly.
2. As a person taking the flip check, I want one obvious Start button, so that I know what to do first.
3. As a person taking the flip check, I want the motion-permission prompt to appear only after I tap Start, so that I know why it is asking.
4. As a person who allowed motion access, I want the attempt to begin without a second tap on Start, so that the prompt does not break the flow.
5. As a person who refused motion access, I want to be told what happened and how to allow it, so that I can recover.
6. As a person whose phone is not flat and still, I want to be asked to lay it down, so that the attempt can begin.
7. As a person taking the flip check, I want to be told to pick the phone up, flip it upside down and flip it back, so that I know the whole action before the screen faces away from me.
8. As a person taking the flip check, I want the signal graph to move as my phone moves, so that I can see it is really sensing me.
9. As a person who completed a flip, I want to see the checkmark arrive soon after I look at the screen again, so that I know I passed.
10. As a person who flipped the phone over either its long or its short edge, I want both to count, so that I can flip it naturally.
11. As a person who flips slowly or quickly, I want either to count, so that I do not need to match a hidden speed.
12. As a person who made a partial flip, I want to be able to try the flip again within the 15 seconds, so that one bad movement does not end the attempt.
13. As a person in the middle of an attempt, I want to start over, so that I always have a way out.
14. As a person who passed or failed, I want to go again with one tap, so that I can show someone else or try once more.
15. As a person whose phone turns the page sideways during a flip, I want the attempt to continue, so that screen rotation does not cost me the check.
16. As a person who left the page or locked the phone mid-attempt, I want to return to the start, so that I am not judged on a gap in the signal.
17. As a visitor on a computer or an unsupported phone, I want to be told to open the page on a phone, so that I am not left with a dead Start button.
18. As a person using VoiceOver, I want instructions and the checkmark announced, so that I can follow the check without seeing it.
19. As a person who prefers reduced motion, I want a calmer checkmark, so that the page respects my setting.
20. As a person who cares about privacy, I want my signal to stay on my phone, so that taking the check costs me nothing.
21. As Gautham, I want the page to work in Safari on my iPhone, so that I can film it.
22. As Gautham, I want to confirm the permission prompt in Chrome on my iPhone, so that I know whether I can rely on it.
23. As Gautham, I want a phone left on the table never to pass, so that the demo is honest.
24. As Gautham, I want a shake or a tilt never to pass, so that the check means a flip happened.
25. As Gautham, I want the signal graph to read well on camera, so that the video explains itself.
26. As Gautham, I want to pick the look from several real pages, so that I choose by seeing.
27. As Gautham, I want to save a trace from my phone, so that the rules can be tuned on my own hand.
28. As an agent working on this repo, I want to replay a trace in a desktop browser, so that I can see the graph and checkmark without a phone.
29. As an agent working on this repo, I want the rules tested against traces, so that tuning cannot silently break them.

## Implementation decisions

- One static page built with Vite and plain TypeScript (ADR 0006). No server, model, analytics or storage of signals (ADR 0001).
- Four parts. The motion source asks for permission and emits readings. The flip detector turns readings into progress and a result. The signal graph draws readings. The page moves through its states and connects the other three.
- A reading holds a timestamp, acceleration including gravity on three axes, and rotation rate on three axes. A trace is a list of readings. The real sensor and a replayed trace provide readings through the same interface.
- iPhone browsers require the permission request to come directly from a tap, on an HTTPS page. The request happens in the Start tap itself, with nothing awaited before it.
- The page states are: ready, asking permission, permission refused, unsupported, waiting for the resting start, watching for the flip, passed, failed.
- The flip detector is a pure module with no browser access. It takes readings in order and reports one of: waiting for the resting start, watching, upside down, flipped, too late, passed, failed. Flipped and too late are decided but not shown yet. The page keeps the time and tells the detector when it is up.
- The detector learns which way gravity points during the resting start and measures turns relative to that. This avoids depending on the sign convention a browser uses.
- A pass needs all of these in order: a resting start, a turn to nearly upside down, and a return to nearly screen up. Rotation-rate readings must also agree that the phone turned through that movement. A partial flip returns the detector to watching.
- An attempt fails with no flip within 15 seconds of tapping Start. The time runs once and nothing resets it: not the permission prompt, the resting start or putting the phone back down.
- A countdown bar on the button's bottom edge drains over those 15 seconds at one pace, from the tap on Start. It goes when the flip is done or the time is up.
- A result shows once the screen no longer faces the floor and the phone has slowed down, so the person sees it arrive. A pass is held back another second, with the line still live and the countdown bar gone.
- Motion explains each change: the word turns over as the phone does, and the line bends from one state's shape into the next, always equally thick, with its end cut flat. With reduced motion both fade instead.
- Starting values are chosen from synthetic traces, then tuned on Gautham's own flips and one or two fake attempts. They live together in one place.
- `?tune` shows a panel, on the live page too, with the countdown's length, the pause before a pass and a raw or smooth line. Changes apply at once and stay in the URL, so a link carries them. The defaults stay in the detector's one limits object.
- Trace saving is a hidden aid reached with a URL parameter. The trace leaves the phone only if Gautham shares it himself.
- A development-only URL parameter replays a trace, so the graph and checkmark can be reached in one action on a desktop. It works on Vercel's previews too. It is absent from the production build, where only real sensor readings can pass.
- The look follows the direction Gautham picked, the poster in `sketches/poster/` (ADR 0004). It is the reference for the signal graph and the checkmark. Its signal is simulated, and the build leaves it out.

### The print, behind `?print`

- `?print` opens a second look that may replace the first (ADR 0007). The flip check itself is the same.
- The signal is drawn as a print. Its rings are faint before Start. The sweep inks them clockwise from the top over the 15 seconds, and the phone's motion bends them where the sweep is. There is no countdown bar.
- A small phone in the middle of the print moves as the real one does. The rotation rate turns it and gravity corrects it. Nothing senses which way the phone points on the table, so the drawing slowly drifts back to straight. The screen stands for the table: a phone lying flat is drawn straight on, an edge that is lifted comes out towards the viewer, and the shadow grows as the phone rises.
- The big word turns with the small phone and in the same direction: from side to side when the phone goes over its long edge, and from top to bottom when it goes over its short edge. A diagonal flip takes the axis with the most of the turn. The word picks its axis as the flip begins, and again on the way back.
- On a pass, plain rings close the rest of the circle and the checkmark takes the small phone's place. On a fail, the X does.
- One second after a pass the page itself shrinks and tips back until it is the card. It gains VERIFIED, the verification number, and the date and time of the pass. The drawing grows into the room of the message, which only says how many seconds the pass took. The words, the rings and the number keep to one margin. The ground behind the card is dark, and the tuning panel can make it white.
- The card has a visible edge and a shadow, and turns against the phone. That comes from the same readings as the flip, so replayed traces show it too. The tilt counts from how the phone is held when the zoom ends, and a new way of holding it becomes the middle over about 20 seconds.
- Side to side turns the card around its vertical axis alone, and back and forward around its horizontal axis alone. A small stray turn around the other axis is left out.
- One light follows the tilt. It drives the glare, the hue and glitter of the foil, and the bright rims that make the ink look raised. Away from it the ink is flat black.
- The glare is a plain white streak. The tuning panel can pick foil in its place: over the whole card, on a round seal behind a black checkmark, on the seal and the ink, or gold.
- With reduced motion the card appears without a zoom and does not turn. The small phone still shows how the phone is held, without easing.
- `?print&tune` adds every setting of the look to the tuning panel. After a replayed trace, the phone's own sensors move the card.

## Testing decisions

- Tests check outside behavior: a trace goes in and a result comes out. They do not check internal angles or intermediate counters.
- There is one unit-test seam, the flip detector fed with traces. The repo has no existing tests to follow.
- Passing traces: a flip over the long edge, one over the short edge, a slow one and a fast one.
- Traces that must not pass: a phone at rest, a lift and return without a flip, a partial flip, a shake, and a phone turned upside down and left there. The last one runs out of time, and fails once it is turned back.
- The graph and checkmark are checked by replaying traces in a desktop browser. They get no unit tests.
- One test replays a flip and a fail in headless Chrome at three iPhone sizes and fails if anything is drawn in the canvas's bottom row, because a canvas cuts off what is past its edge without a sign.
- Every iPhone browser draws with WebKit, and CI has only Chrome. Faults that only WebKit shows are tested by their cause: points that nearly touch on the smooth line, and the word drawn before its font. The default line has a point for every reading, so WebKit can leave gaps in it. Gautham chose that on 2026-12-24 because the smooth line, still at `?line=smooth`, jumped on his phone. Before showing drawing changes, run the canvas tests with `WEBKIT=1` and look at them in WebKit at 3x: `scripts/film.mjs` shoots every state and films every transition.
- No agent can test phone sensors in a desktop browser. Gautham checks sensor work on his own iPhone at https://proof-of-wobble.vercel.app after each merge, because that address serves `main`.

## Out of scope

- Detecting robots or scripted attackers (ADR 0003). A fail means only that no flip happened in time.
- Android, and any iPhone browser other than Safari and Chrome (ADR 0002).
- A server, a trained model, accounts and collecting anyone's signals.
- The two later phases below.

## Later phases

**Phase 2: hand-wobble check.** The person holds the phone, and the check looks for the small natural movements of a human hand. Gautham called this "a nice follow-up demo". How it decides, and what the person sees, is not settled and gets its own spec.

**Phase 3: human-only feed.** A real social feed where people use Sign in with X and every post requires an action with the phone. It has a server, and the check runs there; a Vercel serverless function is fine. It needs its own grill before a spec and a full security audit before it goes public.

## Assumptions

The answers do not settle these. Each is the simplest reading, and Gautham can overrule any of them.

1. "Upside down" means the screen faces the floor, not the phone turned head to toe while still facing the person.
2. The phone passes once it is screen up again, in the hand or on the surface. It does not have to be put back down.
3. Both flip directions and both edges count.
4. Gautham set a time limit on 2026-12-24: no flip within 15 seconds is a fail. After trying it on his phone the same day, he moved the start of those seconds from picking the phone up to tapping Start.
5. "Fake attempts" for tuning means movements by hand that are not flips, such as a shake or a partial flip.
6. The page sends no signals anywhere and has no analytics.
7. No sound is required. Nothing relies on vibration either. An iPhone ticks only when a finger lands on a switch control, so an unseen one covers the button. The end of the resting start and a pass come from the sensors, so they can't tick there. Where the browser lets a page vibrate, all three do.
8. The page is in English and is a standalone demo, not a widget other sites can embed.
9. The page is public at its Vercel address but is not launched or promoted. If that changes, run `/seo-audit` first.
10. The test traces of Gautham's hand are committed to this public repo. They hold only motion numbers and times.

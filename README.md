# Proof of Wobble

[![An orange card that says Verified human, next to the words Flip your phone to prove you're human. A proof of concept.](public/share.png)](https://proof-of-wobble.vercel.app)

A toy proof-of-concept captcha. You flip your phone over and back, and its motion sensors check that you did.

Try it at **[proof-of-wobble.vercel.app](https://proof-of-wobble.vercel.app)**. Open it on a phone.

![Five stills of one pass. HELLO, with a Start button. FLAT, lay it on a table. FLIP, with the word and a small phone turning. HUMAN, with a checkmark. Then the orange card that says Verified human.](docs/flow.png)

## How it works

The page reads the phone's acceleration and rotation rate. Hand-written rules in the browser decide from those readings, with no trained model.

1. **Flat.** The phone has to lie screen up and still before a flip counts. A hand trembles and a table doesn't, so holding the phone level isn't enough.
2. **Flip.** The screen turns to the floor and comes back up. Acceleration and rotation rate must both show the turn, so a hard shake doesn't pass. Either edge works, and so does either direction.
3. **15 seconds.** The countdown starts when you tap Start, and nothing resets it. Without a flip in that time you get an X. A partial flip doesn't end the attempt, so you can try again until the time is up.

The rings are your flip. A sweep inks them as the time runs, and the phone's motion bends them where the sweep is. After a pass, the page shrinks into a card that tilts against your phone. The number on the card is decoration, and nothing checks it.

The rules are in [`src/flip-detector.ts`](src/flip-detector.ts), with every angle, speed and time in one `limits` object at the top. The [spec](docs/specs/flip-check.md) covers the rest, and the [decision records](docs/adr) say why.

## What it doesn't do

It proves that a flip happened, and nothing more.

- It can't tell a person from a robot that flips the phone.
- It can't tell real sensor readings from fake ones that a program feeds to the page.
- No server checks the result, so anyone can edit the page to say they passed.
- The rings don't identify you. Your next flip draws different ones.

This is a concept, not a security product. Don't put it in front of anything you need to protect.

The page doesn't send your motion readings anywhere.

## Browser support

| Where | What was tried |
| --- | --- |
| Safari on iPhone | This is the target. A real flip passes. |
| Brave on iPhone | A real flip passes. Locking the phone mid-attempt should return the page to Start. It does in Safari, but not here. |
| Chrome on iPhone | Meant to work, but not confirmed yet. |
| Android | Not tested. |
| Computers | No motion sensors, so after you tap Start the page asks you to open it on a phone. |

An iPhone asks for motion access after you tap Start. Tap Allow. If you refused and the browser doesn't ask again, quit it and reopen the page.

## Run it locally

```sh
npm install
npm run dev
```

A computer has no motion sensors, so replay a trace, which is a saved set of readings. Add `?replay=flip-then-tilt` to the address that Vite prints. It plays a flip through to the card.

iPhones only give motion readings to HTTPS pages. To try your changes on one, deploy them or put HTTPS in front of the dev server.

```sh
npm run typecheck
npm test
npm run build
```

The tests replay traces through the rules and the page. Some of them open Google Chrome, so install it first.

### URL parameters

| Parameter | What it does |
| --- | --- |
| `?tune` | Adds a panel for the countdown, the pause before a pass, and the look. The URL keeps what you change. |
| `?trace` | Adds a Save trace button once an attempt starts. It shares the readings as a file, or copies them. |
| `?replay=<name>` | Plays a trace in place of the sensors. The names are in [`src/synthetic-traces.ts`](src/synthetic-traces.ts) and [`src/recorded-traces.ts`](src/recorded-traces.ts). |
| `&tap` | With `?replay`, waits for you to tap Start. |
| `&skip=<seconds>` | With `?replay`, plays that much of the trace at once. |

`?tune` and `?trace` work on the live page too. The production build leaves `?replay` out.

## Licence

The code is MIT licensed, see [LICENSE](LICENSE).

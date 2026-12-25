# Proof of Wobble

A toy proof-of-human captcha that uses how a person moves their phone. It may only ever be a proof-of-concept video.

## Language

**Flip check**:
The captcha in the first demo. A person starts with the phone resting flat, does one flip, and gets the checkmark.
_Avoid_: Challenge, puzzle, gesture test

**Flip**:
Picking the phone up, turning it upside down so the screen faces the floor, and turning it back so the screen faces up.
_Avoid_: Rotation, spin, shake

**Resting start**:
The phone lying flat and still, screen up, just before a flip.
_Avoid_: Calibration, idle

**Attempt**:
One try at the flip check, from Start until the checkmark or the X, or until the person starts over.
_Avoid_: Session, run

**Partial flip**:
A movement that never turns the phone fully upside down, or never brings it back. It does not pass, and does not end the attempt.
_Avoid_: Failure, robot

**Checkmark**:
The moment that tells the person they passed the flip check and are human.
_Avoid_: Success screen, badge

**X**:
The moment that tells the person they failed: no flip within 15 seconds of tapping Start. It says nothing about robots.
_Avoid_: Cross, error, rejection

**Countdown bar**:
The bar that drains over the 15 seconds a person has for the flip, from the tap on Start.
_Avoid_: Progress bar, timer

**Signal**:
What the phone's motion sensors report while an attempt is under way.
_Avoid_: Telemetry, data

**Signal graph**:
The live drawing of the signal on screen during an attempt.
_Avoid_: Chart, visualizer

**Print**:
The signal drawn as rings round a circle, behind `?print`. It belongs to one flip, not to a person.
_Avoid_: Fingerprint, biometric, ID

**Sweep**:
The edge that goes once round the print in the 15 seconds a person has for the flip, and inks the rings behind it. With the print it takes the place of the countdown bar.
_Avoid_: Progress ring, spinner

**Card**:
What the page becomes after a pass with the print: an orange card that says VERIFIED HUMAN and turns against the phone.
_Avoid_: Badge, certificate, licence

**Seal**:
The round patch of foil behind the checkmark that some of the card's finishes have. It is decoration.
_Avoid_: Hologram, badge

**Verification number**:
The code on the card, made from the motion and the time of the pass. It is decoration, and nothing checks it.
_Avoid_: ID, serial number, token

**Trace**:
A saved signal from one attempt, used to tune and test the flip check.
_Avoid_: Log, recording, sample

**Hand wobble**:
The small natural movements of a hand holding a phone. The second demo is built on it; the flip check does not measure it.
_Avoid_: Jitter, noise, tremor

**Human-only feed**:
The third demo: a social feed where every post requires a check with the phone.
_Avoid_: Fake social app

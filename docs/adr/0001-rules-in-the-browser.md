# Decide the flip check with rules in the browser

The first demo decides whether a flip happened with hand-written rules that run on the phone. It has no server, no trained model and no data collection. Gautham considered a small on-device model and faking the result, then chose "Rules in the browser". The demo may only become a video, and rules can be tuned on his own hand plus one or two fake attempts.

## Consequences

- Anyone can fake a pass by editing the page or feeding it false sensor readings. That is acceptable for a demo that protects nothing.
- The result must come from the signal. It is never hard-coded to pass.
- A trained model is a possible second version. The human-only feed needs its check on a server, so it cannot reuse this decision (see ADR 0005).

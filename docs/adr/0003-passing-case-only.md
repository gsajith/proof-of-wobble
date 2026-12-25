# Show the passing case only

The original idea was to tell a human flip from a robotic one. Gautham dropped the robot from the demo: "even showing the passing case is a compelling idea". There is no robot rig, scripted attacker or robot verdict. The flip check still has to tell a flip from no flip, so a phone left on the table or a partial flip never gets the checkmark.

## Update, 2026-12-24

Gautham added one failing case: no flip within 15 seconds of picking the phone up ends in an X. It means the flip did not happen in time, not that a robot was found.

## Consequences

The checkmark says "human", but the check only proves that a flip happened. Do not claim in the page, the video or the docs that it detects robots.

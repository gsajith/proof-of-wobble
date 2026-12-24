# Build three demos in order, flip check first

The order is the flip check, then the hand-wobble check, then the human-only feed. The original idea led with micro-wobbles, but Gautham chose the flip as the main demo because it is an action people can see. He called the wobble "a nice follow-up demo" and said of the feed, "I just want the 'captcha' demo first".

## Consequences

- Do not add accounts, a server or wobble analysis to the first demo to prepare for later ones.
- The feed uses real Sign in with X, a server, and a check that runs on that server. It needs its own grill before a spec, and a security audit before it goes public.

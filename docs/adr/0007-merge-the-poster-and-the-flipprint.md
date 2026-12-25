# Merge the poster with the Flipprint

Gautham chose the poster from the sketches (ADR 0004). On 2026-12-24 he asked to combine it with look 8, the Flipprint: "I do think I want the flipprint to be visible the whole time, and in that case the circle going around can itself be the countdown timer". So the poster keeps its ground, its ink, its big word and its button. The print takes the place of the line and of the countdown bar, and a pass ends on a card.

It is built behind `?print`. The page without it keeps the line until Gautham approves the print.

## Consequences

- The print shows one flip. It is not a fingerprint of a person, and the same person gets another one next time. No copy may say or suggest that it identifies anyone.
- The verification number is decoration, made from the motion and the time. Nothing stores or checks it.
- Until one look is dropped, a change to the page has to work with both.

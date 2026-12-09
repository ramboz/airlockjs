---
slice: 071-09 — Activity-map-only click grouping
pass: craft
verdict: pass
reviewer: jig:reviewer
reviewed_at: 2026-12-09T02:30:29Z
prompt_source: coordinator craft prompt 071-09
substrate: not-shown
applied_skill: none
---

VERDICT: pass
REASONING: The new branch at link-click.js:236-242 is small, cites stock, and reuses `valid` and `mapValid`. Recall tells the two snapshot shapes apart with stock's own predicates (:262-263). The tests at test:1761-1837 are focused, share fixtures, and assert the negative cases (no webInteraction, no xdm, second event clean).
NOTES: Minor items: `mapOnly` is just `!withXdm` (:264); `mapValid` repeats the primitive-type check from `ok` (:146); the comment at :154 is mis-indented and may predate this change. Optional follow-up tests: event fields win on a map-only recall, and dispose clears a map-only snapshot.

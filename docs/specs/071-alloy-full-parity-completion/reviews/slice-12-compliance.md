---
slice: 071-12 — SR-09 zero-survivor callback
pass: compliance
verdict: pass
reviewer: fresh independent jig:reviewer (coordinator-run), 6541248c
reviewed_at: 2026-12-09T19:01:55Z
prompt_source: final3-compliance-review-prompt-071-12-13.md (derived from the helper prompt, scope 0d398cc7..6541248c)
---

Source: fresh independent compliance/craft review at `6541248c` (single owner-approved bounded repair review), scoped to the published base `0d398cc7`, run by the coordinator. Full actual envelope preserved from coordinator `c2-c3-exception-compliance-6541248c.md`. The Scout index was not available to the reviewer: findings are UNINDEXED and impact, call-graph and affected-test analyses are unknown, not negative.

Scout wasn't available to me, so these findings come from reading source directly and are UNINDEXED. Impact, call-graph and affected-test analysis are unknown, not negative. I had read-only file tools and no git, so I couldn't run `git diff 0d398cc7..6541248c`. The byte-identity claims (tests unchanged from c769c43f to 6541248c, the R1-R4 and Z blocks unchanged) come from the coordinator's log, not my own check. I ran nothing.

**071-12**
```
VERDICT: pass

REASONING:
At final source, the shared `callRulesetSubscriber` (adapters/eds/index.js:1952-1961) no longer skips a subscriber with zero survivors. It calls it once with a fresh `{ propositions: matched }`, keeps the one-argument call, and keeps the try/catch that reports `sink-threw`. Z1-Z8 (test/eds-boot-alloy.test.js:2239-2310) cover AC1-AC7 with exact counts and argument shapes, and they now run through 071-13's deferred replay. Per the slice's own status section, 071-13 supersedes the live-Set and C2/C3 parts of AC5, AC7 and AC8 going forward, and the source is consistent with that.

SPECIFIC ISSUES:
- test/eds-boot-alloy.test.js:2239-2298 — Z1-Z6 subscribe and then emit synchronously, so after 071-13 they exercise activation replay, not live fan-out. That is disclosed in slice-13. Live zero-survivor fan-out is witnessed only through A7/A8b/A13 (all with surfaces/schemas missing or a marker). Not a blocker; record it at reconciliation. (Medium)

RECONCILIATION NOTES:
- AC5/AC7/AC8 text about the live Set, "empty emissions not delivered" (C2) and "no replay" (C3) is superseded by 071-13. Reconcile both slices together, as planned.
- 304 required, 0 accepted; C4/C5 held. No parity claim found in the source.
```

---

## Earlier record at the previous source (preserved, superseded by the verdict above)

The helper overwrites a verdict file in place, so the prior record is carried here verbatim, and it also stays in git history.

Source: fresh independent Opus 5.5 jig:reviewer compliance at `106c86a4`, scoped to the published base `0d398cc7`, run by the coordinator. Full actual envelope preserved from coordinator `c2-c3-compliance-106c86a4.md`. Earlier compliance records for this slice (`c695c3d8`, `f0ab1095`) are replaced in place by this file and remain in git history.

Fresh independent Opus5.5/default jig:reviewer, source 106c86a4.

The source matches the spec for both slices. 071-12 passes. 071-13 needs changes for one test gap: test A19 claims to cover a consent change, but no consent change happens in that test.

Coverage disclosure: Scout tools were not available to me, so every finding comes from reading source directly without the index (UNINDEXED). Impact, call-graph and affected-test analysis are unknown, not negative. I could not run git, so I could not view the actual `0d398cc7..106c86a4` diff, check that the test files are byte-identical, or check the R1–R4 and Z-block invariants. I reviewed the current state of the four files. I did not execute any tests. Runtime results are taken from the coordinator's log (SR-09 49 passing, 209 combined passing) and I did not reproduce them.

```
VERDICT: pass

REASONING:
The early `continue` that skipped zero-survivor subscribers is gone. `callRulesetSubscriber` (adapters/eds/index.js:1951-1960) now always makes one call with one argument and a fresh `matched` array, and the try/catch that emits the `sink-threw` diagnostic is unchanged. Z1–Z6 and the inverted pin (test/eds-boot-alloy.test.js:2130-2137) check exact call counts and payloads, so they would fail if the fix were removed. Z7/Z8 are guard tests that pass with or without the fix, as the spec says. R1–R4 and the "empty filter means no filter" rule (C4) look intact. Since 071-13, Z1–Z6 run through the deferred replay path instead of live fan-out. The 071-13 spec already says so, and the outcomes are the same.

SPECIFIC ISSUES:
(none blocking)

RECONCILIATION NOTES:
- 071-13 supersedes, going forward: AC5/AC8 "live-Set reentrancy" (now a snapshot), AC8 "empty producer emissions are not delivered (C2)" and "registration replay (C3)", and AC7's statement that `connector.js:379` only drops empty emissions (the connector now sends a marker at connector.js:381).
- Record the history without rewriting it: red 1b547b01 failed because of fixture wiring, then abf942f3 (corrected red), then c695c3d8 (fix).
- Unchanged: C4 (explicit []) and C5 (public API shape) stay held; 304 required, 0 accepted. The adobe-b4 control was neither changed nor run.
```

---
slice: 071-12 — SR-09 zero-survivor callback
pass: compliance
verdict: pass
reviewer: independent Opus 5.5 jig:reviewer (coordinator-run), 106c86a4
reviewed_at: 2026-12-09T18:38:05Z
prompt_source: final2-compliance-review-prompt-071-12-13.md
---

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

---
slice: 071-12 — SR-09 zero-survivor callback
pass: craft
verdict: needs-changes
reviewer: independent fresh reviewer (coordinator-run)
reviewed_at: 2026-12-09T17:40:55Z
prompt_source: review.py pr-review; 071-12-craft-review-prompt.md
substrate: non-interactive
---

# 071-12 craft review — SR-09 zero-survivor callback

- Reviewer: independent, read-only, fresh context. Artifact-only write. No repository edits, tests, build, SDK, browser, live or download.
- Target: `/Users/ramboz/Projects/misc/airlock/.worktrees/vigilant-invention` @ `c695c3d8c855f1e718957dfd265d3b9fc5013027` (clean).
- Base: published `0d398cc703b0dd54740325f60af0e6a91c29b4af`, not `main`. Scope: `git diff 0d398cc7..c695c3d8` (commits `1b547b01` superseded red, `abf942f3` accepted red, `c695c3d8` fix).
- Skill: jig `pr-review` craft baseline (four buckets) as the prompt requires. The voice file was not applied, because this is an internal gate artifact and not a shared message.
- Scout: reused the compliance pass's evidence for this exact target and head (lexical index `verified_current` through `c695c3d8`, derived graph pending). Scout impact, review_pr and affected-test analyses are **UNKNOWN**, not clean. Every finding below comes from reading the source directly and is **UNINDEXED** for graph-derived claims. Peer contract unavailable.
- Stock: custody checkout `ft1-intake/alloy-src` HEAD `a175b806b3573d0c758ad6c8316c25f648500b56`. I read only `packages/core/src/utils/createSubscription.js` (complete) and `createSubscribeRulesetItems.js:100-162`. I did not use any other checkout.
- Receipts inspected (not rerun): `c1-red-witness-abf942f3.log` (7 failed | 12 passed | 111 skipped: the inverted pin plus Z1-Z6) and `c1-final-validation.log` (19 passed; companions 179 passed). The revision and hash binding comes from the coordinator transcript and the separate manifests. The missing log preamble does not mean the run was absent.
- Semantics check (plain `node -e`, nothing in the repo): a callback that does `off(); off = add(cb)` while iterating a live `Set` ran 100000 times in one pass before my safety cap stopped it. The same callback over a `[...set]` snapshot ran once.

```
VERDICT: needs-changes

REASONING:
The product change is the minimal, correct alignment with pinned stock. Deleting `if (!matched.length) continue;` makes every subscriber receive one fresh `{ propositions: matched }` per delivered emission, which matches createSubscription.js:18,55-62 (default always-true condition) and createSubscribeRulesetItems.js:106-127 (an envelope that can be empty). The tests are focused, red-witnessed and non-vacuous. One blocker remains. Because fan-out still iterates the live Set (index.js:1971), this change newly lets a filter-missing subscriber run its callback. A callback that synchronously subscribes again is then visited in the same pass, so the synchronous main-thread loop can run without bound. Stock cannot do this, because it iterates an Object.values snapshot (createSubscription.js:56). The hazard is caused by C1. It must be bounded before C1 is published, either inside C1 (with an amended frame) or by a hard hold that publishes C1 only together with the C2+C3 snapshot fan-out and an explicit termination test.

SPECIFIC ISSUES:
- [blocker][spec] adapters/eds/index.js:1971,1977 with :2503-2507 — Unbounded synchronous re-entry is now reachable. `subscribeRulesetItems` adds to `rulesetSubscribers` synchronously, and `for (const sub of rulesetSubscribers)` visits entries added during iteration. Before C1, a subscriber whose filter missed was skipped, so a callback that resubscribed with a missing filter (for example a "re-arm with the next surface" pattern: receive data, `off()`, subscribe with a filter that misses the current emission) ended. After C1, each new subscriber is called with `[]`, re-arms, and is visited again, so the page hangs. A page written against stock, which receives `[]` on a miss and iterates a snapshot, can now freeze the tab under Airlock. The older hazard where the subscriber also matches existed before this slice. The miss path is new. AC5's "live-Set reentrancy unchanged" and AC8's "snapshot-vs-live iteration retained" did not evaluate this newly enabled path, so retention is not an acceptable disposition. No test pins termination.
- [nit][impl] test/eds-boot-alloy.test.js:2202 — `onDecisions` is a mock the describe never asserts on. It exists only to wire the personalization route, and leaving it out was the defect behind superseded red 1b547b01. Add a one-line comment saying it is required for wiring so a later cleanup does not delete it and quietly make Z1-Z6 vacuous.
- [nit][impl] test/eds-boot-alloy.test.js:2192-2200 — `SCHEMA_A/B`, `prop`, `entry`, `send/emit`, `ids` and the boot stubs duplicate the preceding SR-09 describe. A shared fixture factory would keep both blocks in step, especially the onDecisions wiring.
- [nit][impl] test/eds-boot-alloy.test.js:2215-2232 vs :2130-2137 — Z1/Z2 overlap the inverted pin (same filters, same assertion shape). Both blocks are acceptable as written, but there is no single test where both filters miss (AC1's "or both"). It is the same code path, so this is coverage only.
- [nit][impl] adapters/eds/index.js:1552,1970 — No comment records that a subscriber with zero survivors is now called intentionally (071-12, stock alignment). The deleted guard leaves nothing in the source to stop a future "skip empty" optimization from reintroducing the old behavior. The tests would catch it, but the intent is not visible at the call site.
- [nit][impl] test/eds-boot-alloy.test.js:2276-2289 — Z7/Z8 pass at red and at fix by design. They pin the :1554 guard, not the change itself. They are not vacuous, since they fail if that guard is removed after C1. Label them as guard pins in the receipt mapping so nobody counts them as red evidence.
- [strength][impl] adapters/eds/index.js:1977 — A one-line deletion keeps the try/catch with the `sink-threw` diagnostic, the one-argument call and the fresh per-subscriber array. It changes only the behavior the frame claims.
- [strength][impl] test/eds-boot-alloy.test.js:2130-2137 — The old self-authored skip pin is inverted deliberately in the red commit, not deleted. The behavior change stays visible in review.
- [strength][impl] test/eds-boot-alloy.test.js:2255-2264 — Z5 asserts a positive first call before `off()`, so its "no further call" half cannot pass vacuously. Z6 mutates one envelope and checks the other, which tests freshness directly rather than by identity alone.

RECONCILIATION NOTES:
- Blocker disposition (adjudicating the compliance pass's nonblocking Medium finding): REJECT "retained". The runaway is tightly caused by C1, because C1 is what makes a filter-missing callback run. Either of two routes clears it:
  (a) Fix now in C1: amend the frame, because AC5 pins live-Set "add during fan-out". Iterate `[...rulesetSubscribers]` and skip entries removed earlier in the pass (or use a plain snapshot for exact stock unsubscribe-during-emit semantics). Invert the "add during fan-out" pin (:2151) in a new red. Add a termination test: a zero-survivor callback that re-subscribes itself, and one that re-arms with a different missing filter, are each called exactly once per emission.
  (b) Serial C2+C3 before publication: acceptable ONLY if the coordinator records a hard gate that `c695c3d8` is not fast-forwarded to `vendor-adobe` (or any published ref) on its own, and that C2+C3's snapshot fan-out lands with the termination test above as an explicit red→green assertion. The current worklist schedules "C1 reconciliation/publication" before C2+C3, which is incompatible with (b) as written. c2-c3-adjudication.md already requires snapshot fan-out and "reentrant subscribe once", so (b) is the smaller route if the gate is real. Recommendation: (b), with the publication hold written into the manifest and worklist before C1 reconciliation, because (a) would change the same reentrancy pin twice.
- Record AC1 "both filters miss" as covered by reasoning rather than a dedicated test, or add it in C2+C3.
- Record receipt provenance (runs in sturdy-garbanzo, hash matched afterwards, no revision stamp in the logs) per the compliance pass. Superseded red 1b547b01 stays in history and is not accepted.
- Scout graph-derived impact and affected-test analysis remains unknown (graph pending).
- No parity, acceptance or completion claim (304 required, 0 accepted). The `adobe-b4-personalization` control was not run or assessed.
```

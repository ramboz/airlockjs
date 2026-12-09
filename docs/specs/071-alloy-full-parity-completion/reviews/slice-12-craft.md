---
slice: 071-12 — SR-09 zero-survivor callback
pass: craft
verdict: pass
reviewer: fresh independent jig:reviewer (coordinator-run), 6541248c
reviewed_at: 2026-12-09T19:01:55Z
prompt_source: final3-craft-review-prompt-071-12-13.md (derived from the helper prompt, scope 0d398cc7..6541248c)
substrate: non-interactive
---

Source: fresh independent compliance/craft review at `6541248c` (single owner-approved bounded repair review), scoped to the published base `0d398cc7`, run by the coordinator. Full actual envelope preserved from coordinator `c2-c3-exception-craft-6541248c.md`. The Scout index was not available to the reviewer: findings are UNINDEXED and impact, call-graph and affected-test analyses are unknown, not negative.

One combined craft verdict covers both slices (071-12 and 071-13), reviewed together as one source.

VERDICT: pass

This single combined verdict covers both 071-12 and 071-13. They were reviewed together as one final source, 0d398cc7..6541248c, against the supplied patch.

REASONING:
I found no blockers.

1. **Zero-survivor callbacks and subscriber passes:** Each pass now runs over a snapshot of the active subscribers (`[...rulesetSubscribers]`). A subscriber whose filters match nothing now gets one call with an empty list. A subscriber added during a pass is switched on one microtask later, and that switch-on and its single replay happen together in one job. Together these remove the C1 live-Set runaway, where re-added subscribers were called again in the same pass.
2. **Finite re-subscribe chains:** A13 tests a loop that unsubscribes and re-subscribes up to a limit. It ends after the limit, adds no extra calls in the same pass, and leaves one active subscriber. I make no claim about a chain that re-subscribes forever.
3. **Unsubscribe and dispose:** An unsubscribe before switch-on cancels both the switch-on and the replay, so nothing leaks. On dispose, the subscriber set and the cached emission are cleared.
4. **`[null]` handling:** The connector now sends a null element as content `undefined`. The adapter's existing check for `undefined` reports it and rejects the whole batch before the cache or any subscriber sees it. A real empty array still sends the null-content marker. Postmessage copying keeps `undefined` values (`alloy-chamber.worker.js:173` posts the batch as is), so the real path matches the tests.
5. **Tests:** A24/A25 and K5/K6 go through the real connector callback. A23's spy on the real renderer has a positive control. A19 uses a real granted-to-denied consent change. None of these tests would still pass if the feature were removed. Before the fix, `[null]` was treated as an empty emission (A24 fails) and `[null, p2]` delivered p2 (A25 fails).

Review was by direct reading only (UNINDEXED: Scout was not available to me). Scout's impact and affected-test analyses are unknown, not clean. I did not run anything.

SPECIFIC ISSUES:
- [nit][impl] adapters/eds/index.js:1950 — `rulesetDisposed` duplicates the handle's existing `disposed` flag. It is set in the same `dispose()` (~2594), so one flag would be leaner.
- [nit][impl] adapters/eds/index.js:1953-1957 — Replay copies each proposition and its items list, but the item objects (including `data`) are shared with the cache. A subscriber that changes `items[i].data` would change later replays. A15 only checks a top-level proposition field, so this case is untested.
- [nit][impl] test/eds-boot-alloy.test.js (A22/A24/A25) — The diagnostic checks use `diag...length > before`. They would be tighter if they matched `disposition: "dropped"` and the "carried no content" reason.
- [nit][impl] test/eds-boot-alloy.test.js (A13 comment) — The comment names the earlier "C1 live Set" review finding. That is review history in a code comment; it should describe the behavior instead.
- [strength][impl] adapters/eds/index.js:2521-2530 — Switch-on and replay happen in one microtask with a cancel flag. This prevents a live call plus a duplicate replay (A5), keeps the unsubscribe function assigned before the replay runs (A3), and makes stale unsubscribes harmless.
- [strength][impl] connectors/alloy/connector.js:378-383 — The connector keeps three cases apart: a bad or missing result sends nothing, an empty array sends the marker, and a null element sends content `undefined`. The adapter's existing rejection path handles the last case, so the adapter needed no new code for it.
- [strength][impl] test/eds-boot-alloy.test.js:31-45 — The renderer spy wraps the real renderer without changing it and has a positive control, which closes the earlier weak-renderer-assertion finding.

RECONCILIATION NOTES:
- Record the four nits above as non-blocking: the duplicate dispose flag, item objects shared between the cache and replays, the loose diagnostic-count checks, and the history reference in the A13 comment.
- A re-subscribe chain that never stops will keep adding microtask replays. That is accepted, and nothing claims it is bounded; finite chains are tested (A13).
- The adapter change from 0d398cc7 matches what the prompt describes for 106c86a4; in this review only `connectors/alloy/connector.js` changed for the repair. No browser, SDK, live or control changes are in scope.
- Evidence gap: no Scout index or graph was available to me (UNINDEXED), so affected-test and impact analyses are unknown.


---

## Earlier record at the previous source (preserved, superseded by the verdict above)

The helper overwrites a verdict file in place, so the prior record is carried here verbatim, and it also stays in git history.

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

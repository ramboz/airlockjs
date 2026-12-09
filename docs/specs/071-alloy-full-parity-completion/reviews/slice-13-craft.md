---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: craft
verdict: pass
reviewer: fresh independent jig:reviewer (coordinator-run), 6541248c
reviewed_at: 2026-12-09T19:01:56Z
prompt_source: final3-craft-review-prompt-071-12-13.md (derived from the helper prompt, scope 0d398cc7..6541248c)
substrate: non-interactive
---

Source: fresh independent craft review at `6541248c` (single owner-approved bounded repair review), scoped to the published base `0d398cc7`, run by the coordinator. Full actual envelope preserved from coordinator `c2-c3-exception-craft-6541248c.md`. One combined craft verdict covers both slices. UNINDEXED; graph analyses unknown, not negative.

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

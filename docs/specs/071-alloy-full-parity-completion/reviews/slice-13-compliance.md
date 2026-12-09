---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: compliance
verdict: needs-changes
reviewer: independent Opus 5.5 jig:reviewer (coordinator-run), 106c86a4
reviewed_at: 2026-12-09T18:38:06Z
prompt_source: final2-compliance-review-prompt-071-12-13.md
---

Source: fresh independent Opus 5.5 jig:reviewer compliance at `106c86a4`, scoped to the published base `0d398cc7`, run by the coordinator. Full actual envelope preserved from coordinator `c2-c3-compliance-106c86a4.md`. Earlier compliance records for this slice (`c695c3d8`, `f0ab1095`) are replaced in place by this file and remain in git history.

Fresh independent Opus5.5/default jig:reviewer, source 106c86a4.

The source matches the spec for both slices. 071-12 passes. 071-13 needs changes for one test gap: test A19 claims to cover a consent change, but no consent change happens in that test.

Coverage disclosure: Scout tools were not available to me, so every finding comes from reading source directly without the index (UNINDEXED). Impact, call-graph and affected-test analysis are unknown, not negative. I could not run git, so I could not view the actual `0d398cc7..106c86a4` diff, check that the test files are byte-identical, or check the R1–R4 and Z-block invariants. I reviewed the current state of the four files. I did not execute any tests. Runtime results are taken from the coordinator's log (SR-09 49 passing, 209 combined passing) and I did not reproduce them.

```
VERDICT: needs-changes

REASONING:
The source follows the approved design:
- **Connector (connector.js:381):** an empty array sends one marker `{scope:null, content:null, channel:"ruleset-items"}`. A missing or non-array result is still dropped.
- **Marker handling (index.js:1554-1558):** only `content === null` counts as the marker. `undefined` content is diagnosed and the batch is rejected before the cache or any subscriber is touched. A batch with no ruleset-channel entries does nothing.
- **Cache and fan-out (index.js:1987-1995):** each handle keeps a shallow copy of the latest emission. Fan-out runs over a snapshot of the active subscribers and stops if the handle is disposed mid-pass.
- **Registration (index.js:2518-2530):** activation and replay happen together in a single `Promise.resolve().then`, with no second hop and no served-flag. Unsubscribe or dispose before that job cancels both. The closure is returned synchronously.
- **Dispose (index.js:2594-2596):** clears the subscribers and cache and is terminal.

A1–A18 and A20–A22 test the timing (A5 sync-zero then one call, A13 in-pass count 1, A21 p1 then p2 order) and pass only with the atomic design. A19 is the exception: it is vacuous for the "across a consent transition" part of AC9.

SPECIFIC ISSUES:
- test/eds-boot-alloy.test.js:2623-2630 — A19 (AC9, High confidence): the boot uses `consentHold: false` with no consent vector (test:37). That makes `consentRef` null (index.js:1807), so `setConsent` returns early in `applyVector` (index.js:1825) and no consent change happens. The test only shows that replay works. A future purge-on-denial would never be triggered here, so this test could not catch it. AC9 says the replay across a consent change "is tested", and it currently is not. Fix: boot with a consent vector and assert a real granted-to-denied change still replays. That would be a new test-only epoch, because the tests are frozen between red and fix.
- test/eds-boot-alloy.test.js:2431-2435, 2655-2670 — A8a and A22 (Medium): both check `onDecisions` but never check that the renderer was untouched, although the AC2 text and the A22 row say "and the renderer". The risk is low: ruleset entries hit `continue` at index.js:1561 before any render call. A22 also checks only that no `[]` call happened; it does not check that `live` was not called at all.

RECONCILIATION NOTES:
- connectors/alloy/connector.js:382 + index.js:1558 (Medium): a null element inside a non-empty producer array (`[null, p]`) is now dropped silently as if it were a marker, and `[null]` alone becomes an empty emission that replaces the cache. Before, a null element threw at `null.items`. This contradicts the design's "Malformed-array producer behavior is unchanged". Record it as a deviation, or diagnose null elements in the connector.
- Activation replays run outside `personalization.track`, so the redirect navigation gate does not wait for them. This is harmless because replays are page callbacks, not egress, but it needs a note.
- The test title "current page contract: live-set reentrancy …" (test:2151) still says "live-set" although it now tests a snapshot. The spec keeps the title on purpose; it needs a note only.
- A caller that re-subscribes forever is an endless chain of microtasks with no guard, the same as stock. Record that as disclosed, not fixed.
- Kept as differences from stock: per-callback throw isolation (stock has no try/catch), and dispose semantics are Airlock's own. Lifted: C2 and C3. Still held: C4 and C5; 304 required, 0 accepted. The adobe-b4 control was neither changed nor run, so any replay it now sees is reasoned, not observed.
- History to record without rewriting: f0ab1095 (two-hop replay plus falsy-content marker) was rejected and is kept on record. Its test-cadence error was corrected in the d0f9b64f epoch.
- Not answered here: the owner-review-status question is still open. That is a reconciliation hold, not evidence about the source or tests.
- Not verified here: test byte-identity d0f9b64f..106c86a4, the R1–R4 and Z-block invariants, and the run results. I could not run git or execute anything, so these rest on the coordinator's log.
```

Coordinator disposition (recorded, not a review finding): coordinator green at `106c86a4` was 49 SR-09 and 209 combined tests passing, plus scoped lint, build, spec lint and board, with test hashes unchanged from red `d0f9b64f`. A19 is vacuous for the consent-transition part of AC9, the producer `[null]` input now aliases the empty marker against the design's malformed-array preservation, and the renderer assertions are weak. The coordinator counts three unsatisfactory related gate results (source `f0ab1095`, frame 4, this final `106c86a4` marker finding) despite the atomic-timing improvement. No further cycles or budget are implied. 071-13 is not reviewed, not reconciled and not done.

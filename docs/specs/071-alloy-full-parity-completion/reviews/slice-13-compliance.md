---
slice: 071-13 — SR-09 empty emission, same-handle replay and snapshot fan-out
pass: compliance
verdict: pass
reviewer: fresh independent jig:reviewer (coordinator-run), 6541248c
reviewed_at: 2026-12-09T19:01:55Z
prompt_source: final3-compliance-review-prompt-071-12-13.md (derived from the helper prompt, scope 0d398cc7..6541248c)
---

Source: fresh independent compliance/craft review at `6541248c` (single owner-approved bounded repair review), scoped to the published base `0d398cc7`, run by the coordinator. Full actual envelope preserved from coordinator `c2-c3-exception-compliance-6541248c.md`. The Scout index was not available to the reviewer: findings are UNINDEXED and impact, call-graph and affected-test analyses are unknown, not negative.

Scout wasn't available to me, so these findings come from reading source directly and are UNINDEXED. Impact, call-graph and affected-test analysis are unknown, not negative. I had read-only file tools and no git, so I couldn't run `git diff 0d398cc7..6541248c`. The byte-identity claims (tests unchanged from c769c43f to 6541248c, the R1-R4 and Z blocks unchanged) come from the coordinator's log, not my own check. I ran nothing.

**071-13**
```
VERDICT: pass

REASONING:
The connector callback (connectors/alloy/connector.js:377-384) sends a single `{scope:null, content:null}` marker only for an empty array. A null element now crosses as `content: undefined`, so the adapter's existing check (index.js:1555-1558) logs a diagnostic and rejects the whole batch before the cache or any subscriber sees it. Activation and replay run together in one microtask, and an unsubscribe or dispose before then cancels both (index.js:2518-2531). Fan-out iterates a snapshot (index.js:1991), and dispose is terminal (2594-2596). All of this matches the Design and AC1-AC10. The three repair targets are now real tests. A19 boots with a configured consent vector, makes a real granted→denied `setConsent`, checks the posted denied vector, and then checks the replay still happens, so a purge-on-denial would fail it. A23 has a positive control that the delegating spy hits once, plus negative cases for ruleset, marker, marker-beside-entries and undefined-content batches. A24/A25 and K5/K6 drive the real `createAlloyConnector` callback with no hand-built `content: undefined`, and A24/A25 would fail against the c769 connector (marker aliasing in A24, p2 delivered in A25).

SPECIFIC ISSUES:
- test/eds-boot-alloy.test.js:2741,2760 — A24/A25 prove the rejection with "the count of any `kind: "decisions"` diagnostic went up" rather than matching the rejection reason. That isn't vacuous here: the live-not-called and late-replays-p1 assertions discriminate on their own. But a stray decisions diagnostic could satisfy this one line. Matching the reason (e.g. /carried no content/) would make it tighter. (Medium, non-blocking)
- test/eds-boot-alloy.test.js:2751-2767 — A25 doesn't assert `renderSpy` is untouched, though A24 and A23 do. That's a small gap: A23 already covers the undefined-content batch on the renderer. (Medium, non-blocking)
- adapters/eds/index.js:1551 — `redirectDecision` calls `renderer.hasRedirect` on ruleset-channel content too, so a ruleset proposition carrying a redirect could suppress rendering of other entries in a mixed batch. The connector never mixes the two channels in one deliver, and this appears to predate the change (outside the reviewed diff hunk, unverified without git). Not a finding against this slice; noted only. (Medium, UNINDEXED)

RECONCILIATION NOTES:
- Repair fix is connector-only: a null element becomes content undefined, and an empty array still sends the marker. The adapter's undefined-content route rejects `[null]` and `[null, p]` as whole batches, matching base's failure behavior. Record that this supersedes 071-11 deviation 4 only for `content === null`.
- A19 asserts the posted `setConsent` message and that `consentHeld` is unchanged. It does not read consent back, because `getState` exposes no consent vector. This is disclosed honestly.
- The file-wide delegating mock of `personalization-render.js` (test/eds-boot-alloy.test.js:33-45) is a new test seam that covers the whole file. Note it in the deviation log, since the spec named a fallback file.
- Activation replays run outside `personalization.track` (they don't wait for the redirect navigation gate), and caller-created endless re-subscribe chains are disclosed, not fixed. Carry both into the reconciliation, per the Craft bar.
- Still to verify (coordinator): byte identity of the tests from c769c43f to 6541248c, the R1-R4 and Z blocks, and that the product diff is confined to the connector callback. I did not check these myself.
```

---

## Earlier record at the previous source (preserved, superseded by the verdict above)

The helper overwrites a verdict file in place, so the prior record is carried here verbatim, and it also stays in git history.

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

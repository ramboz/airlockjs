---
status: in-progress
frame_review: false
dependencies: [071-83]
last_verified: 2026-12-15
---

## Slice 071-96 — the path-budget chamber arm accepts the stock aem-martech hook

**Goal:** The Adobe-path budget (`rig/adobe-path-budget.mjs`) runs the pinned stock aem-martech in three arms. The chamber arm could not be measured since 071-82: stock aem-martech always calls `alloy("configure", { onBeforeEventSend })`, and the public wrapper rejects any function (ADR-0074 failure mode 4). This slice lets that arm run the library's own hook and refreshes the committed record.

**Plain summary.** The budget check measures the real stock library. The library's own hook now goes in through the library's internal bridge, the way the Airlock martech library installs its hook. Sites still cannot pass a function. No budget number or check changed.

**Decision record.** ADR-0074 (Accepted): the library's own hook is exempt by mechanism (`createLibraryAlloyBridge` is module-internal), not by a special case in the check. The rig bundle already exports it (`rig/adapter-entry.js`). No product code and no Tier A behaviour changes.

### Cause of the two AC2 baseline failures

Both ("budget (AC2, Adobe path) accepts a complete record and the committed one" and "validation spawn cost resolves the measured source identity") fail with `adobe-path: measured source files differ from the current tree`. The committed record was measured before later edits to the measured files, and it could not be re-measured because the chamber arm had no samples. The cause is indirect: a stale record whose refresh was blocked by the rejected hook.

### Acceptance criteria

1. **Red first.** `test/adobe-071-96-path-budget-hook.test.js` runs the budget rig and asserts the chamber arm has a sample with no error, a rendered offer and at least three edge calls. It failed by assertion on 11a02623.
2. **Fix.** The chamber arm's bridge installs the stock hook on the library bridge. The public wrapper, `chamber-config.js`, the budget limits and `test/helpers/offline-guard.js` are unchanged.
3. **Record.** `docs/releases/adobe-compatibility-adobe-path.json` and the report are regenerated from a clean tree (`dirty: false`, N=5, offline, hash-verified pinned code). The two AC2 lines leave `.servo/known-failures.txt` because those tests now pass.
4. **No count change.** No row is accepted; the tallies stay at 65 of 304.
5. **Evidence.** The offline replay evidence is rerun as the last non-docs commit; the 103 failures stay identical by id.

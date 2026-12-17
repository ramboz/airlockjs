---
status: in-progress
frame_review: false
dependencies: [071-71, 071-94]
last_verified: 2026-12-16
---

## Slice 071-103 — Clear a stale stored consent hash (S-04.3)

**Goal:** With a stale stored consent hash and no identity or consent cookie, the chamber clears the hash and sends the consent request again, as stock does. Closes acceptance row S-04.3. This is the one product change granted for S-04.3 (Tier A exception, this row only; batch-3 owner decision, OD-2 (sha256 e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a, the whole batch-3 file, OD-1 to OD-5): "OD-2 = per slice, all three approved: 071-101 (SR-04.4, SR-12.4), 071-102 (SR-30.6) and 071-103 (S-04.3). These are Tier A exceptions 6 to 9, each limited to its own rows.").

**Plain summary.** Stock Alloy clears its stored consent hashes at start when the identity or the consent cookie is missing, so the next `setConsent` is treated as new and is sent. The chamber kept the stale hash and sent nothing. The cause is small: stock clears its namespace with `Object.keys(storage).forEach(removeItem)`, and the chamber's in-worker storage shim did not list its stored keys, so the clear found nothing to remove. Stock runs that clear when the identity or the consent cookie is missing; the recorded s6-in capture answers the neither-cookie and consent-only requests, not the identity-only one. The shim now lists its keys like a real Storage. Removals still go through the same write-back, which the seal filters against the storage grant. The ADR-0007 consent hold and the 071-94 consent seam are untouched.

### Acceptance criteria

1. **Stale hash, no cookies.** With the consent hash `eddc028c` stored for the org and no identity or consent cookie, stock sends one set-consent request and the chamber sends one, both served by the ADR-0073 sink on the recorded `s6-in` capture. The test fails on the base by assertion (the chamber sent 0). Test: `test/adobe-071-103-stale-consent-hash.test.js`, title `071-103 S-04.3 …`.
2. **Consent cookie only (identity missing).** The same stale hash is cleared and both arms send one set-consent request, served by the sink on the same `s6-in` capture (`071-103 S-04.3 with only the consent cookie present …`).
3. **Identity cookie only (consent cookie missing): pinned, not accepted.** No recorded set-consent answers that request (the sink refuses it, and no new recording is allowed here). Stock sends once; the chamber retries the aborted request, so it attempts more than once. Only the attempt counts are pinned, with the sink refusal tolerated (`071-103 S-04.3 (pin, not accepted) …`). This branch stays open.
4. **Both cookies present.** With both cookies present the stored hash is kept and neither arm sends (also pinned in `test/adobe-071-71-sink-request-batch-1.test.js`).
5. **Narrow.** Only the storage shim's key enumeration changes (`connectors/alloy/sync-storage.js`). No consent hold, seam, grant or write-back rule changes.
6. **Acceptance.** S-04.3 is accepted by AC1 and AC2 with an independent review (`docs/delivery/acceptance-review-071-103.md`); `071-103` is an evidence slice in `test/helpers/acceptance-map-check.js`. The count goes from 95 to 96 of 304 (96 of 199 in scope, 103 open, 105 de-scoped), consistent across the map, status board, gap register, CHANGELOG, specs README and spec.md.
7. **Guarded run.** `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle, on a committed clean tree, as the last non-docs commit; run record `run-record-071-103.md` and `sink-ledger-071-103.json`. Outbound 0; the failure set stays identical by id to the base's (c480eaf1) 103.
8. **Review and done flip.** The coordinator records `Jig-Review` and the done flip.

### Test-first evidence

The RED commit holds the new test failing by assertion on the base (`expected [] to have a length of 1`); the consent-only and identity-only tests were added after review v1 and pass with the fix (the identity-only pin is a documented divergence, not a RED); the fix commit makes it pass. No new recording and no live run.

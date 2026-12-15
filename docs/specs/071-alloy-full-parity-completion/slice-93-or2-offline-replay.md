---
status: done
frame_review: false
dependencies: [071-56, 071-72, 071-73, 071-92]
last_verified: 2026-12-16
---

## Slice 071-93 — Offline stock-vs-Airlock replay of the 071-92 live capture (SR-12.5, SR-12.6, SR-27.2, E-19.4)

**Goal:** Replay the evidence the one granted live run ([slice 071-92](slice-92-live-capture-staging.md)) already recorded, fully offline, for the four rows it was run for. Each replay runs the pinned stock Alloy 2.31.1 bundle and the Airlock chamber against the same recorded exchange in headless Chromium, through the local receiving sink ([ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md)), and compares what each arm does for that row's clause. No live traffic, no product change.

**Plain summary.** One row can now be accepted: E-19.4 (`appendIdentityToUrl` when `identity/acquire` fails). SR-12.5, SR-12.6 and SR-27.2 stay open: their clauses cannot be shown on the chamber, and SR-27.2 shows a real divergence that needs an owner decision.

**Capture used.** Only the preserved 071-92 capture (`run-record.json`, `92-or2-consent.json`, `92-identity-failure.json`; hashes verified against the preserved sha256 list). The raw staged files carry Adobe-returned event tokens that trip gitleaks, so they are never committed. `probes/derive-071-93-fixtures.mjs` derives three redacted fixtures in `test/fixtures/adobe-capture/` (event tokens replaced by `redacted-event-token-NN`, the org id by a fixed placeholder, applied the same on both arms); each records in `capture.derivation` its source file, the source sha256, the request sequence numbers kept and the token policy.

### Acceptance criteria

1. **Fixtures.** `071-93-or2-in-flight.json` (or2 set-consent held in flight; source `92-or2-consent.json`, sha256 `4006bfec9de698683f4e244a3f833e8fc52af34b01dda727659d1b13b24f81f5`), `071-93-or2-stored-in.json` (stored `consent=general=in` cookie) and `071-93-identity-failure.json` (source `92-identity-failure.json`, sha256 `ebff5c285d91a98cf16b8d133b7478e8263ec4d38fc01e8eb0dabb6f81ea995a`). gitleaks is clean on them; the derivation script is committed.
2. **Offline.** `test/adobe-071-93-or2-replay.test.js` runs under the offline request-class network guard in headless Chromium; every request is served by the sink from a recorded exchange, the rest is refused.
3. **SR-12.5 stays `open | partial`.** With the identity cookie present (no `identity/acquire` on either arm, which removes the 071-66/071-72 confound), a send issued while `setConsent` is in flight leaves only after the delayed consent response on both arms, in the same request order. It is still not acceptance evidence: the chamber boots pending because the seam refuses `defaultConsent: "in"` since 071-86 (`adapters/eds/index.js:1924`; `consentHold: null` makes the worker configure Alloy `pending`, `connectors/alloy/alloy-chamber.worker.js:592-608`), while stock is configured `defaultConsent` in, so the arms are not configured alike and the chamber cannot fail the goes-pending clause. Pinned by a test titled `(NOT accepted: …)`.
4. **E-19.4.** `appendIdentityToUrl` resolves with the url unchanged on stock and on the chamber when the recorded `identity/acquire` failure is served. Accepted on the result. The wire differs: stock retries on the edge host (2 acquires), the chamber's seal holds that second acquire (`endpoint-ceiling` diagnostic, 1 acquire). The note in the map records it.
5. **SR-12.6 stays `open | no-replay-assertion`.** The capture has no pending-consent default that a later cookie change would release: stock latches an `out` default at configure and drops a later send, so the queue-empty cookie re-read is not observable on stock either, and the chamber holds every event at the seal until `setConsent`. A pinning test (title `(NOT accepted: …)`) records both observed behaviours; it is not acceptance evidence.
6. **SR-27.2 stays `open | partial`.** Cookie in, default out: stock sends one interact; the chamber (`consentHold: null`) sends none and the send never settles, because the seam hold does not read the stored Alloy consent cookie even when the chamber is booted with `defaultConsent: "out"` so both arms are configured alike (071-86 made "out" configurable). This is a real divergence in the chamber's consent model (ADR-0007 hold); any change is Tier A and needs an owner decision. Pinned by a test that is not acceptance evidence.
7. **Pin updated.** The 071-73 E-19.4 pin now expects the 071-93 fixture to be the only one holding an `identity/acquire` failure.
8. **Restamp.** E-19.4 is `accepted` with slice `071-93` and an independent review (v4, PASS) (`docs/delivery/acceptance-review-071-93.md`); `071-93` is an evidence slice in `test/helpers/acceptance-map-check.js`. The count goes from 57 to 58 of 304 (58 of 199 in scope, 141 open, 105 de-scoped), consistent across the map, status board, gap register, CHANGELOG, specs README and spec.md.
9. **Guarded run.** `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy, on a committed clean tree, in the last commit; run record `run-record-071-93.md`.
10. **Not done here.** No product change, no Jig-Review trailer and no done flip: the slice stays `in progress` until an independent review.

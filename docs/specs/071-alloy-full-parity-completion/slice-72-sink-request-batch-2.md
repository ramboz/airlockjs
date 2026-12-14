---
status: in progress
frame_review: false
dependencies: [071-71]
last_verified: 2026-12-14
---

## Slice 072 — Sink request batch 2: ten request-side rows through the local receiving sink

**Goal:** Try the 10 rows SR-30.7, S-04.5, SR-12.5, SR-10.1, SR-11.2, SR-12.6, SR-25.4, SR-27.2, S-04.4 and S-12.4 as the second batch of [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (ADR-0073 tiers: SR-30.7, S-04.5 and SR-12.5 are Tier A; the other 7 rows are Tier B; request-side), the same way as [071-71](slice-71-sink-request-batch-1.md): the stock request and the chamber request both go through the sink (recorded bytes only) and are compared on the row's whole defining clause. A row whose clause the recordings cannot show stays open, named, with no product change. No product code changes.

**Plain summary.** Stock Alloy and the airlock page handle each send their Edge requests to the local sink, which answers with a recorded body and writes every request into a ledger. The outcome (which rows agree with stock on their whole clause, which stay open and why) is written under the development note after the guarded run.

**Decision record.** ADR-0073 batch plan (e), row list as above. The sink is test-side harness code (071-70); no network or vendor call.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-72-sink-request-batch-2.test.js`: each title contains `071-72 <row>` and the row ID sits within two lines of its anchored assertion (R56-6); open rows say `(NOT accepted: ...)`.
2. **Both requests in the ledger, whole clause compared.** Each accepted row runs a stock arm (`boot:false`, the pinned bundle) and a chamber arm against one sink with arm labels `stock` and `chamber`, asserts no refusal and a clean receipt, and compares the two arms on the row's clause (request bodies with `diffBodies` where a body carries the clause).
3. **Sink already bound.** `test/helpers/airlock-sink.js` stays in `GUARD_FILES`; a test fails if the binding is missing.
4. **Guarded run.** One run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy, on a committed clean tree; the new test file is in `REPLAY_FILES`. The run record `docs/delivery/offline-replay-evidence/run-record-071-72.md` and the sink ledger `sink-ledger-071-72.json` are committed. Each accepted row has `nonFixtureRequests` 0 and `syntheticFulfils` 0.
5. **Restamp.** Only rows that passed and cover their defining clause are stamped `accepted` with slice `071-72`; the rest stay `open` (a partly covered row `open | partial`, slice-55 rule 4). `071-72` is an evidence slice in `test/helpers/acceptance-map-check.js`.
6. **Honest count.** The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md.
7. **Fresh review.** The Jig-Review trailer and the done flip are added later by an independent reviewer.
8. **Verification.** `bash oracle.sh` composite 1.0000; the new tests, the acceptance-map and the 071-56 checker tests pass; eslint is clean.

## Development note

**Outcome.** 3 of 10 rows accepted: SR-30.7 (`context` of `["device"]`, `["web"]` and `[]` all still send `timestamp` and `implementationDetails`, equal on both arms), SR-11.2 (the `?`, `&`, bare `?` and fragment cases of `appendIdentityToUrl`) and S-04.5 (a repeat `setConsent` with the same consent sends no request; the first call is the control). Open: SR-12.5 (`open | partial`: interact follows the delayed consent response on both arms, but the identity cookie hold on a fresh profile gives the same order without the consent hold, and isolating it needs an or2-host consent exchange that is not recorded; the test is kept as a non-acceptance pin), SR-10.1 (`open | partial`: the recorded identity always has both namespaces, so the `null` clause is not shown), SR-27.2 (`open | partial`: cookie out beats default in on both arms; the opposite direction has no or2-host consent exchange), S-04.4 (`open | partial`: only the `Adobe.2.0` key is recorded), SR-12.6 (no servable replay of the queue-empty cookie re-read), SR-25.4 (not re-tried through the sink: it needs a recording under another `orgId`) and S-12.4 (not re-tried: it needs a chamber that drops the served 204, an owner-decision Tier B product change). No product change; no new Tier A product-change row (S-12.4 is Tier B). The Tier A product-change count stays at three (SR-04.4, SR-30.6, S-04.3). Guarded run at `d84edeac`: 235 passed / 103 failed / 42 skipped (+9 over 071-71), 20 sink requests, 0 refused, 0 outbound, every served body the recorded bytes.

---
status: in-progress
frame_review: false
dependencies: [071-70]
last_verified: 2026-12-14
---

## Slice 071-71 — Sink request batch 1: ten request-side rows through the local receiving sink

**Goal:** Try the 10 rows SR-04.2, SR-04.3, SR-04.4, SR-12.3, SR-25.1, SR-30.5, SR-30.6, SR-30.8, SR-41.6 and S-04.3 as the first batch of [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (Tier A, request-side): for each row, the stock request and the chamber request both go through the sink (recorded bytes only) and are compared on the row's whole defining clause. Forwarding is checked first; a row whose option the chamber does not forward drops out at batch start and stays open, named, with no product change (only SR-04.4 does). No product code changes.

**Plain summary.** Stock Alloy and the airlock page handle each send their Edge requests to the local sink, which answers with a recorded body and writes every request into a ledger. For five rows the two requests agree on the whole clause (`data`, `type`, the consent `identityMap`, a narrowed `context` list, and the opt-in `highEntropyUserAgentHints` group). Five rows stay open: SR-04.4 (the airlock does not forward `mergeId`), SR-30.6 (the airlock collects the referrer only when `web` is also listed; stock collects it without), SR-41.6 (the request half agrees, but the logged warning and the absence of personalization work are not asserted), SR-25.1 (no recorded non-default host for the sink to serve) and S-04.3 (run, and the airlock differs from stock).

**Decision record.** ADR-0073 batch plan (e), row list as above. The sink is test-side harness code (071-70); no network or vendor call.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-71-sink-request-batch-1.test.js`: each title contains `071-71 <row>` and the row ID sits within two lines of its anchored assertion (R56-6); open rows say `(NOT accepted: ...)`.
2. **Forwarding checked first.** SR-04.4 (`mergeId` is validated in `adapters/eds/alloy-bridge.js` but never put on the request) drops out at batch start and is shown by a pin test. SR-30.5, SR-30.6 and SR-41.6 do not drop out: `context` is forwarded unfiltered to the Alloy configure call, and the chamber's `window`, `document` and `location` shims let the stock collectors and the authoring check run, so all three are tried with both arms. SR-30.6 and SR-41.6 then stay open, SR-30.6 on a referrer-without-`web` divergence and SR-41.6 on an unasserted warning half.
3. **Both requests in the ledger, whole clause compared.** Each accepted row runs a stock arm (`boot:false`, the pinned bundle) and a chamber arm against one sink with arm labels `stock` and `chamber`, asserts no refusal and a clean receipt, and compares the two request bodies with `diffBodies` (generated fields only masked) as well as the clause itself.
4. **Sink bound into the evidence.** `test/helpers/airlock-sink.js` is in `GUARD_FILES`, so a changed sink changes `guardSha256` and invalidates the evidence; a test fails if the binding is missing.
5. **Guarded run.** One run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy, on a committed clean tree; the new test file is in `REPLAY_FILES`. The run record `docs/delivery/offline-replay-evidence/run-record-071-71.md` and the sink ledger `sink-ledger-071-71.json` are committed. Each accepted row has `nonFixtureRequests` 0 and `syntheticFulfils` 0.
6. **Restamp.** Only rows that passed and cover their defining clause are stamped `accepted` with slice `071-71`; the rest stay `open` (a partly covered row `open | partial`, slice-55 rule 4). `071-71` is an evidence slice in `test/helpers/acceptance-map-check.js`.
7. **Honest count.** The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md.
8. **Fresh review.** The Jig-Review trailer and the done flip are added later by an independent reviewer.
9. **Verification.** `bash oracle.sh` composite 1.0000; the new tests, the acceptance-map and the 071-56 checker tests pass; eslint is clean.

## Development note

**Outcome.** 5 of 10 rows accepted: SR-04.2, SR-04.3, SR-12.3, SR-30.5, SR-30.8 (SR-30.5 after a review found it had wrongly been dropped as "not forwarded"; run through the sink, both requests agree on the whole body, and with the option absent neither carries the hints). Open: SR-04.4 (`open | partial`: stock carries `xdm.eventMergeId`, the chamber request does not, the option is not forwarded), SR-30.6 (`open | partial`: with `web` and `oneTimeAnalyticsReferrer` both listed the two requests carry the recorded referrer and agree; with only `oneTimeAnalyticsReferrer` stock still sends the referrer and the chamber does not, because the shim copies `document.referrer` only when `web` is listed, `stock-shim.js:32-34`; a later product slice), SR-41.6 (`open | partial`: with `adobe_authoring_enabled` in the page URL both requests send `query.personalization.enabled: false`, but the logged warning and the absence of personalization work are not asserted, since the warning appears only with debug logging on), SR-25.1 (no recorded request to a non-default edge host, and the sink only serves recorded hosts; the default host is not a distinguishing test), S-04.3 (`open | partial`: with a stale stored consent hash and no identity or consent cookie, stock clears the store and re-sends the consent; the chamber sends nothing; with both cookies present neither sends). No product change was made. Three Tier A rows need a product change (SR-04.4, SR-30.6, S-04.3); that is exactly at the ADR-0073 limit, not over it. The kill criteria were not met: 5 of 10 accepted, two rows (SR-30.6, S-04.3) found to need a product change in a run, plus the one drop-out at batch start (SR-04.4, the forwarding check the ADR names), three in all, at the limit, no outbound request, and every served body is the recorded bytes.

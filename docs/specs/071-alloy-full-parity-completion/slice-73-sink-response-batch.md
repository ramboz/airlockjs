---
status: done
frame_review: false
dependencies: [071-72]
last_verified: 2026-12-14
---

## Slice 073 — Sink response batch: ten response-side rows through the local receiving sink

**Goal:** Try the 10 rows SR-41.5, SR-41.7, SR-25.7, SR-03.3, SR-03.4, S-13, E-12, E-17.1, E-17.2 and E-19.4 as the response batch of [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) (all Tier B: response-side, or needing a specific recorded body), the same way as [071-72](slice-72-sink-request-batch-2.md): both arms are served only recorded bytes by the sink and compared on the row's whole defining clause. The test asserts the client's handling only and makes no claim about what Adobe returns. A row whose clause the recordings cannot show stays open, named, with no product change. No product code changes.

**Plain summary.** Where a recording exists the stock bundle and the chamber each run the row against the sink; where none does the test pins which recording is missing. The outcome is under the development note.

**Decision record.** ADR-0073 batch plan, row list as above. Test-side only; no network or vendor call.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-73-sink-response-batch.test.js`: each title contains `071-73 <row>` and the row ID sits within two lines of its anchored assertion (R56-6); open rows say `(NOT accepted: ...)`.
2. **Both requests in the ledger, whole clause compared.** Each row that is tried runs a stock arm (`boot:false`, the pinned bundle) and a chamber arm against one sink with arm labels `stock` and `chamber`, asserts no refusal and a clean receipt, and compares the two arms on the row's clause (request bodies with `diffBodies` where a body carries the clause).
3. **Sink already bound.** `test/helpers/airlock-sink.js` stays in `GUARD_FILES`; a test fails if the binding is missing.
4. **Guarded run.** One run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy, on a committed clean tree; the new test file is in `REPLAY_FILES`. The run record `docs/delivery/offline-replay-evidence/run-record-071-73.md` and the sink ledger `sink-ledger-071-73.json` are committed. Each accepted row has `nonFixtureRequests` 0 and `syntheticFulfils` 0.
5. **Restamp.** No row passed the whole-clause bar, so 0 rows are stamped `accepted` and `071-73` is not an `EVIDENCE_SLICES` entry in `test/helpers/acceptance-map-check.js`. The 10 tried rows keep `open` with their real category (`partial` for E-12, SR-41.7, SR-25.7, E-17.1 and E-17.2) and reason text citing the 071-73 test (slice-55 rule 4).
6. **Honest count.** The count is consistent in the acceptance map, status board, gap register, CHANGELOG, specs README and spec.md.
7. **Fresh review.** Independent fresh review, recorded on the guarded-run commit `c843398012adaa4feb59053b2ddccd8a0a8410b5` (tree `de7d4ac5663f9172fd3bd29472da48b6add3bb6d`) as the Jig-Review trailer: v1 FAIL (`faa52e7fbd622579a8c6dec18e9fe6f35ae29768400adedeff57f7452b46e4c2`), v2 PASS (`e538f2f716e904fe5c742d44eec9f4a0c3ed1304049ee94e1b3bdbae0b1d58f3`), v2 delta PASS (`05e2cdebbcd70be5a80329e0c14f364b17341bbd026cad6e35f713cf3f01cfb4`). 0 rows are accepted, so there is no acceptance-review document and no row carries a review commit.
8. **Verification.** `bash oracle.sh` composite 1.0000 (recorded in `run-record-071-73.md` at the final run commit `b1958aced028bbb7020c728bd6719abfa4e43cf9`, tree `0ade608f315c1e3279eef237ab994a0dba603623`); the new tests, the acceptance-map and the 071-56 checker tests pass; eslint is clean.


## Development note

**Outcome.** 0 of 10 rows accepted; all stay open and the count stays 51 of 304 accepted (51 of 199 in scope, 148 open, 105 de-scoped). Tried through the sink on both arms, each kept open for a named reason: E-12 (`open | partial`: a recorded 400 throws the same status and body text on both arms, but no malformed body is recorded and `onRequestFailure` cannot cross the bridge, E-11), SR-41.7 (`open | partial`: s8-blocked records one failed event (seq 2 and 3, the same requestId sent to two hosts); a failed first request rejects identically on both arms, but the pre-hidden style restore and the cancelled view cache update are not observable and no second failed event is recorded). Chamber differs from stock, flagged and not fixed: SR-25.7 (open, `partial`; a per-call `datastreamId` override is sent by stock; the chamber holds it at the seal, `config-integrity`, so no interact request is sent; this is intentional non-parity under ADR-0011 Option C, so not a product-change row; open, awaiting the owner's classification), E-17.1 (the event queued, not awaited, before `setConsent` out: no interact on either arm; stock settles it with `{}`, the chamber with `{propositions:[],decisions:[],destinations:[]}`; neither rejects) and E-17.2 (the same result shape for a new event after consent out); the shape is shared with E-18. Not tried for lack of a recording: SR-03.4 (no `activation:pull` handle recorded), SR-03.3 (no response carries several component handles; each handle type appears once per response), S-13 (every recorded `x-adobe-edge` is `OR2;9`, so a merge looks like an overwrite), SR-41.5 (`ruleset-item` only appears in request schema lists, never in a response), E-19.4 (no identity/acquire failure recorded; the sink would refuse it). No product change; no new Tier A row, the count stays three (SR-04.4, SR-30.6, S-04.3).

**Follow-up (071-90).** The owner decided on the rows this slice left open (decision sha256 808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662): SR-25.7 is intentional non-parity under ADR-0011; E-17.1 and E-17.2 were matched to stock (`{}`) and accepted by [071-90](slice-90-owner-decision-rows.md), which also updated this slice's test pins. The counts above are as of this slice.

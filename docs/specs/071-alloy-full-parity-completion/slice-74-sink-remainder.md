---
status: done
frame_review: false
dependencies: [071-73]
last_verified: 2026-12-14
---

## Slice 074 — Sink remainder and closeout recount: S-04.1 and S-14 through the local receiving sink

**Goal:** Try the last 2 rows of the [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) batch plan, S-04.1 and S-14, the same way as [071-73](slice-73-sink-response-batch.md): both arms are served only recorded bytes by the sink and compared on the row's whole defining clause. Then recount the acceptance map so every total agrees. A row whose clause the recordings cannot show stays open, named, with no product change. No product code changes.

**Plain summary.** S-04.1 (the consent cookie is removed when the identity cookie is missing) can be shown on both arms, so it is a candidate for acceptance. S-14 (retry on a retryable status) cannot: no recorded response is retryable. The outcome is under the development note.

**Decision record.** ADR-0073 batch plan, row list as above. Test-side only; no network or vendor call.

### Acceptance criteria

1. **Row-bound tests, written first.** `test/adobe-071-74-sink-remainder.test.js`: each title contains `071-74 <row>` and the row ID sits within two lines of its anchored assertion (R56-6); the open row says `(NOT accepted: ...)`.
2. **Both requests in the ledger, whole clause compared.** S-04.1 runs a stock arm (`boot:false`, the pinned bundle) and a chamber arm against one sink with arm labels `stock` and `chamber`, asserts no refusal and a clean receipt, and compares the cookie jar before the first request with the identity cookie missing (consent cookie removed) and, as a control, present (both cookies kept).
3. **Sink already bound.** `test/helpers/airlock-sink.js` stays in `GUARD_FILES`; a test fails if the binding is missing.
4. **Guarded run.** One run of `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy, on a committed clean tree; the new test file is in `REPLAY_FILES`. The run record `docs/delivery/offline-replay-evidence/run-record-071-74.md` and the sink ledger `sink-ledger-071-74.json` are committed. The accepted row has `nonFixtureRequests` 0 and `syntheticFulfils` 0.
5. **Restamp.** S-04.1 is stamped `accepted` with review commit `8eced8911daefafca0a9bfb88f6279494d458155` and `071-74` is an `EVIDENCE_SLICES` entry. S-14 keeps `open | no-evidence` with the 071-74 reason.
6. **Closeout recount.** 52 of 304 accepted on head evidence, 52 of 199 in scope, 147 open, 105 de-scoped, consistent in the acceptance map (header and body), gap register, status board, CHANGELOG, specs README and spec.md. The map text that said 4 rows for 071-72 and "51 of 199 (52 accepted, 148 open)" is corrected to 3 rows and 51 accepted.
7. **Fresh review.** Independent fresh Opus review PASS (v1, sha256 `a5aef1352d6951c0c88e18e8861936f69ecf4da4fcf025f535c4f9321ff647ae`), first recorded as the Jig-Review trailer on the pre-rebase commit `7d24bb33299b5855a115d45080e73b4f51f655f4` (tree `2f38ae461c1ad2f9da5c04994e2f8817ab5037ee`, not published); the current trailer is on R′ `8eced8911daefafca0a9bfb88f6279494d458155`, covered by the rebase delta review (sha256 `4c09292eef8324a18ddcbec8ed951cafc98ed5808d22cb58e91036ec3caeea74`); see `docs/delivery/acceptance-review-071-74.md`.
8. **Verification.** `bash oracle.sh` composite 1.0000 (recorded in `run-record-071-74.md`); the new tests, the acceptance-map and the 071-56 checker tests pass; eslint is clean.


## Development note

**Outcome.** 1 of 2 rows accepted; the count moves from 51 to 52 of 304 (52 of 199 in scope, 147 open, 105 de-scoped; no-evidence 46). S-04.1 accepted: on fixture `s1-base`, with the consent cookie pre-seeded and the identity cookie missing, both arms have removed the consent cookie before their first request, and each sends one interact through the sink; the control with the identity cookie present keeps both cookies on both arms (that control has no network, since the identity cookie moves requests to the or2 host, which has no recording). S-14 stays open, `no-evidence`: the corpus has no 429, 502, 503 or 504 and no `Retry-After` header (the only recorded non-200 Edge answers are the 400 of s8-non200 and the 401 of s9-12), so the sink cannot serve a retryable status and the retry timer cannot be compared; the earlier synthetic comparison in `remaining-frontier.md` is not acceptance. No product change; no new Tier A row, the count stays three (SR-04.4, SR-30.6, S-04.3).

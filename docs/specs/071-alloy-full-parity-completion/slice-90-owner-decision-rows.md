---
status: in progress
frame_review: false
dependencies: [071-73]
last_verified: 2026-12-15
---

## Slice 090 — Owner-decision rows left open by 071-73: SR-25.7, E-17.1, E-17.2, S-12.4

**Goal:** Apply the owner's decisions (decision record sha256 `808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662`, items 1 to 3) to the rows [071-72](slice-72-sink-request-batch-2.md) and [071-73](slice-73-sink-response-batch.md) left open. Tests come first and fail before the product change; each accepted row compares stock Alloy 2.31.1 and the chamber through the local receiving sink ([ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md)).

**Plain summary.** SR-25.7 is documented, not changed: the chamber holds the per-call `datastreamId` override at the seal on purpose. E-17.1 and E-17.2 now match stock: once consent is out, a send that never left resolves `{}`. S-12.4 now matches stock: the chamber drops the served answer of a beacon send.

**Decision record.** Owner decision sha256 `808a6e5ffef5754be458c445ac44a589e72a055ba155454bab590985aefde662`: (1) SR-25.7 is intentional non-parity under [ADR-0011](../../decisions/adr-0011-config-integrity-enforcement.md); (2) E-17.1 and E-17.2 match stock, as a Tier A product change; (3) S-12.4 is a Tier B product change.

**Tier A tally.** The E-17 change is the **4th Tier A product change**, one over the ADR-0073 limit of 3 (SR-04.4, SR-30.6, S-04.3). The owner approved it for this row only (decision item 2). The kill criterion of ADR-0073 is unchanged; any further Tier A change must stop and go back to the owner. S-12.4 is Tier B and does not count.

### Acceptance criteria

1. **Tests first.** `test/adobe-071-90-owner-decision-rows.test.js`: the E-17.1, E-17.2 and S-12.4 tests failed on the base code (the chamber resolved three empty arrays; the beacon's answer was relayed) and pass after the change. Each title contains `071-90 <row>` and the row ID sits within two lines of its anchored assertion (R56-6). A control test shows a send with consent in still returns its propositions.
2. **E-17 product change.** `adapters/eds/index.js`: a `sendEvent` that sent no Edge request (the consent call's own request excepted) while consent is not granted resolves `{}`, queued or direct. A send that went out keeps its result.
3. **S-12.4 product change.** `core/wrapped-sdk-host.js`: no response is relayed to the chamber for a beacon send (success or failure).
4. **SR-25.7.** Stays `open | partial` as intentional non-parity; the 071-73 test keeps asserting the stock behaviour (stock sends the override `configId`, the chamber holds it at the seal). It is not de-scoped and not a product-change row.
5. **Pins updated.** The 071-73 E-17 pins and the 071-66 S-12.4 pin follow the new behaviour.
6. **Restamp.** E-17.1, E-17.2 and S-12.4 are `accepted` with slice `071-90` and a draft review (`docs/delivery/acceptance-review-071-90.md`); `071-90` is an evidence slice in `test/helpers/acceptance-map-check.js`. The count goes from 51 to 54 of 304 (54 of 199 in scope, 145 open, 105 de-scoped), consistent across the map, status board, gap register, CHANGELOG, specs README and spec.md.
7. **Guarded run.** `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy, on a committed clean tree, in the last commit; run record `run-record-071-90.md`.
8. **Not done here.** No Jig-Review trailer and no done flip: the slice stays `in progress` until an independent review.
9. **Verification.** `bash oracle.sh` composite 1.0000; the related suites (071-73, 071-66, 071-55, 071-56, 071-90) pass; eslint is clean.

## Development note

**Outcome.** 3 rows accepted (E-17.1, E-17.2, S-12.4); SR-25.7 documented as intentional non-parity and kept open.

- **E-17.1 and E-17.2.** After consent out, stock resolves a send with `{}`. The chamber resolved `{propositions:[],decisions:[],destinations:[]}`. The adapter now counts the Edge requests that really left the seal during the call (the host's `mainDispatch`; the chamber's own request is not a signal, because it is also made for a request the seal then holds) and resolves `{}` when none left and consent is not granted. No interact request leaves on either arm (sink ledger), for the queued case and for two later events.
- **S-12.4.** The unload send resolves at once on both arms and its request reaches `/collect` on both. The chamber's relayed responses now equal the number of non-beacon requests (the beacon's is no longer relayed).
- **Residual, not this row and not fixed here.** Stock's beacon send resolves `{destinations:[],propositions:[]}`; the chamber's carries an extra `decisions:[]`. The test pins both shapes. Aligning them would be another result-shape change (Tier A), so it needs an owner decision first.
- **Out of scope.** Decision items 4 (live capture) and 5 (strict-mode banner).

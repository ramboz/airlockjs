# Per-ID acceptance review (071-123)

> DRAFT: no independent review yet (review commit PENDING-REVIEW-COMMIT); written by the slice author.

Review date: 2026-12-17

Per-ID review of the 1 row accepted by [slice 071-123](../specs/071-alloy-full-parity-completion/slice-123-id-sync-failure.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-123.md](offline-replay-evidence/run-record-071-123.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| E-36.2 | PASS | "071-123 E-36.2 sendEvent resolves on both arms while the recorded ID-sync hop is aborted (the failure is built by the test, not recorded)" | on recorded `s9-05`, with the recorded `cm/dd` ID-sync hop aborted (its redirect to `ibs` is therefore never issued), `sendEvent` resolves on the stock arm and on the chamber, and exactly that one hop fails on each arm |

**Disclosure (OD-14):** the ID-sync failure is BUILT BY THE TEST through an explicit, off-by-default sink opt-in; it is not recorded behaviour. The decision is in [lightweight-decisions.md](../decisions/lightweight-decisions.md) (owner decision OD-14, sha256 e620e6494dbafe31ab2340b7334a1aa64599a3e5a4fea8ffb54f54af5670deef). Test sink only; no product-code or Tier A change.

**Reviewer must check:** the ADR-0073 (b) rule that any unanswered request fails the test still holds everywhere else: the default sink still refuses the ID-sync hops, and with the opt-in on any other unmatched request is still refused and fails the run.

Count: **112 of 304** accepted; 87 open, 105 de-scoped (112 of 199 in scope); release closeout blockers 3 and 4 remain open.

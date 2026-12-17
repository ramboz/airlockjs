# Per-ID acceptance review (071-120)

> DRAFT: no independent review yet (review commit PENDING-REVIEW-COMMIT); written by the slice author.

Review date: 2026-12-17

Per-ID review of the 1 row accepted by [slice 071-120](../specs/071-alloy-full-parity-completion/slice-120-get-identity-null-namespace.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-120.md](offline-replay-evidence/run-record-071-120.md); ledger: [sink-ledger-071-120.json](offline-replay-evidence/sink-ledger-071-120.json).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-10.1 | PASS | "071-120 SR-10.1 a namespace the server did not return resolves null on both arms, with one interact and no acquire" | on the recorded `s2-base` (its `identity:result` holds only `ECID`), after one `sendEvent` both the stock arm and the chamber answer `getIdentity({namespaces:["ECID","CORE"]})` with `{identity:{ECID:<string>, CORE:null}}` and `getIdentity({namespaces:["CORE"]})` with `{identity:{CORE:null}}`, the chamber's whole results equal stock's, each arm sends exactly one interact and no `identity/acquire`; a control on `s1-base`, where `CORE` is recorded, returns a non-null `CORE` on both arms |

No product change (test-side only, no Tier A). 071-72's shape pin on `s1-base` stays as a non-accepted check; this slice supplies the missing `null` clause. The title ("NOT accepted: the null clause is not recorded") and comment of that 071-72 SR-10.1 pin predate the use of `s2-base` and are now outdated; the pin itself is left untouched.

Count: **109 of 304** accepted; 90 open, 105 de-scoped (109 of 199 in scope); release closeout blockers 3 and 4 remain open.

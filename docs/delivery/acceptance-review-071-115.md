# Per-ID acceptance review (071-115)

> DRAFT: written by the slice writer, to be replaced by a fresh independent review before the row counts for good.

Review date: 2026-12-16

Per-ID review of the 1 row accepted by [slice 071-115](../specs/071-alloy-full-parity-completion/slice-115-org-cookie-names.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-115.md](offline-replay-evidence/run-record-071-115.md); sink ledger: [sink-ledger-071-115.json](offline-replay-evidence/sink-ledger-071-115.json).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| SR-25.4 | PASS | "071-115 SR-25.4 ..." (supersedes acceptance-review-071-61) | with cookies for two organisations in the same browser, both arms (pinned stock bundle and the real chamber) read only the configured organisation's location hint and identity, send to the path that organisation's hint names, send state entries named for that organisation only, and no request URL carries either organisation id, and a second-organisation consent cookie without that organisation's identity cookie is cleared on both arms. |

Scope note: in pinned Alloy 2.31.1 (`rig/out/b1/alloy-2.31.1.min.js`, single-line min) the client derives the identity, cluster and consent names with `K(e,t)=>"kndctr_"+org+"_"+kind` (defined at byte 6348) only to read them (6709, 17433, 28836, 65745) and to clear consent when that organisation has no identity cookie (66864); the state-entry filter `kn` (28113) matches the same `kndctr_<org>_` prefix; those three names are written only from the Edge's `state:store` keys, so the row has no client write clause. `K` is also used by the Advertising component (`kndctr_<org>_advertising`, read and write, about 140515) and Brand Concierge (`kndctr_<org>_bc_session_id`, read and remove, 146800 and 149697), which are outside this row's three named cookies. The 4th case asserts the consent clear on both arms. Both arms resolve in the consent-out case (stock `{}`, chamber with its usual empty lists).

Supporting cases in the same test file: with only the first organisation's cookies present both arms send the unhinted path with no state entries; a second-organisation consent cookie of `out` stops sending on both arms while a first-organisation one does not (stock ignores a consent cookie without an identity cookie for that organisation, so the test seeds one).

No new recording, no product change, no stub responses: every request is answered by the ADR-0073 sink from the committed s1-base and s2-base captures (8 received, 8 served, 0 refused).

Count: **106 of 304** accepted; 93 open, 105 de-scoped (106 of 199 in scope); release closeout blockers 3 and 4 remain open.

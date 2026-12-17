# Per-ID acceptance review (071-122)

> DRAFT: no independent review yet (review commit PENDING-REVIEW-COMMIT); written by the slice author.

Review date: 2026-12-17

Per-ID review of the 1 row accepted by [slice 071-122](../specs/071-alloy-full-parity-completion/slice-122-corrupt-ecid-cookie.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-122.md](offline-replay-evidence/run-record-071-122.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| E-39 | PASS | "071-122 E-39 no ECID in the cookie: getIdentity does not throw and asks the server once, on both arms" | with `kndctr_<org>_identity` seeded as `EgA=` ("No ECID found in cookie.") or `Fw==` ("Unknown wire type: 7"), stock and the chamber each send exactly one `identity/acquire` to the configured `edgeDomain`, resolve `getIdentity` without an error with the same server ECID, and hold the recorded `state:store` identity cookie afterwards; with a valid cookie neither sends a request and both return the cookie's ECID. The decoder warning is trace-only and not asserted. |

**Test config disclosure.** Both arms set `edgeDomain: "adobedc.demdex.net"` so the one recorded `identity/acquire` (`s5-fresh`, answered by the ADR-0073 sink) can answer. This is granted for E-39 only by owner decision OD-13 (`owner-decision-c55-batch5-approval.md`, sha256 `e620e6494dbafe31ab2340b7334a1aa64599a3e5a4fea8ffb54f54af5670deef`). No real site would use it; the evidence is "a cookie that fails to decode makes `getIdentity` ask the server and not throw", not anything about that host.

Other caveats: the seeded cookie is a domain cookie, so stock's own write may leave it beside the server cookie; the jar assertion is "contains the recorded value". The invalid-varint throw sites are not separately targeted (trace-only per the gap register). No product change, no new recording, no new ceiling entry. Mutation check: seeding a valid cookie in place of the corrupt one fails the "one identity/acquire" assertion (0 requests).

Count: **111 of 304** accepted; 88 open, 105 de-scoped (111 of 199 in scope); release closeout blockers 3 and 4 remain open.

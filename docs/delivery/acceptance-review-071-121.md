# Per-ID acceptance review (071-121)

> DRAFT: no independent review yet (review commit PENDING-REVIEW-COMMIT); written by the slice author.

Review date: 2026-12-17

Per-ID review of the 1 row accepted by [slice 071-121](../specs/071-alloy-full-parity-completion/slice-121-identity-cookie-not-found.md). Evidence: [offline-replay-evidence/evidence.json](offline-replay-evidence/evidence.json); run record: [run-record-071-121.md](offline-replay-evidence/run-record-071-121.md).

| ID | Verdict | Evidence entry | Row text checked against the test body |
|---|---|---|---|
| E-20 | PASS | "071-121 E-20 with no identity cookie in the answer, both arms still send the queued second request, both calls resolve and the chamber equals stock" | on the `s6-in` recording (interacts seq 3 and 4, same match key, no identity cookie in either answer), with only the org cluster cookie (`or2`) on the page and `thirdPartyCookiesEnabled: false`, two `sendEvent` calls issued together send exactly two interacts to `/ee/or2/v1/interact`, one at a time (the second arrives only after the first answer was served), both served, on stock and on the chamber; both calls resolve (the internal identity-wait rejection is not surfaced) and the chamber results equal stock apart from the chamber's usual empty `decisions` list; neither jar ends with an identity cookie and the released second request has no identity state entry; with a valid identity cookie seeded both requests carry the identity entry. |

Scope note: in pinned Alloy 2.31.1 the second request is queued behind the identity wait ("Delaying request while retrieving ECID from server."); when the response arrives without the identity cookie the wait warns "Identity cookie not found." and rejects internally, and the queued request goes out through the catch as an `interact`. The gap-register cell frames E-20 as one observable assertion with two triggers (response without cookie, request failure without cookie); only the response trigger is shown here. The request-failure trigger needs a second recorded entry after a failure (`s8-blocked` has one failed event on two hosts, so a second queued event would be refused), so it is not shown; the warning text is trace-only and not asserted. The test asserts, on both arms, that the second request arrives only after the first answer was served (the first answer is held 300 ms); a reviewer mutation that removes the queueing in the pinned stock bundle (`nowait`) fails it. Chamber-side serialization note: the chamber also serializes the two requests through the bridge, so its order alone is not evidence of the identity wait; the stock arm and the release path (a mutant that does not release the queued request fails both arms) carry that. No product change (no Tier A); the chamber runs the same stock queue inside the worker.

Count: **110 of 304** accepted; 89 open, 105 de-scoped (110 of 199 in scope); release closeout blockers 3 and 4 remain open.

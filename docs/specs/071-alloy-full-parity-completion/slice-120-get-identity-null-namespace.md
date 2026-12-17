---
status: in-progress
frame_review: false
dependencies: [071-72, 071-115]
last_verified: 2026-12-17
---

## Slice 071-120 — `getIdentity` returns `null` for a namespace the server did not return (SR-10.1)

**Goal:** Show, on a recording whose `identity:result` holds only `ECID`, that `getIdentity({ namespaces: ["ECID", "CORE"] })` resolves `{ identity: { ECID: <id>, CORE: null } }` on the chamber exactly as on stock Alloy. Row SR-10.1 only. No product change.

**Plain summary.** `getIdentity` answers for the namespaces you ask about. If the server never returned one of them, the answer must say `null` for it, not drop it or fail. 071-72 could not show this because the recording it used held both namespaces. The recorded `s2-base` exchange holds only `ECID`, so asking for `CORE` after a send makes the `null` visible on both arms, with no new recording and no network call.

**Decision record.** None needed: test-side only, no Tier A, no owner grant. Hard holds (071-106/107/108, OD-10, E-11) are untouched.

### Acceptance criteria

1. **Route.** On the committed `s2-base` fixture, both arms send exactly one `interact` and no `identity/acquire` for `sendEvent` then `getIdentity` (the second call is answered from the identity cached by the first).
2. **Null clause.** `getIdentity({ namespaces: ["ECID", "CORE"] })` resolves `{ identity: { ECID: <string>, CORE: null } }` and `getIdentity({ namespaces: ["CORE"] })` resolves `{ identity: { CORE: null } }` on both arms; the chamber results deep-equal stock's, `edge` member included.
3. **Not vacuous.** On `s1-base`, where the recorded identity holds `CORE`, the same calls return a non-null `CORE` on both arms, so the `null` in criterion 2 comes from the recording.
4. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound; no new recording. The acceptance map, gap register, status, spec, README and CHANGELOG count SR-10.1 consistently (the previous count plus one).
5. **Fresh review.** The head carries `Jig-Spec: 071-120`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Test first (`test/adobe-071-120-get-identity-null-namespace.test.js`): RED against the current map (the row is open and the test is not yet counted), GREEN with the map flip. The 071-72 pin (which stays valid as a non-accepted shape check on `s1-base`) is left in place. The title ("NOT accepted: the null clause is not recorded") and comment of that 071-72 SR-10.1 pin predate the use of `s2-base` and are now outdated.

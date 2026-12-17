---
status: in-progress
frame_review: false
dependencies: [071-115]
last_verified: 2026-12-17
---

## Slice 071-121 — "Identity cookie not found" lets queued events through (E-20)

**Goal:** Show, test-side only, that when an Edge response carries no identity cookie, the request queued behind the identity wait still goes out (as an `interact`, without an identity entry) on both the stock arm and the chamber. Row E-20 only.

**Plain summary.** Alloy holds the second of two simultaneous events until the first answer brings back an identity cookie. If that answer has none, Alloy logs a warning and releases the held event anyway. This slice replays that on stock Alloy and on the real chamber and checks they behave the same. No product code changes.

**Decision record.** No Tier A. Evidence is the existing recording `s6-in` (interacts seq 3 and 4, same match key, status 200, no identity cookie in either response); no new recording and no live run. Rows owned by a differential item count only on the 071-56 replay conditions (OD-3 (b)).

### Acceptance criteria

1. **Both released, one at a time.** With only the org cluster cookie (`or2`) on the page and `thirdPartyCookiesEnabled: false`, two `sendEvent` calls issued together send exactly two interacts to `/ee/or2/v1/interact`, both served, on both arms; the second arrives only after the first answer was served (first answer held 300 ms); both calls resolve and the chamber results equal stock.
2. **No identity.** After the run neither arm's jar holds an identity cookie, and the second interact's `meta.state.entries` has no identity entry.
3. **Contrast.** With a valid identity cookie also seeded, both requests carry the identity entry on both arms, so the no-cookie case exercises a different branch.
4. **Disclosed scope.** Only the response trigger is shown; the request-failure trigger needs a second recorded entry after a failure and is not shown. The warning text is trace-only.
5. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound. The acceptance map, gap register, status, spec, README and CHANGELOG count E-20 consistently (109 of 304).
6. **Fresh review.** The head carries `Jig-Spec: 071-121`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Test first (`test/adobe-071-121-identity-cookie-not-found.test.js`): RED while the map row is open and the checker does not know the slice; GREEN once the row is flipped and the slice registered.

---
status: in-progress
frame_review: false
dependencies: [071-86, 071-93]
last_verified: 2026-12-16
---

## Slice 071-94 — Stored consent cookie of `in` opens the seam (SR-27.2)

**Goal:** When Alloy's own consent cookie for the configured org already says `general=in`, the chamber sends the event as stock does, instead of holding it at the seam forever. This is the one product change the owner approved for SR-27.2.

**Plain summary.** Stock Alloy honours a stored `general=in` consent cookie even when `defaultConsent` is `out`. The chamber did not: its seam consent hold (ADR-0007, 068-01 pending park) never read that cookie, so the send never settled and no interact went out. The seam now reads that one cookie once at boot and, only for a stored `in`, treats consent as granted. A stored `out`, a missing cookie, a malformed value or another org's cookie still wait, exactly as before. The trade-off is that a cookie a page script can write can now open the seam.

**Owner decision (verbatim, `owner-decision-c40-batch1.md`, sha256 `633a5df28fb410c3c3eabf725aca898b3a9112e789950c6ea87c0c44f707d43e`).** `q1_stored_yes_cookie=match`. "Option 'match' = honour a stored YES cookie only (a no or missing cookie still waits), a small test-first product change, the 5th Tier A product change, approved as an exception over the ADR-0073 limit of 3 for this row only, like E-17. Trade-off disclosed: trusting a cookie page script can write." "Q1 scope: narrow slice; the seam honours a stored general=in consent cookie only. Test-first replay against the 071-92 capture. Further Tier A rows still need an owner decision."

### Acceptance criteria

1. **Stored `in` sends, as stock.** Replaying the 071-92 or2 capture (cookie `general=in` stored, `defaultConsent` `out` on both arms), stock sends 1 interact and the chamber sends 1 interact; the request order and count are equal on both arms and the chamber send settles. The test fails on the base by assertion (the chamber sent 0 and never settled). Test: `test/adobe-071-93-or2-replay.test.js`, title `071-94 SR-27.2 …`.
2. **Stored `out` still holds.** With `general=out` stored the chamber sends no interact.
3. **Missing cookie still waits.** With no consent cookie the chamber sends no interact.
4. **Malformed or other-org cookie still waits.** A value other than exactly `general=in` (`general=in2`, `garbage`) or a consent cookie of another org id sends no interact. Only the configured `orgId` is read (`@` becomes `_` in the cookie name, as Alloy names it); a boot without `orgId` honours no cookie.
5. **Page consent still overrides.** The cookie only sets the seam's initial live consent. It is applied after `host.init`, so the chamber boots with the unchanged vector and Alloy sends no extra `set-consent`; a page `consent` vector at boot, and any later `setConsent` (which mutates the same live consent, `applyVector`), still win. The existing `setConsent` suites cover the later calls; no behaviour of theirs changes.
6. **Narrow.** Only the stored general `in` is read (`storedAlloyConsentIn`, `connectors/alloy/consent.js`). No other consent behaviour changes: `consentHold: false`, an explicit boot `consent` vector, opt-out forwarding and the Edge-verdict path are untouched.
7. **Trust trade-off recorded.** [ADR-0007](../../decisions/adr-0007-consent-purpose-model.md) carries an amendment: a cookie a page script can write can now open the seam for a stored `in`, an owner-accepted trade-off; and [ADR-0073](../../decisions/adr-0073-local-receiving-sink-evidence-layer.md) records this as the 5th Tier A product change, approved over the limit of 3 for this row only (like E-17). Further Tier A rows still need an owner decision.
8. **Acceptance.** SR-27.2 is accepted by the AC1 replay with an independent review (`docs/delivery/acceptance-review-071-94.md`, draft until the coordinator's review); `071-94` is an evidence slice in `test/helpers/acceptance-map-check.js`. The count goes from 58 to 59 of 304 (59 of 199 in scope, 140 open, 105 de-scoped), consistent across the map, status board, gap register, CHANGELOG, specs README and spec.md.
9. **Guarded run.** `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1`, the pinned bundle copy, on a committed clean tree, as the last non-docs commit; run record `run-record-071-94.md`. The failure set stays identical by id to the base's 103.
10. **Not done here.** No Jig-Review trailer and no done flip: the slice stays `in-progress` until the coordinator's review and stamp.

### Test-first evidence

Test and implementation share commit 299e68f5. The test-first proof is the base pin in `test/adobe-071-93-or2-replay.test.js`, which asserted that the chamber sent 0 interacts for the stored `in` cookie (stock sent 1), so it failed by assertion on base before the fix. Review v1 follow-ups (positive control, no-consent-input warning cleared by a stored `in`, plain `storedAlloyConsentIn` unit tests) landed in a later commit.

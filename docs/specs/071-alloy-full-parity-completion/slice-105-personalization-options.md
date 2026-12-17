---
status: done
frame_review: false
dependencies: [071-84, 071-112]
last_verified: 2026-12-16
---

## Slice 071-105 — prehidingStyle, targetMigrationEnabled and applyResponse handles (SR-29.1, SR-29.2, SR-06)

**Goal:** Compare the pinned stock Alloy 2.31.1 bundle (a local recording, request held, 0 outbound) with the Airlock arm (the real chamber and seam in real Chromium) for `prehidingStyle` (SR-29.1) and `targetMigrationEnabled` (SR-29.2), and compare both arms' `applyResponse` on one recorded Adobe-sent response body (SR-06). A row is accepted only when both arms agree and the assertion can fail. No product change (Tier A): a row that diverges is pinned as an open test and raised as a question.

**Plain summary.** `prehidingStyle` hides the page while personalization is pending. `targetMigrationEnabled` tells Alloy to read the old Target cookies (`mbox`) and pass them on. `applyResponse` feeds an already-received server response through Alloy as if it had just arrived. This slice records what stock does for each (nothing leaves the machine, no answer is served), then runs the same steps on the Airlock arm and compares the style element, the request details and the cookies and identity written.

**Decision record.** Rows owned by a differential item count only on the 071-56 replay conditions (owner decision OD-3 = (b), sha256 `e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a`). One zero-outbound, held-request local recording is granted for this slice (OD-4 = (a), same sha256), made with `node rig/adobe-local-recording.mjs --slice=071-105`. SR-06 feeds the recorded s1-base interact response body (bytes Adobe sent, already in `test/fixtures/adobe-capture/s1-base.json`) into `applyResponse` on both arms; the fresh review ruled that it counts (review record `f33ef703`).

### Acceptance criteria

1. **Recording.** `rig/adobe-local-recording.mjs` slice `071-105` records stock for each SR-29.x scenario into `test/fixtures/adobe-capture/local-recording-071-105.json`: outbound `[]`, no response served.
2. **SR-29.1.** The style element `alloy-prehiding` (presence, parent, text) is compared on both arms with the option set, unset, and with `renderDecisions` true and false.
3. **SR-29.2.** `targetMigrationEnabled` true or false with `mbox` cookies present or absent: the request URL, `meta.target` and `meta.state.entries` are compared on both arms.
4. **SR-06.** The recorded response body is applied through `applyResponse` on both arms; the cookies written and `getIdentity` are compared.
5. **Evidence.** The guarded offline run (`AIRLOCK_OFFLINE=1`, no `AIRLOCK_MARTECH_DIR`) is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound. The acceptance map, gap register, status, spec, README and CHANGELOG count the accepted rows consistently.
6. **Fresh review.** The head carries `Jig-Spec: 071-105`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-105-personalization-options.test.js`): RED while the recording is missing, GREEN once it is recorded.

### After 071-105

100 of 304 accepted on head evidence (100 of 199 in scope), 99 open, 105 de-scoped. SR-06 is accepted: the body fed to `applyResponse` is the Adobe-sent s1-base `/v1/interact` response as recorded, and the fresh review ruled that this counts as recorded under ADR-0073 and OD-3 (b). SR-29.1 and SR-29.2 stay open and are pinned: stock applies prehiding only for a rendering request while the chamber applies it at boot, and only stock forwards the `mbox` cookie in `meta.state.entries` and the `/ee/t34/` path. No product change; both are Tier A questions.

Superseded: SR-29.1 was accepted later by slice 071-116 (Tier A OD-6); the pin described above no longer applies to it.

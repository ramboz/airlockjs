---
status: in-progress
frame_review: false
dependencies: [071-84, 071-104]
last_verified: 2026-12-16
---

## Slice 071-111 — click-collection failure is logged, not rejected (E-35)

**Goal:** A link filter that throws is compared between the pinned stock Alloy 2.31.1 bundle (a local recording, request held, 0 outbound) and the Airlock arm (the real chamber with a throwing filter served from the chamber config file, real Chromium): what is sent, what is logged, and what reaches the page. E-35 is accepted only when both arms agree and the assertion can fail. No product change (Tier A): if the arms diverge, E-35 stays open with a pinning test and the divergence is raised as a question.

**Plain summary.** The register says a failing click collection is logged and does not break the page. This slice makes a link filter throw on a real click, on stock and on the chamber, and compares what each does with the error.

**Decision record.** Rows owned by a differential item count only on the 071-56 replay conditions (owner decision OD-3 = (b), sha256 `e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a`). One zero-outbound, held-request local recording is granted (owner decision OD-4 = (a), same sha256), made with `node rig/adobe-local-recording.mjs --slice=071-111`. No live traffic; no response is served or invented. No file under `adapters/`, `connectors/`, `core/` or `drivers/` changes.

### Acceptance criteria

1. **Recording.** Slice `071-111` of `rig/adobe-local-recording.mjs` records stock with a throwing `filterClickDetails` (debug on and off) and a throwing `onBeforeLinkClickSend` into `test/fixtures/adobe-capture/local-recording-071-111.json`: outbound `[]`, no response served, the console, the errors that reach the page, and the request count.
2. **E-35.** On both arms a throwing filter sends no click request; the page keeps working; and the failure is reported the same way. Compared on both arms against the recording.
3. **Divergence rule.** If the arms differ in log text or in where the failure surfaces, E-35 is not accepted: the difference is pinned by a passing test and listed as an open question.
4. **Evidence.** The guarded offline run (`AIRLOCK_OFFLINE=1`, no `AIRLOCK_MARTECH_DIR`) is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound.
5. **Counts.** Docs add only this slice's entries and every count list totals the acceptance map.
6. **Fresh review.** The head carries `Jig-Spec: 071-111`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-111-click-failure-logged.test.js`): RED while the recording is missing, then GREEN once it is recorded.

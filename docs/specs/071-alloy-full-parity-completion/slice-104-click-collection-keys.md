---
status: in-progress
frame_review: false
dependencies: [071-84, 071-112]
last_verified: 2026-12-16
---

## Slice 071-104 — click-collection keys (SR-26.1 to SR-26.8, S-09)

**Goal:** Each `clickCollection` key and the link classification is compared, link click by link click, between the pinned stock Alloy 2.31.1 bundle (a local recording, request held, 0 outbound) and the Airlock arm (the real chamber and seam in real Chromium). A row is accepted only when both arms agree and the assertion can fail. No product change (Tier A): a key that diverges is pinned as an open test and raised as a question.

**Plain summary.** Stock decides what a click sends from a handful of switches: collect clicks at all, internal, external and download links on or off, whether an internal click waits for the next page-view event (grouping), whether that waiting click is kept in `sessionStorage`, which link counts as a download, and the `download` attribute. This slice records what stock does for every switch, then clicks the same links on the Airlock arm and compares the request that is sent (or not sent), the link details on it, and the storage keys.

**Decision record.** Rows owned by a differential item count only on the 071-56 replay conditions (owner decision OD-3 = (b), sha256 `e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a`, applied by 071-112). One zero-outbound, held-request local recording is granted for this slice (owner decision OD-4 = (a), same sha256), made with `node rig/adobe-local-recording.mjs --slice=071-104`, one scenario per key. The recording rig is reusable by a later click slice; this slice adds no scenarios for it. No live traffic and no response is served or invented.

### Acceptance criteria

1. **Recording.** `rig/adobe-local-recording.mjs` slice `071-104` records stock for each key into `test/fixtures/adobe-capture/local-recording-071-104.json`: outbound `[]`, no response served, each scenario's requests, projected link events and sessionStorage click keys.
2. **SR-26.1.** `clickCollectionEnabled: false` sends no link event for an external or an internal link; on, the click is sent. Compared on both arms.
3. **SR-26.2 to SR-26.4.** `internalLinkEnabled`, `externalLinkEnabled` and `downloadLinkEnabled` set to `false` suppress only that class of link; the others still send; `true` sends. Compared on both arms.
4. **SR-26.5.** With `eventGroupingEnabled` off an internal click is sent at once; on, it is held and the next named page-view event carries the link; an external click is sent at once. Compared on both arms.
5. **SR-26.6 and S-09.** `sessionStorageEnabled` stores the held click under the click-data key, with the recorded value, and the next page-view event replaces it; off, nothing is stored. Compared on both arms, key name and value included. S-09's "stored then removed" wording is accepted only if both arms agree with the recording; otherwise the row stays open.
6. **SR-26.7.** The default download qualifier classifies a `.pdf` link as a download and a `.html` link as other; a custom qualifier matches the lowercased, query-trimmed URL and replaces the default. Compared on both arms.
7. **SR-26.8.** The `download` attribute makes a link a download even when the qualifier does not match; an empty attribute does not. Compared on both arms.
8. **Held, not invented.** The Airlock arm aborts every request and the click request body is read from it; no stub response exists under `test/fixtures/adobe-capture` for these rows.
9. **Evidence.** The guarded offline run (`AIRLOCK_OFFLINE=1`, no `AIRLOCK_MARTECH_DIR`) is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound. The acceptance map, gap register, status, spec, README and CHANGELOG count the accepted rows consistently.
10. **Fresh review.** The head carries `Jig-Spec: 071-104`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-104-click-collection-storage.test.js`): RED while the recording is missing, GREEN once it is recorded. Real `<a>` clicks, as in 071-84. Stock serializes requests behind an unanswered one, so each scenario sends at most one request.

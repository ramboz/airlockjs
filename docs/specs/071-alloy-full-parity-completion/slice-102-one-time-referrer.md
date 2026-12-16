---
status: in-progress
frame_review: false
dependencies: [071-71]
last_verified: 2026-12-16
---

## Slice 071-102 — One-time analytics referrer without `web` (SR-30.6)

**Goal:** When a site lists `oneTimeAnalyticsReferrer` in `context` without `web`, the chamber collects the referrer and the first request carries it, as stock does. This is the one product change the owner approved for SR-30.6.

**Plain summary.** Stock Alloy sends the page referrer once as analytics data when `oneTimeAnalyticsReferrer` is listed, even if `web` is not. The chamber only copied `document.referrer` into the worker when `web` was listed, so that request never carried it. Now the referrer, and only the referrer, crosses when `oneTimeAnalyticsReferrer` is listed. The trade-off: the referrer crosses the airlock for a site that did not list `web`, but only because the site asked for the one-time referrer; the collection still goes through the stock-context denylist.

**Owner decision.** Owner decision OD-2, sha256 `e11d2cdb68ec7b7f10f862a6af97f2609fb3e06550a6ad3b85dc5188f810fc3a`: a Tier A product change for 071-102, limited to row SR-30.6 (the connector stock-shim referrer condition). No other product change, no new recording, no live run. It is a Tier A exception over the ADR-0073 limit, for this row only.

### Acceptance criteria

1. **Referrer without `web`.** With `context: ["oneTimeAnalyticsReferrer"]` and the recorded `s1-referrer` fixture served by the ADR-0073 sink, stock and the chamber each send one interact whose `data.__adobe.analytics.referrer` is the recorded referrer, and the whole bodies agree. Test: `test/adobe-071-102-referrer.test.js`, title `071-102 SR-30.6 ...`. It fails on the base by assertion (the chamber request has no referrer).
2. **`web` also listed.** With `["web", "oneTimeAnalyticsReferrer"]` both arms still carry the referrer and agree (the 071-71 control, unchanged).
3. **Not listed, not collected.** With `["web"]` or `["device"]` alone neither arm carries the one-time referrer.
4. **Narrow.** With `oneTimeAnalyticsReferrer` alone, only the referrer crosses on top of the four host-identity fields. The URL, path, search, hash and title still do not (shim values and main-thread channel).
5. **Acceptance.** SR-30.6 is accepted by AC1, with an independent review (`docs/delivery/acceptance-review-071-102.md`); `071-102` is an evidence slice in `test/helpers/acceptance-map-check.js`. The count goes from 79 to 80 of 304 (80 of 199 in scope, 119 open, 105 de-scoped).
6. **Guarded run.** `rig/offline-replay-run.mjs` with `AIRLOCK_REAL_CHROMIUM=1`, `AIRLOCK_OFFLINE=1` and the pinned bundle copy, as the last non-docs commit; run record `run-record-071-102.md`, 0 outbound, failure set identical by id to the base's 103.
7. **Review and done flip.** The coordinator records `Jig-Review` and the done flip.

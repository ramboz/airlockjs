---
status: DRAFT
dependencies: [072-01, 072-02, 072-03, 072-04]
last_verified:
---

## Slice 072-05 — Grant-bound live run and cleanup

**Goal:** One live run of the demo shows both arms of the hero A/B and the XT block, with the right hits leaving the browser, then everything is cleaned up.

**Unblocked (2026-12-18).** The owner did the Adobe-side setup in a development sandbox: a datastream with Target and Analytics, a dev report suite, a form-based hero A/B on mbox `demo-hero` and a form-based XT on mbox `demo-xt-offer` whose audience matches `?audience=vip`. Real IDs live only in the owner's env file outside the repo. The owner approved the XT reserved placement ("XT: yes add it") and one live run ("live run: ok"). The run waits for the reviewed [live-run plan](slice-05-live-run-plan.md) to be routed through the vendor-adobe single writer. The V19 grant stays spent; this is a new, narrow one.

**A4T is skipped (owner decision, 2026-12-18: "ok, let's skip it then").** The tenant isn't provisioned for Analytics for Target: Target's Administration > Reporting offers only Adobe Target. So the run proves that Analytics hits are emitted and that Target decides and receives display notifications on its own. A4T stays in the [reporting follow-up](../../releases/adobe-reporting-follow-up.md).

**Code in this slice.** Real form-based Target delivers the XT as `html-content-item` under its named scope, not as `dom-actions`, and Airlock renders html content only on a reserved scope. So the demo reserves `main .offer` for `demo-xt-offer` next to the hero. A recorded-shape fixture covers that path offline. The live harness is `probes/eds-target-live-072.mjs`.

**Acceptance Criteria:**

1. Before any live call, the grant text, window and budget are recorded and the run stays inside them.
2. Both hero arms and the XT block (matching and non-matching audience) are captured with HAR and screenshots; each arm shows one display and the expected interact counts; set-consent and interact answer HTTP 200 with an empty `errors[]`, and `/v1/collect` answers 204 No Content (the Edge's normal reply). IDs are redacted from anything committed.
3. Analytics page view and a link click leave the browser correctly; OpTel hits reach `ot.aem.live` for the chosen variant.
4. No `customCode` modification is used; a VEC edit-code activity would silently show control and is out of scope.
5. Cleanup: activities deactivated (an owner or coordinator action), the local server stopped, and the grant closed in the record. Nothing is deployed, so there is no preview to roll back.
6. The record states it proves Analytics hit emission and Target decisioning and display notifications only. Target and Analytics reporting, A4T (not provisioned on this tenant) and report-count parity with stock stay in the [reporting follow-up](../../releases/adobe-reporting-follow-up.md).
7. Offline: the XT offer renders from a recorded-shape `html-content-item` proposition in the reserved `main .offer` box, and a non-matching audience leaves the control offer visible and unclipped.

**Check command:** `AIRLOCK_ALLOY_BUNDLE=<pinned alloy-2.31.1.min.js> AIRLOCK_REAL_CHROMIUM=1 npx vitest run test/adobe-072-*.test.js` (offline), plus the evidence record review by an independent reviewer.

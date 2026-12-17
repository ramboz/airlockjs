---
status: in-progress
frame_review: false
dependencies: [071-70, 071-72]
last_verified: 2026-12-16
---

## Slice 071-115 — orgId namespaces the cookie names, read side (SR-25.4)

**Goal:** Show on both arms, in real Chromium through the ADR-0073 sink, that the configured `orgId` is not in any request URL and that it selects which `kndctr_<org>_…` cookies the client reads (identity, consent, location hint). No product change (Tier A): if the chamber diverges, the row stays open and the question goes to the coordinator.

**Plain summary.** Adobe's client names its cookies after the organisation, for example `kndctr_<orgId>_cluster`. This slice puts cookies for two organisations in the same browser, starts both arms with the second organisation, and checks that both read only the second organisation's cookies and that neither puts an organisation id in a URL. This covers the read side only. The names the client writes after an answer still come from the recorded first organisation, so the row's write half is not claimed.

**Decision record.** Batch-4 approval (owner-decision-c51-batch4-approval.md, sha256 `17c83de54802afe4f370a81cca0ae5dcc684dbb4dc3609ee97a5c75e2e8acbfb`): no Tier A grant and no new recording. The default route is the sink, answered from the committed s1-base and s2-base interact bodies. If the route fails or needs a product change the slice stops and reports blocked; OD-11 (a second-org recording) is not granted.

### Acceptance criteria

1. **No org in the URL.** With `orgId` set to a second organisation, no request URL on either arm contains either organisation id, raw or encoded.
2. **Identity and location hint.** With the first organisation's `cluster` and `identity` cookies set to one value and the second organisation's to another, both arms boot as the second organisation, send the interact request on the second organisation's hint path, and carry only the second organisation's names in `meta.state.entries`.
3. **Foreign cookies ignored.** With only the first organisation's cookies present, both arms send the unhinted path and no state entries.
4. **Consent.** A second-organisation `consent` cookie of `general=out` stops both arms from sending; a first-organisation one does not.
5. **Not claimed.** The write side (names Alloy writes after an answer) is not covered; the acceptance map says so.
6. **Evidence.** The guarded offline run is regenerated as the last non-docs commit; the failure set equals the base by test id; 0 outbound. The counts are updated everywhere they appear.
7. **Fresh review.** The head carries `Jig-Spec: 071-115`; the coordinator records `Jig-Review` and flips the slice to `done`.

### Development note

Tests first (`test/adobe-071-115-org-cookie-names.test.js`): RED, then GREEN.

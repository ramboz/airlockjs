---
status: DRAFT
dependencies: [072-01, 072-02, 072-03, 072-04]
last_verified:
---

## Slice 072-05 — Grant-bound live run and cleanup (BLOCKED)

**Goal:** One live run of the demo shows both arms of the hero A/B and the XT block, with the right hits leaving the browser, then everything is cleaned up.

**BLOCKED on the owner:** (a) a new narrow live grant (scope, window, budget; the V19 grant is spent), and (b) owner Adobe-side setup in a development sandbox: a datastream with Target, Analytics and A4T enabled; an audience-targeted XT on one block (`setHtml`/`setText`-type only); a hero A/B with an A4T source (`setImageSource` or `setHtml`); a dev report suite mapped to the datastream. A publicly reachable EDS preview (`*.aem.page`) or an origin approved for the datastream is also needed. This slice is not started and no IDs enter the repo.

**Acceptance Criteria (when unblocked):**

1. Before any live call, the grant text, window and budget are recorded and the run stays inside them.
2. Both hero arms and the XT block (matching and non-matching audience) are captured with HAR and screenshots; each arm shows one display and the expected interact counts, all HTTP 200. IDs are redacted from anything committed.
3. Analytics page view and a link click leave the browser correctly; OpTel hits reach `ot.aem.live` for the chosen variant.
4. No `customCode` modification is used; a VEC edit-code activity would silently show control and is out of scope.
5. Cleanup: activities deactivated, the preview rolled back, and the grant closed in the record.
6. The record states it proves hit emission only. A4T report-count parity with stock stays in the [reporting follow-up](../../releases/adobe-reporting-follow-up.md).

**Check command:** none until unblocked (evidence record review by an independent reviewer).

---
status: IN_PROGRESS
dependencies: [069-01, 064-32, ADR-0062]
last_verified: 2026-12-01
claimed_by: adobe-notification-defaults
---

## Slice 069-06 — A page-origin notification keeps stock's default personalization query

**Goal:** A page that calls `sendEvent` or `push` with a bare `decisioning.propositionDisplay`, `propositionInteract`, `propositionDismiss` or `propositionTrigger` event and no personalization controls gets what stock gets: the default `__view__` query is sent and the returned propositions and decisions reach `sendEvent` and `onDecisions`. Before this slice the connector forced `defaultPersonalizationEnabled: false` for every notification-shaped event and returned nothing, so the differential in `test/adobe-069-01-handle-results-chromium.test.js` listed it as a retained difference. This is a new follow-up. It does not reopen 064-32, 069-01 or Bug008.

**Definition of Ready:**
- ✅ 064-32 (query-bearing notifications) and 069-01 (handle results) are DONE and unchanged.
- ✅ ADR-0062 applies: stock-default parity, with its consent hold and credential denylist exceptions untouched.

**Definition of Done:**
- The three independent reviews run by the parent are saved in `reviews/`. No self-authored verdict here.
- The worker-local lane passes: `npm test -- test/alloy-connector.test.js test/adobe-notification-delivery.test.js test/adobe-069-01-handle-results.test.js`.
- Exact-head real-Chromium proof of the updated differential: **NOT RUN**.

**Acceptance Criteria:**

1. A page-origin Display, Interact, Dismiss or Trigger event with no personalization controls leaves the default personalization query on, sends no boot scopes, and returns its propositions and decisions to `sendEvent` and `onDecisions`. An explicit `defaultPersonalizationEnabled: false` from the page is kept and returns empty results. Tests: "a page-origin query-less notification ..." in `test/alloy-connector.test.js` and `test/adobe-notification-delivery.test.js`.
2. The notifications the host builds itself (redirect display, `notifyDisplayed`, link-click interact) keep the old no-query, no-render semantics, are sent once and do not notify recursively. The host marks them by descriptor identity and adds a private `internalNotification` param for the chamber. A page-supplied `internalNotification` is stripped on `sendEvent` and `push`, so a page cannot pose as the host. Tests: "a page cannot mark its own event as internal ..." and "keeps the host's own redirect display notification internal ...".
3. Query-bearing notifications and ordinary events are unchanged. The consent hold, the endpoint ceiling, the SDK bytes and the callbacks stay as they were. No `core/` change, no new config or public capability.

**Evidence limits:**
- The tests use the production adapter with a fake chamber and SYNTHETIC answers. They show the producer to connector to result path, not SDK or wire parity.
- A hermetic test now clicks a decorated element through the real link-click listener and checks the interact is marked internal, sent once, with no query. It uses a stub element, not a real DOM, and the merged link-plus-interact click is not covered separately.
- The compliance review (needs-changes, `reviews/slice-06-compliance.md`) found the first browser differential compared different `renderDecisions` defaults. Both arms now pass `renderDecisions: true` and compare the complete result. That run is still **NOT RUN**, and AC1's stock query and result parity stays unproven until it runs at the exact head (parent plans it through CI).
- A caller that feeds the connector directly (not through the EDS adapter) no longer gets notification treatment without the hint. The EDS adapter is the only producer I found.
- `rig/adobe-compat-rows.mjs` (346-351) and `docs/releases/adobe-compatibility-report.md` (195-205) still carry the old residual. I did not regenerate them, and no closed-parity claim is made. The measured-source performance identity is historical and was not rebound.

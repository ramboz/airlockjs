---
status: FRAME
frame_review: false
dependencies: [071-25, 071-29]
last_verified: 2026-12-10
---

## Slice 071-34 — pin the connector's `viewCacheCold` → `defaultPersonalizationEnabled:true` override (071-25 leftover; test-gap only)

**Goal:** (Status: FRAME; base `323cc83a3bb01b6b54ab412ea5327160cc6c9614` on `vendor-adobe`.) Add tests that pin already-correct behavior at `connectors/alloy/connector.js:461`. No behavior change, no divergence claimed. It is picked because the screen (`queue-screen-071-34.md`) found no real stock divergence reachable offline.

### Stock evidence (carried, pinned alloy a175b806; not re-verified here)

071-25 records that stock's view cache is initialized by a first query even when it fails (`createViewCacheManager.js:50-52`), so a later plain event sends no default `__view__` query; the host mirror therefore marks such an event `viewCacheCold` and the connector forces `defaultPersonalizationEnabled:true` so the default query is sent. The host's mark is pinned (`test/adobe-071-25-failed-query-cache-warmth.test.js:160-269`); the connector's reaction is not.

### Current behavior (airlock)

`connectors/alloy/connector.js:461`: if `params.viewCacheCold === true`, the call is not a notification, and the call's own `personalization.defaultPersonalizationEnabled` is undefined, the options passed to Alloy get `defaultPersonalizationEnabled:true`. An explicit per-call value (true or false) wins; a notification is untouched.

### Guards (all green at base — a pin cannot fail at base by design)

- **G34-a** cold mark and no per-call flag → Alloy options carry `personalization.defaultPersonalizationEnabled === true` (other personalization keys preserved).
- **G34-b** cold mark and explicit `defaultPersonalizationEnabled:false` → stays `false`.
- **G34-c** cold mark on a notification (`type: decisioning.propositionDisplay` path, `calledNotification`) → no override.
- **G34-d** no cold mark (or `viewCacheWarm`) → no override (flag absent).

### RED plan

The RED-must-fail-at-base rule does not apply: this is a test-only pin of correct code. To prove the guards bite, mutate `connector.js:461` (drop the override) and show G34-a fails; record the count in the Result. No `adapters/` or `connectors/` file is changed.

### Test plan

New `test/adobe-071-34-view-cache-cold-pin.test.js` at the connector level, reusing the harness of `test/alloy-connector.test.js:518` (fake Alloy that records options). Hermetic: no network, no browser, no real SDK.

### Residuals and holds

HOLD items are unchanged (R-G, R-D(b), R-E, configured-boot beyond 071-28, R-A result shape, 071-27 `renderAttempted`). Other 071-25 leftovers (`personalizationConfigured=false`, no-`onDecisions`, display-only running entry, non-string body guard) stay open as separate test gaps. 304 required / 0 accepted unchanged; no acceptance credit; no live, b4, browser or real-SDK claim. No DONE slice doc (071-11 to 071-33) is edited.

---
status: DONE
frame_review: true
dependencies: [071-25, 071-29]
last_verified: 2026-12-10
---

## Slice 071-34 — pin the connector's `viewCacheCold` → `defaultPersonalizationEnabled:true` override (071-25 leftover; test-gap only)

**Goal:** (Status: DONE; frame v2 PASS; base `323cc83a3bb01b6b54ab412ea5327160cc6c9614` on `vendor-adobe`.) Add tests that pin already-correct behavior at `connectors/alloy/connector.js:461`. No behavior change, no divergence claimed. It is picked because the screen (`queue-screen-071-34.md`) found no real stock divergence reachable offline.

### Stock evidence (carried, pinned alloy a175b806; not re-verified here)

071-25 records that stock's view cache is initialized by a first query even when it fails (`createViewCacheManager.js:50-52`), so a later plain event sends no default `__view__` query; the host mirror therefore marks such an event `viewCacheCold` and the connector forces `defaultPersonalizationEnabled:true` so the default query is sent. The host's mark is pinned (`test/adobe-071-25-failed-query-cache-warmth.test.js:160-269`); the connector's reaction is not.

### Current behavior (airlock)

`connectors/alloy/connector.js:461`: if `params.viewCacheCold === true`, the call is not a notification, and the call's own `personalization.defaultPersonalizationEnabled` is undefined, the options passed to Alloy get `defaultPersonalizationEnabled:true`. An explicit per-call value (true or false) wins; a notification is untouched.

### Guards (all green at base — a pin cannot fail at base by design)

Each case uses a fresh connector (`viewCacheWarm` sets `scopesSent` in closure state, `connector.js:443`).

- **G34-a** cold mark and no per-call flag → Alloy options carry `personalization.defaultPersonalizationEnabled === true` (other personalization keys preserved). Variant **G34-a2**: boot `decisionScopes` without `__view__` still sends `true` (`:473` merges as `{false, ...callPzn}`, so the forced `true` wins).
- **G34-b** cold mark and explicit `defaultPersonalizationEnabled:false` → stays `false`.
- **G34-c** cold mark on a *query-carrying* `decisioning.propositionDisplay` (carries `decisionScopes` or `surfaces`; the input has no `defaultPersonalizationEnabled` key at all, since an explicit `false` would pass through at `:517`) → `personalization` has `sendDisplayEvent:false` and **no** `defaultPersonalizationEnabled` key. A pure display goes through the notification branch (`:420-423`, which hard-sets `false`) and never reaches `:461`, so it cannot catch a change there; the query-carrying form can.
- **G34-d** no cold mark → no override; assert `defaultPersonalizationEnabled !== true` (or use a config with no `decisionScopes`, since boot scopes lacking `__view__` make `:473` add `false`). `viewCacheWarm` is a separate case on a fresh connector.

### RED plan (mutation check instead of RED)

The RED-must-fail-at-base rule does not apply: this is a test-only pin of correct code. To prove the guards bite, apply four mutations to `connectors/alloy/connector.js:461`, run the new test, and record the fail counts in the Result:

| Mutation | Must fail |
|---|---|
| M1: remove the line | G34-a (and G34-a2) |
| M2: drop `!calledNotification` | G34-c |
| M3: drop the `!(callPzn && callPzn.defaultPersonalizationEnabled !== undefined)` clause | G34-b |
| M4: drop `params.viewCacheCold === true` | G34-d |

The mutations are reverted before commit; no `adapters/` or `connectors/` file is changed.

### Test plan

New `test/adobe-071-34-view-cache-cold-pin.test.js` at the connector level, modeled on the harness in `test/alloy-connector.test.js:458` but defining its own `fakeAlloy`/`send` helpers (fake Alloy that records options). Cases send a `page_view` with no `eventType` (or a DISPLAY event), not a `propositionFetch`. Hermetic: no network, no browser, no real SDK.

### Residuals and holds

HOLD items are unchanged (R-G, R-D(b), R-E, configured-boot beyond 071-28, R-A result shape, 071-27 `renderAttempted`). Other 071-25 leftovers (`personalizationConfigured=false`, no-`onDecisions`, display-only running entry, non-string body guard) stay open as separate test gaps. 304 required / 0 accepted unchanged; no acceptance credit; no live, b4, browser or real-SDK claim. No DONE slice doc (071-11 to 071-33) is edited.

## Result

`test/adobe-071-34-view-cache-cold-pin.test.js` (5 tests: G34-a, a2, b, c, d) passes at base; no `adapters/` or `connectors/` file changed. Mutation evidence at `connectors/alloy/connector.js:461` (each reverted, none committed):

| Mutation | Fails |
|---|---|
| M1 remove the line | 2 (G34-a, G34-a2) |
| M2 drop `!calledNotification` | 1 (G34-c) |
| M3 drop the explicit-value clause | 1 (G34-b) |
| M4 drop `params.viewCacheCold === true` | 1 (G34-d) |

304 required / 0 accepted unchanged; no acceptance credit.

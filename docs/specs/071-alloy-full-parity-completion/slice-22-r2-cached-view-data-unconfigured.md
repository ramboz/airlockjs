---
status: DONE
frame_review: true
dependencies: [071-20, 071-21]
last_verified: 2026-12-10
---

## Slice 071-22 — R2 residual: a warm view-named event returns the cached view as data on an unconfigured boot (C11)

**Goal:** (Status: DONE; published to `vendor-adobe` by the guarded fast-forward that carries this commit; base `7a41ad2ce611b0c8a94ebbb411e89f066ca55008`; RED `c0d6a714be9c74c849f3bde34448d8a6079bf94d`, FIX `e9f4b8d2b6f8ce633580a02d40f3541f9ee80cff`, recon `47800fe2`, docs-fix `946428bb`.) On an analytics-only Alloy boot (no `placements`, no `reservedPlacements`, no `onDecisions`), a later `sendEvent` that names a view and omits `renderDecisions` or passes `false` returns the cached view's propositions as data, as stock does.

**Plain summary.** After a fetch cached a view, the next view-named event on an unconfigured boot returned no propositions, while stock returns the cached view without a new query. The cause was a single forced `warm: false` on that path. The fix passes the real cache state through and keeps rendering off. Host-only (`adapters/eds/index.js`); no new capability, egress or ADR.

## Stock behavior (pinned alloy a175b806, `packages/core/src/components/Personalization/`)

- `createViewChangeHandler.js:46-49`: with `renderDecisions` false the non-render branch calls `processPropositions([], propositions)` for the cached view.
- `handlers/createProcessPropositions.js:196-202`: the `nonRenderPropositions` loop returns them via `addToReturnValues(..., false)`.
- `handlers/injectCreateProposition.js:99-116`: such items are returned in `propositions` as `{...payload, items, renderAttempted: false}` and also pushed into `decisions`.
- `createFetchDataHandler.js:132-140`: the cold-fetch non-render branch returns the fetched view the same way.
- `createViewCacheManager.js:48-51`: the cache is marked initialized at request creation (pre-existing, see residuals).
- `createPersonalizationDetails.js:120-129`: scopes or surfaces on the call make `shouldFetchData` true, so the cache is not used.

## Root cause and fix

- Root cause (`adapters/eds/index.js` `runEntryBody`, :2416-2422 at base): the unconfigured branch forced `warm:false` for every non-explicit event, so `sendResult` (:2381, `ctx.warm && ctx.viewName && !ctx.render`) never appended the cached view. The chamber hint already used the real `warm` (`withCacheHint`), so no query was ever sent; only the result was wrong.
- Fix: pass the real `warm` to `eventContext` and keep `render: false` for non-explicit events. Explicit `renderDecisions:true`, configured boots and every other `ctx.warm` reader (all also require `ctx.render`) are unchanged. An event that carries decision scopes or surfaces is never warm (`carriesPersonalizationQuery`), matching stock `shouldFetchData`.

## Tests (`test/adobe-071-22-cached-view-data-unconfigured.test.js`; synthetic answers, no capture, no acceptance credit)

RED at base (4 behavioral `AssertionError: expected [] to deeply equal [["v-home", false]]`, all green after FIX): R22-1 omitted (boot `renderDecisions:false`), R22-2 per-call `false`, R22-3 boot-level `renderDecisions:true` with the flag omitted, R22-4 another view also cached. Guards green both ways: G-b cold fetch returns `v-home` once as data, no render, no display; G-c cache initialized but the view uncached returns nothing; G-d a warm event carrying `decisionScopes` does not append the cached view; G-e a configured boot already returns the cached view as data.

## Supersedes 071-21 U6

071-21 U6 pinned the old behavior ("R2, still open"; an omitted view event returns `[]`). Stock returns the cached view as data (`createViewChangeHandler.js:46-49`), so the pin is superseded by R22-1. U6 was removed from `test/adobe-071-21-per-call-render-unconfigured.test.js` with a pointer comment. The 071-21 slice doc is DONE and frozen and is not edited; its R2 residual is addressed here.

## Validation

- 071-22, 071-21 and 071-20 test files: 42 of 42 pass.
- SDK-free suite (`--exclude '**/*{adobe-b[0-9],chromium,browser,live,real-sdk}*'`): 3903 pass / 2 fail / 42 skip, identical to the baseline at `60448f93`. The failures are `test/adobe-compat-report.test.js` (two tests, baseline) plus a `test/dom-chamber-host-prism.test.js` load error specific to the worktree.
- eslint clean; `node build.mjs` succeeds. Product diff: `adapters/eds/index.js` only (3 insertions, 2 deletions).
- Final-source Opus review: PASS.

## Residuals (left open)

- 069-01 bare `{viewName}` `applyPropositions` widening stays OPEN (difference, not resolved).
- Configured boots default to rendering from the boot option (`opts.renderDecisions !== false`) where stock's default is false; pre-existing, not changed.
- Failed first fetch: stock marks the cache initialized at request creation and the query decision lives in the worker, so an unconfigured boot sends no personalization query on a later view event; Airlock matches (its main thread is only cold because nothing is stored from a failed response, `:1974`); only declared-scope boots re-query.
- `web://…#fragment` view scopes stay data; `sendDisplayEvent:false` still sends the display on rendered calls; the configured-boot redirect pick admits any scope (next candidate).
- No live or real-SDK claim. 304 required / 0 accepted unchanged; consent `{}` edge Q2 held; no capability, egress or allowlist change.

## Review history

- Frame v1 CHANGES, v2 CHANGES (wording), v3 accepted; RED witnessed; final-source Opus review PASS. Recon review PASS (after RC1 fold).

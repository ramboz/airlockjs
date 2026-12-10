---
status: DONE
frame_review: true
dependencies: [071-24]
last_verified: 2026-12-10
---

## Slice 071-25 — SR-41.7: a failed first personalization query still starts the cache, so a later plain call is not marked cold (C14)

**Goal:** (Status: DONE; published to `vendor-adobe` by the guarded fast-forward that carries this commit; base `9005e8aadbf71c331cae2a7fc99cc60af33cc433`, where 071-24 is published; RED `bed7d038`/`f60c4cd8`/`9cda29ef`, FIX `07c4d419`.) After a first `sendEvent` whose personalization request reaches the chamber while that call is the running page event and then fails, a later plain `sendEvent` (called before a later `applyResponse`) is no longer given the `viewCacheCold` hint. By reading `connectors/alloy/connector.js:451` (unchanged, not pinned by a test), the connector then does not force `defaultPersonalizationEnabled:true`, so no extra `__view__` query is expected. This supersedes residual R-C (SR-41.7) of slice 071-24 (that DONE doc is untouched).

**Plain summary.** Stock Alloy marks its view cache as started before the request goes out, so a failed query still counts. Airlock's host only counted answers that came back, so after a failed query plus a later apply it told the connector the cache was cold and the connector added a default `__view__` query that stock does not send. The adapter now watches the chamber's own request (read-only) and, if an earlier call's personalization request reached the chamber while that call ran, stops marking later calls cold. Main trade-off: it only removes the cold hint; it never claims the cache is warm, and the claim stops at the `event` messages posted to the worker.

## Stock vs airlock (pinned alloy a175b806, `packages/core/src/`; airlock cites at `4b016416`, unchanged at HEAD)

- Stock starts the cache for any call whose request asks for personalization: `components/Personalization/createComponent.js:81-85` (`shouldFetchData` then `createCacheUpdate`), flag written at `components/Personalization/createViewCacheManager.js:51` before the request; a failure cancels the update and keeps the flag (`:57-63`, `:80-82`, `:92-94`). `shouldFetchData` is `components/Personalization/createPersonalizationDetails.js:120-126` (scopes, surfaces, or the default query on a cold cache, `:130-135`). Authoring mode (`createComponent.js:58-64`) sends `query.personalization.enabled:false` and never starts the cache.
- Airlock before: warmth counts only fetched responses (`adapters/eds/personalization-render.js:62-63, :71, :78`; `markInitialized` has no callers; a failed fetch stores nothing), an apply issued after the call makes it cold (`adapters/eds/index.js:2408` `cacheColdFor`, `appliedAfterCall`), and the connector forces `defaultPersonalizationEnabled:true` on `viewCacheCold` (`connectors/alloy/connector.js:451`).
- Airlock after: `onChamberRequest` (`adapters/eds/index.js:2413`) is called from the existing worker listener `onConsentOutcome` (`:2634`, registered `:2644`, removed `:2808`); it reads the chamber's `intercepted-fetch` body (posted at `connectors/alloy/alloy-chamber.worker.js:302` beacon, `:379` fetch), and a request with an object `events[].query.personalization` whose `enabled !== false`, seen while a page event runs (`runningCall`, `:2412, :2421-2426`), sets `cacheStartedByCall` (`:2411`). `cacheColdFor` (`:2408`) adds `!cacheStartedByCall`. `cacheWarmFor` (`:2405`) is unchanged.

## Tests (`test/adobe-071-25-failed-query-cache-warmth.test.js`; fake Worker, public `bootAlloy` handle, asserting the `event` messages posted to the worker; no helper or import proxies)

- RED at base (behavioural AssertionErrors; green after FIX): R25-1 plain call after a failed query is not cold and not warm; R25-2 every plain call between the query and the apply; R25-3 a plain first call (stock's implicit default query) whose request fails; R25-4 an HTTP 500 counts like a network failure.
- Guards green both ways: G25-a (064-32) no earlier query, apply after the call: cold; G25-b an unanswered apply still makes the call cold; G25-c a successful first query: warm, not cold; G25-d a query called after the plain call does not count; G25-e a call stock rejects in validation (string `decisionScopes`) sends no request and does not count; G25-f authoring mode (`enabled:false`) does not count.
- Guards added at reconciliation (green at `07c4d419`, test-only): G25-g a non-JSON body, G25-h a body without an `events` array, G25-i a personalization request seen while no page event runs is ignored, G25-j a query in the second event of a request counts.
- AC5 of `test/adobe-apply-response-queue.test.js`: p0 now carries `personalization:{defaultPersonalizationEnabled:false}`. The old pin had p0 plain, which in stock starts the cache; it was not stock-faithful. The expectation (p1 is cold) is unchanged. Test change only; no DONE doc edited. No other test pinned cold `true`.

## Claim boundary

The claim ends at the chamber boundary: the hints on the `event` messages the adapter posts to the worker. Not claimed: any real-SDK, b4, browser or live behaviour. No acceptance credit. Core, seal, egress, capability and `cacheViewPropositions` are untouched.

## Deviation log

- Frame v1 to v2 (review RC1-RC4): the fix condition mirrors stock's gate (any call that would fetch), not `carriesPersonalizationQuery`; R25-3, R25-4, G25-d, G25-e added; the REDs also assert `viewCacheWarm` is not true; AC5 corrected as above.
- Frame v2 to v3 (re-review F1-F6): added authoring guard G25-f and a true HTTP-error stub; the observer is adapter-only and read-only; the decision is taken when the later call runs (`runningCall`), not at enqueue.
- Deviation from F1: the observer lives inside the existing `onConsentOutcome` listener rather than a second `addEventListener`, because `test/adobe-069-01-handle-results.test.js:277-288` pins the listener count at dispose. A comment says so.
- Deviation from F3: a host-level boolean instead of a per-entry sequence; the pump is serial, so only one non-display entry runs at a time and the two are equivalent here.
- Final review: N1 comment fold and N3 (i)-(iii) as G25-g..j in this reconciliation; N2, N3 (iv), N4, N5 and N6 are carried as residuals.

## Residuals (left open)

- Stock starts the cache but airlock stays cold (conservative): consent held or out (no request is posted), `onBeforeEventSend` returns false or throws (`core/createEventManager.js:73-97`), a failed `applyResponse` (`:107-139`); a consent-ring drop (`adapters/eds/index.js:2542-2555`) never reaches the chamber.
- A forged chamber body can only suppress a cold hint; it can never grant warmth.
- One extra `JSON.parse` of each request body on the main thread while a page event runs (perf note; the core already parses the same bodies). Optional skips: stop once the flag is set, skip bodies without `"personalization"`.
- No connector-level pin of the `connectors/alloy/connector.js:451` mapping; the `personalizationConfigured=false` and no-`onDecisions` variants are untested; a personalization request seen while only a display entry runs is not driven by a test (G25-i covers no running entry only); a non-string body is guarded in code but not driven by a test; configured scopes re-sent after a failure (frame N5).
- Test header `test/adobe-071-25-failed-query-cache-warmth.test.js:4` cites `createViewCacheManager.js:50-52` / `:58-63` (stock `:51` / `:57-63`), and `test/adobe-069-01-handle-results.test.js:277-288` should end at :287; both comment-only, left to avoid a test edit, fix at the next test touch (recon N3/N6).
- Carried from 071-24: R-A `includeRenderedPropositions`; R-B SR-08.3 `evaluateRulesets`; R-D notification branch (`connectors/alloy/connector.js:419-423`); 069-01 bare `{viewName}` widening stays OPEN; configured boots default render from the boot option; `web://…#fragment` view scopes stay data; `sendDisplayEvent:false` still displays.
- Queued ordinary corrections: redirect N2/N3/N4, other-view propositions in the fetch result where stock only caches them, configured-boot default render, 069-01 bare `{viewName}`.
- Scout was degraded (see below; the final-review N4 re-run is deferred until `graph_repair_pending` clears); callers and affected tests were found by grep (UNINDEXED).
- No live, b4, browser or real-SDK claim. 304 required / 0 accepted unchanged; consent `{}` edge Q2 held; no capability, egress, ADR-allowlist, download, deployment or infrastructure change.

## Scout

`keyword_search` worked (freshness pending, "not verified current"); the chamber worker path was not indexed, so `alloy-chamber.worker.js:302/:379` were read directly. `find_references` on `cacheColdFor` returned "No definition found" (graph degraded, `graph_repair_pending`). Unknown impact: no graph-based caller, impact or affected-test signal; those areas are unknown, not negative.

## Validation

- Focused at HEAD (product = `07c4d419` plus comments): 071-25 file 14/14; with apply-response-queue and 069-01-handle-results 82/82. The wider 071-1x/2x and 064-2x/3x set was green at `07c4d419` (10 tests in the 071-25 file then).
- SDK-free suite at `07c4d419`: 3934 pass / 2 fail / 42 skip (baseline 3924 plus 10 new); failures are the baseline `test/adobe-compat-report.test.js` (two tests) plus the worktree `test/dom-chamber-host-prism.test.js` load error. eslint clean; `node build.mjs` succeeds. The command was `AIRLOCK_REAL_CHROMIUM= npx vitest run --exclude '**/node_modules/**' --exclude '**/*{adobe-b[0-9],chromium,browser,live,real-sdk}*'`. Counts are environment-dependent. The final-source reviewer's run (3984 pass / 2 fail / 241 skip; command not recorded) had a different skip count and the same two failure identities, and that reviewer ran no baseline at `9005e8aa`. With the filtered command above, the coordinator measured 3924 pass / 2 fail / 42 skip at `9005e8aa` and 3938 pass / 2 fail / 42 skip at `5b713c85` (baseline plus the 14 tests in the 071-25 file). Both runs have the same two failures (`test/adobe-compat-report.test.js` "accepts a complete record and the committed one" and "resolves the measured source identity of a record with one git spawn") plus the `dom-chamber-host-prism` load error. These are the receipt numbers (final review N6, closed).
- Product diff: `adapters/eds/index.js` only.

## Review history

Frame v1 CHANGES (RC1-RC4), v2 PASS with conditions (F1-F6), RED witnessed (`9cda29ef`), FIX witnessed (`07c4d419`, 29/29), final-source Opus review PASS (no RC; N1 and N3 (i)-(iii) folded, the rest carried; see Deviation log). Reconciliation review CHANGES (D1-D4) folded at `e32eb22a`; re-review D1 (baseline wording) folded at `3a009371`; a second docs re-review found the gap-register SR-41.7 row still saying IN_PROGRESS after the DONE commit `d96cb312`, folded in the next docs commit; reconciliation PASS.

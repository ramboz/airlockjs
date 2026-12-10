---
status: DONE
frame_review: true
dependencies: [071-21, 071-23]
last_verified: 2026-12-10
---

## Slice 071-24 — SR-41.5: per-call `personalization.decisionContext` reaches the chamber's Alloy (C13)

**Goal:** (Status: DONE; published to `vendor-adobe` by the guarded fast-forward that carries this commit; base `91e864576983b2641e724dee284ef6c9c8313f49`, which is where 071-23 is published; RED `2a54ef8f`, RED+R24-6 `6f4a07ee`, FIX `43490c9d`.) A page's per-call `sendEvent({ personalization: { decisionContext } })` is handed to the chamber's real Alloy `sendEvent` instead of being dropped by the connector's allow-list (outside the pure-notification branch, R-D).

**Plain summary.** Airlock's Alloy connector copied only a few per-call `personalization` fields, so `decisionContext` never reached Alloy. Stock uses it to evaluate rulesets in the browser, over the default edge context, and not in the Edge request. Outside the pure-notification branch (R-D), the fix forwards it whenever it is not `undefined`, so real Alloy sees it and validates it. Main trade-off: the claim stops at the options handed to Alloy's `sendEvent`; real-SDK rule evaluation is not claimed.

## Stock behavior (pinned alloy a175b806, `packages/core/src/`)

- `components/DataCollector/validateUserEventOptions.js:41-48`: `personalization.decisionContext` is `objectOf({})`; `:45` `includeRenderedPropositions`. `objectOf` is wrapped in `nullSafeChain` (`utils/validation/index.js:216-220`, null short-circuit described `:55-68`): null and undefined are accepted, a non-nil non-object is rejected (`utils/validation/createObjectOfValidator.js:18`, `utils/isObject.js`). `applyResponse` takes it too (`components/DataCollector/validateApplyResponse.js:35`).
- Not in the Edge request. `components/RulesEngine/index.js:98-113` merges it over the default edge/request context (caller keys win); `components/RulesEngine/createOnResponseHandler.js:24-27` builds the evaluation context from the event content plus it; `:35-39` only events with a query are evaluated.
- Gap-register SR-41.5 now cites those two sites (it cited `Personalization/createComponent.js`).

## Root cause and fix

- Root cause: `perCallPersonalization` (`connectors/alloy/connector.js:503-513` at HEAD) is an allow-list written for query fields (064-21/064-32); `decisionContext` was never added.
- Fix (`43490c9d`): `if (pzn.decisionContext !== undefined) out.decisionContext = pzn.decisionContext;` plus the doc comment. null and non-objects go to Alloy as given and its own validation decides (outside the notification branch, see R-D). No host, capability, egress, serializer or network change. Not a `carriesPersonalizationQuery` input, as stock `shouldFetchData` does not read it (`components/Personalization/createPersonalizationDetails.js:120-126`), so warm/cold hints are unchanged.

## Tests (`test/adobe-071-24-decision-context.test.js`; connector-level, no helper or import proxies)

Every assertion goes through the real `createAlloyConnector(...).handle` into a fake Alloy and checks the `sendEvent` options.
- RED at base (6 behavioural failures; green after FIX): R24-1 decisionContext alone; R24-2 beside `sendDisplayEvent`/`surfaces`/top-level scopes; R24-3 first event with boot scopes keeps it beside the suppression flag; R24-4 non-object forwarded as given; R24-5 a display event with `{decisionContext, surfaces}` is a query and yields `{surfaces, decisionContext, sendDisplayEvent:false}` with no scopes key (mirrors `test/alloy-connector.test.js:488-494`); R24-6 `null` forwarded as given (pins `!== undefined`).
- Guards green both ways: G24-a absent/undefined adds no key; G24-b existing per-call fields unchanged; G24-c a pure notification with a valid value on a warm cache keeps exactly the notification options; G24-e callbacks and unknown keys still dropped; G24-f a second event after the boot scopes carries only its own options.

## Validation

- Focused 071-24 plus `test/alloy-connector.test.js`: 57 of 57 pass.
- SDK-free suite (`--exclude '**/*{adobe-b[0-9],chromium,browser,live,real-sdk}*'`): 3924 pass / 2 fail / 42 skip (baseline 3913 plus the 11 new tests); failures are the baseline `test/adobe-compat-report.test.js` (two tests) plus the worktree `test/dom-chamber-host-prism.test.js` load error. eslint clean; `node build.mjs` succeeds.
- Product diff: `connectors/alloy/connector.js` only (one code line plus the comment).

## Claim boundary

The claim ends at the chamber boundary: the options handed to the real Alloy `sendEvent`. Real-SDK rule evaluation is not claimed. Future evidence only: a b4-lane `sendEvent` with a ruleset item gated on a `decisionContext` key, mirroring `test/adobe-b4-personalization.test.js:1359` (b4 untouched). No acceptance credit.

## Deviation log

- Frame v1-v3 to v4 (review RC4): the guard G24-d (a direct `carriesPersonalizationQuery` call, a helper proxy) and its import were removed; connector-level R24-5 was added in its place. No static, import or helper proxies remain.
- Frame v5 (review N1): R24-6 added so a `!= null` fix would fail. Frame v5 (N2): cites corrected (`createObjectOfValidator.js:18`, test line numbers).
- Frame v6: the null claim was wrong. v5 said stock rejects null; stock accepts it through `nullSafeChain`. R24-6 and the forwarding rule were unchanged.
- Frame v7 (final review F1/N2/N5): residual R-D recorded; G24-c retitled to "valid decisionContext, warm cache"; the connector comment gained the `components/` path prefix and the notification-branch caveat; one clause added to R-C (N5).
- Reconciliation: 071-23's live summaries now say published at `91e864576983b2641e724dee284ef6c9c8313f49` (slice doc 071-23 itself is DONE and untouched).

## Residuals (left open)

- R-A `includeRenderedPropositions`: needs host-side rendered-proposition meta in the xdm (the main-thread renderer owns the list); still dropped.
- R-B SR-08.3 `evaluateRulesets` `decisionContext` (command path; `evaluateRulesets` is not in the host command list, `connectors/alloy/host-commands.js:6`; `applyResponse` forwards its options intact, `connectors/alloy/alloy-chamber.worker.js:788-792`).
- R-C SR-41.7 (failed first query): stock sets the view-cache flag before the request, so a later plain-data event does not query; airlock's mirror flag stays false (`adapters/eds/personalization-render.js:63`, `markInitialized` has no callers), so the host marks the later call cold (`adapters/eds/index.js:2405-2435, 2513-2515`) and the connector forces `defaultPersonalizationEnabled:true` (`connectors/alloy/connector.js:451`), an extra `__view__` query stock does not send. With a `decisionContext` the extra query would also evaluate rules with it (N5). Fix direction: count issued queries, failed ones included, toward warmth. Next candidate, not fixed here.
- R-D (064-20 notification branch, predates this slice, not widened): a pure notification replaces the page's whole `personalization` (`connectors/alloy/connector.js:419-423`). (a) Stock rejects the whole `sendEvent` for an invalid `decisionContext` on any event type (`validateUserEventOptions.js:41-48`, `createObjectOfValidator.js:18`, run from `DataCollector/index.js:22-24`); airlock still sends the notification. So "Alloy's validation rejects it" holds outside the notification branch only. (b) Stock treats a display notification on a cold cache as a default query and evaluates rules with the caller's `decisionContext` (`Personalization/createComponent.js:46-105`, `createPersonalizationDetails.js:120-135`, `RulesEngine/createOnResponseHandler.js:35-39`); airlock forces no query and drops it.
- 069-01 bare `{viewName}` `applyPropositions` widening stays OPEN; configured boots default render from the boot option (stock default false); `web://…#fragment` view scopes stay data; `sendDisplayEvent:false` still displays.
- Host `alloy(...)` shim JSON-clones `personalization` (`adapters/eds/alloy-bridge.js:75,120`; host-wide, not this slice).
- No live, b4, browser or real-SDK claim. 304 required / 0 accepted unchanged; consent `{}` edge Q2 held; no capability, egress, ADR-allowlist, download, deployment or infrastructure change.

## Queued ordinary corrections (from the 071-23 review)

Redirect N2/N3/N4 (a configured named proposition renders dom-actions only without a redirect; a refused page-wide redirect lets a current-view render proceed; a configured named redirect with a reserved box and no html skips the "no renderable html-content-item" warning), other-view propositions in the fetch result where stock only caches them, configured-boot default render from the boot option, and 069-01 bare `{viewName}`.

## Review history

- Frame v1 CHANGES (RC1-RC3), v2/v3 CHANGES (RC4), v4 PASS; RED witnessed (`2a54ef8f`, then `6f4a07ee`); FIX witnessed (`43490c9d`); final-source Opus review CHANGES, docs only (F1), folded in v7 and this document. Reconciliation review PASS after the D1-D3 fold (frame v10 verified).

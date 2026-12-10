---
status: DONE
frame_review: true
dependencies: [071-24]
last_verified: 2026-12-10
---

## Slice 071-26 — a notification-shaped `sendEvent` forwards the page's `personalization.decisionContext`, so an invalid value rejects as in stock (C13)

**Goal:** (Status: DONE; published to `vendor-adobe` by the guarded fast-forward that carries this commit; base `d3bef3e8382d9289c2fb6855be0c72f6b89b16c6`; RED `79ce336a504e73e3a0bfff710dc221468b4a555b`, FIX `fcf5fa8c`.) This takes residual R-D(a) of 071-24. A display, interact, dismiss, trigger or suppressDisplay `sendEvent` now hands the page's `personalization.decisionContext` to the chamber's Alloy, whenever it is not `undefined` and `personalization` is a plain object. Alloy's own validation then rejects an invalid value, as stock does. Without the field the options are byte-identical to before. A valid value adds no query and no wire bytes.

**Plain summary.** Stock Alloy checks `decisionContext` on every `sendEvent`, including a notification. Airlock's connector replaced the page's `personalization` with a fixed notification object, so a bad value was silently accepted. It now passes the value through and lets Alloy decide.

## Stock vs airlock (pinned alloy a175b806, `packages/core/src/`)

- Stock validates every `sendEvent`: `components/DataCollector/index.js:22-24`; `validateUserEventOptions.js:30-59` (`decisionContext: objectOf({})` at `:47`, `.required().noUnknownFields()` at `:56-57`). `objectOf` is null-safe (`utils/validation/index.js:216-222`, `utils.js:19-22`, `:105-115`) and asserts `isObject` (`createObjectOfValidator.js:18`): null and undefined pass, a Date passes, strings, numbers, booleans and arrays reject.
- The rejection is thrown by `core/injectExecuteCommand.js:73-77` through `core/validateCommandOptions.js:22-29`; nothing is sent.
- A valid value on a notification is unused: `components/RulesEngine/index.js:98-113`, and `createOnResponseHandler.js:35-37` returns `{propositions:[]}` without a query. It is not on the wire (`createPersonalizationDetails.js:120-136`).
- Airlock before: `connectors/alloy/connector.js:419-423` set `options.personalization` to the fixed notification object and dropped `decisionContext`. `perCallPersonalization` (`:509-519` after the fix; `:503-513` at base) applies the object gate (`:510`) and forwards `decisionContext !== undefined` (`:517`) on the non-notification branch only.
- Airlock after: the notification branch applies the same object gate and the same `!== undefined` test and adds `decisionContext` as given. No type check on the value.
- Page-visible effect: a page `sendEvent` rejects through `core/connector-host.js:79-88`, `alloy-chamber.worker.js:603-605` and `adapters/eds/index.js:2656-2662`. `push` and `pushCritical` (`:2740`, `:2744`) have no promise, so an invalid value on a pushed notification is silently dropped (CHANGELOG line).

## Tests (`test/adobe-071-26-notification-decision-context.test.js`; real `createAlloyConnector`, fake Alloy applying stock's `isObject` rule, plus one `bootAlloy` fake-Worker guard)

- RED at `79ce336a` (witnessed by the coordinator; AssertionErrors on the property under test): R26-1 string rejected and nothing sent; R26-2 number, boolean and array rejected; R26-3 `null` forwarded; R26-4 valid object forwarded with exactly the notification options and no query keys; R26-5 warm and cold boots forward the same options and add no query (does not widen R-D(b)); R26-6 a Date is forwarded and resolves (connector boundary; see R-G).
- Guards green both ways: G26-a with no value (also `undefined`, and `sendDisplayEvent:true` on the page) every notification type keeps exactly `{defaultPersonalizationEnabled:false, sendDisplayEvent:false}`; G26-b a fetch event with an invalid value still reaches Alloy as given and a notification with `surfaces` still takes the query branch; G26-c through `bootAlloy` the value reaches the chamber `event` message intact and the call resolves empty.
- G24-c in `test/adobe-071-24-decision-context.test.js` is superseded (expected options only): a warm-cache notification with a valid value still adds no query, and the options now carry `decisionContext`. 071-24's R-D(a) is superseded here; no DONE doc is edited.

## Claim boundary

The claim stops at the options the connector hands to Alloy's `sendEvent`. Not claimed: real-SDK rejection, b4, browser or live behaviour. No acceptance credit. Core, seal, egress, capability and allowlists are untouched.

## Re-review notes folded

- Note 1: at the connector boundary the fake validator follows stock `isObject` exactly (null and undefined skipped, a Date accepted); R26-6 pins the Date case there and asserts nothing about the value after validation. The claim does not extend past the host bridge (see R-G).
- Note 4: the FIX copies the `:510` object gate and the `:517` `!== undefined` test (`perCallPersonalization`, `connectors/alloy/connector.js:509-519`) into the notification branch instead of reusing `perCallPersonalization(...)?.decisionContext`, which returns `undefined` when nothing else is set and would risk the G26-a shapes.
- Note 5: byte identity of a valid or absent value rests on "same options in, same request out"; the byte-level 064-20 replay and `adobe-b5-martech` are real-Chromium-only and held.

## Residuals (left open)

- R-G: the stock-shaped `alloy("sendEvent")` bridge JSON-clones `personalization` (`adapters/eds/alloy-bridge.js:75`, `:120`; host-wide, also noted in 071-24 `:56`). On a notification a `Date` `decisionContext` therefore reaches Alloy as a string, so the call now rejects where stock accepts a Date (before this slice the call resolved). `NaN` and `Infinity` become `null` and pass, and functions vanish and pass, while stock rejects all of them. Connector-level parity only; not fixed here (the clone is host-wide).
- R-D(b): a cold display-notification query (stock queries; Airlock sends no query).
- R-E: a grouped click is consumed at enqueue (`adapters/eds/index.js:2516-2519`, `link-click.js:286-289`), while stock consumes it only after validation (`ActivityCollector/index.js:99-105`).
- R-F: a non-boolean `sendDisplayEvent`, `includeRenderedPropositions` or `defaultPersonalizationEnabled` is not forwarded for validation; a non-object `personalization` and unknown top-level options are likewise not checked.
- Retired: "other-view propositions in the fetch result where stock only caches them" is unreachable. The chamber runs stock Alloy with `renderDecisions:false` (`connectors/alloy/connector.js:401`) and forwards only Alloy's result, which already follows stock's current-view-plus-page-wide shape (`createFetchDataHandler.js:67-87`, `:133-146`; `createViewCacheManager.js:22-44`, `:66-78`), so the adapter's `deliverBody` sink never sees other-view propositions from the real SDK.
- Redirect N3 is re-recorded as a narrow selection divergence (`adapters/eds/personalization-render.js:333-336` against stock `createProcessRedirect.js:19-53`). Next candidate: N3 selection-only redirect (071-27); the URL policy is untouched here.
- Configured-boot default render from the boot option stays an owner-decision hold.
- Carried: R-A `includeRenderedPropositions`; R-B SR-08.3 `evaluateRulesets`; 069-01 bare `{viewName}` widening; `web://…#fragment` view scopes; `sendDisplayEvent:false` still displays; redirect N2/N4.
- 304 required / 0 accepted unchanged; consent `{}` edge Q2 held; no live, b4, browser or real-SDK claim; no capability, egress or allowlist change; grants f1b2884e and cba397f7 are not widened.

## Scout

`keyword_search` and `investigate_expand` succeeded (freshness not verified current). Graph, call-graph and affected-test tools were not used: impact is UNKNOWN, not clean. Callers were found by grep.

## Validation

- Focused: the 071-26 file 9/9; with alloy-connector, 071-24 and 071-25 80/80.
- SDK-free suite at `fcf5fa8c` (`AIRLOCK_REAL_CHROMIUM= npx vitest run --exclude '**/node_modules/**' --exclude '**/*{adobe-b[0-9],chromium,browser,live,real-sdk}*'`): 3947 pass / 2 fail / 42 skip (baseline 3938 at `d3bef3e8` plus 9 new). Failure identities match the baseline: the two `test/adobe-compat-report.test.js` tests and the `test/dom-chamber-host-prism.test.js` load error. Counts are environment-dependent.
- eslint clean; `node build.mjs` succeeds; spec_lint reports no contradictions. Product diff: `connectors/alloy/connector.js` only.

## Review history

Frame v1 to v4: three Opus review folds (RC1-RC9), v4 approved. RED `79ce336a` witnessed by the coordinator (R26-1/2 fail with the call resolved, R26-3..6 with `decisionContext` absent, G26 3/3 green). FIX `fcf5fa8c`. Final-source review CHANGES (RC1, the R-G bridge JSON-clone evidence; N1 cites, N2 strict G26-a), folded in `1315d976` and `00c07aef`. Re-review PASS. Next candidates: N3 selection-only redirect (071-27); configured-boot default render remains an owner-decision hold.

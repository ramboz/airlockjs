---
status: done
dependencies: [071-36, 071-47]
last_verified: 2026-12-11
---

## Slice 071-48 — a call the page's `onBeforeEventSend` drops still spends the saved grouped click, as in stock (hold H5)

**Goal:** (Status: done; base `f50a9a688ed1a4db9138e5c492e2f035551a2731` on `vendor-adobe`.) Source: Opus queue screen after 071-46 (`queue-screen-071-46.md`), hold H5; owner decision 3 (R-E grouped click) and slice 071-36 residual 3. Authority: the spec-071 parity bar. Holds H1, H3, H4, H6 are not touched.

**Plain summary.** Stock Alloy recalls the saved grouped link click when a named event starts, before it runs the page's `onBeforeEventSend`. If the hook then returns `false` (or throws), nothing is sent, but the click is already spent. The bridge runs the hook first and returns before anything is queued, so the click stays saved and the next named event carries it. **The direction is the reverse of what the hold's wording suggested** ("still consumes"): at base a hook drop does not consume. Fix: when the bridge drops a named call, it tells the handle, which recalls and discards the saved click.

**Main tradeoff:** one optional method on the main-thread `bootAlloy` handle and one call in the bridge. **No worker protocol change.** The hook, the bridge, the handle and the link collector all run on the main thread; the worker→main contract and ADR-0069's decision (restore the click on a validation verdict) are unchanged. The one ADR-0069 sentence that calls hook drops "unchanged or out of scope" gets a pointer to this slice. `core/`, the worker, the seal, the connector, contracts and allowlists have no diff.

### Stock evidence (two retained local copies, executed in node)

(N) = `probes/alloy-worker/node_modules/@adobe/alloy-core` (1.2.2, in the main checkout; core only, it has no ActivityCollector). (O) = `~/Projects/misc/alloy` (2.21.1). Local copies only; no network, browser or real SDK.

Order in both copies (`src/core/createEventManager.js:57-90`): `lifecycle.onBeforeEvent` (O: ActivityCollector `index.js:85-92`: if `hasPageName(event)` and grouping is on, `recallAndInjectClickedElementProperties` merges the saved link into the event and saves back only `{pageName, pageIDType}`; then `storePageViewProperties` saves the page name) → `consent.awaitConsent()` → `event.finalize(onBeforeEventSend)` (`core/createEvent.js:101-150`, sets `shouldSend = result !== false`) → a `false` result takes the cancellation branch (`createEventManager.js:87-98`, nothing sent). A throw in the hook rejects the command (`:76-86`). `hasPageName` (`utils/hasPageName.js`) reads `event.getContent().xdm.web.webPageDetails.name !== undefined` from the page's own xdm, before the hook runs.

Command run: `node h5.mjs` (a ~25-line scratch script, not committed; the Phase B tests are the reproducible record). Exact imports, with `O=~/Projects/misc/alloy/src` and `N=<main checkout>/probes/alloy-worker/node_modules/@adobe/alloy-core/src`, after stubbing `globalThis.window={location:{href:"https://s/p"}}` and `globalThis.document={getElementById:()=>null}`: from O, `components/ActivityCollector/createClickActivityStorage.js`, `createRecallAndInjectClickedElementProperties.js`, `createStorePageViewProperties.js`, `utils/hasPageName.js`; and, for each root in {N, O}, `${root}/core/createEvent.js`. It does the onBeforeEvent steps by hand (`if (hasPageName(event)) { recall(event); storePageViewProperties(event) }`), then `event.finalize(hook)`. **1.2.2 (N) has no ActivityCollector**, so the N rows only prove the createEvent/finalize order (`shouldSend`, the hook's throw); the click behavior is O's, run on both `createEvent`s. A saved click `{linkName, linkUrl, pageName:"P0", pageIDType:1}`, an event with `setUserXdm({web:{webPageDetails:{name:"N1"}}})`, the recall and store steps, then `finalize(hook)`:

| hook returns | N shouldSend / threw / click merged | O shouldSend / threw / click merged | storage after |
|---|---|---|---|
| `false` | false / no / **yes** | false / no / **yes** | `{"pageName":"N1","pageIDType":1}` (click spent) |
| `undefined` | true / no / yes | true / no / yes | same |
| throws | false / yes / **yes** | false / yes / **yes** | same |

N = O on every row for `shouldSend`/throw. The click is spent whether the hook passes, returns `false` or throws.

Stock validates the options before it builds the event (`injectExecuteCommand.js:61-65`; `components/DataCollector/validateUserEventOptions.js`: `objectOf({...}).required().noUnknownFields()`), so a call that fails validation never reaches `onBeforeEvent` and the click stays saved. Executed against O's validator (`v.mjs`, scratch): REJECT for `{x:1}`, `datasetId:5`, `mergeId:5`, `initializePersonalization:"y"`, `xdm.eventType:5`, `decisionScopes:["a","a"]`, `decisionScopes:[1]`; RESOLVE for `datasetId:null`, `mergeId:null`, `xdm.eventType:null`, nested `personalization:{x:1}`. (`type`, `renderDecisions`, `documentUnloading` and a string `decisionScopes` are rejected by the same `objectOf` types.)

Base probe (`f50a9a68`, executed, scratch test not committed): grouped click saved, `sendEvent({xdm:{web:{webPageDetails:{name:"N1"}}}})` with a hook that returns `false` resolves `{}`, the worker gets no event; the next named call (hook passes) reaches the worker **carrying** the `webInteraction` click. In stock it would not.

### Current behavior (cites at base `f50a9a68`)

1. `sendEvent` (`adapters/eds/alloy-bridge.js:298-303`) runs `runBeforeEventSend` and on `ran.dropped` throws (hook error) or returns `{}`, before `handle.sendEvent`.
2. The grouped click is recalled only inside `enqueue` (`adapters/eds/index.js:2587`, `uninstallClicks.recall(event)`), for a call whose name is `xdm.web.webPageDetails.name || page_title` and whose `eventType` is not `web.webinteraction.*` (`:2583-2584`). A dropped call never reaches `enqueue`, so `pending` is untouched and the link, and in a sessionStorage setup the stored click, survive.
3. Slice 071-36 row 10 / G36-f ("a hook error never reaches recall: the saved click is untouched") and residual 3 record this as today's behavior and flag it as "the opposite direction" of stock, unverified. This slice verifies it and changes it.

### Decisions

- **D1 — a new optional handle method.** `handle.consumeClick(xdm)` in `adapters/eds/index.js`: if not disposed and the call carries a page name by the same rule `enqueue` uses (extracted into a shared helper `pageNameOf`, behavior unchanged), call `uninstallClicks.recall({type:"page_view", params:{xdm}})` and discard the result (no token, so it is never restored). Ungrouped boots: `recall` is the identity, so nothing happens.
- **D2 — the bridge calls it on a drop whose options stock would accept.** In the `if (ran.dropped)` branch, before the throw or the `return {}`: `if (clickReachable() && typeof handle.consumeClick === "function") handle.consumeClick(content.xdm)`. `clickReachable()` is false when the call carries anything Alloy validation-rejects (D5). `content.xdm` is the page's own xdm after the `type`→`eventType` step and before the hook, which is what stock's `hasPageName` sees. The guard keeps a handle without the method working (tests, third-party handles).
- **D3 — same name rule as the enqueued path, not stock's.** Stock's `hasPageName` is `name !== undefined` and has no event-type exclusion; the airlock rule (`name` truthy, no `web.webinteraction.*`) predates this slice. A dropped call is treated exactly like an enqueued one so the two paths cannot disagree. The differences (name `""`, a link-click-typed named call) are residual 2.
- **D4 — no worker change, no ADR amendment of the decision.** Everything runs on the main thread, so no new message or field and no new egress. ADR-0069's decision is untouched; its "Other residuals (hook-dropped calls) … unchanged or out of scope" sentence gets a pointer to this slice. Recorded as a lightweight decision under ADR-0060.
- **D5 — a validation rejection still leaves the click, and the guard is needed.** Stock validates before it creates the event, so a rejected call never recalls. The bridge itself throws before the `ran.dropped` branch only for: non-object `options` (`alloy-bridge.js` ~254-255), the `rejectOpaqueEntries` throw on a function/Symbol `decisionScopes` entry (~272), 071-45 opaque `personalization`, 071-47 non-object `xdm`/`data`, and the 071-35 clone failures; those are unchanged. Everything else Alloy rejects is forwarded and the hook runs first: `unknownOptions`, `invalidOptions` (a mistyped `type`/`renderDecisions`/`documentUnloading`), `badScopes`, a non-object or ill-shaped `personalization` (`clonePersonalization` forwards non-objects as given), `xdm.identityMap`, a non-string `datasetId`/`eventType`. At base a dropping hook on those takes `ran.dropped` and keeps the click, matching stock by accident, so an unguarded D2 would regress them. `clickReachable()` (a closure in `sendEvent`, with module helpers mirroring stock's validators for the click spend only; it never changes what is sent) is false for: any `invalidOptions` or `badScopes`; an array `decisionScopes` with a non-string entry or a duplicate; a non-string `datasetId`; a non-string user-set `eventType` (read from the page's original xdm, `ownEventType ? xdm.eventType : readEventType`, not the JSON clone, which turns NaN/Infinity into null and a Date into a string); any key of `options` outside stock's known set (the keys are checked, not `unknownOptions`, because `cloneUnknownOptions` skips undefined values while stock's `noUnknownFields` counts the key), plus `mergeId` (string) and `initializePersonalization` (boolean) typed; a `personalization` that is not an object, or has a non-boolean `sendDisplayEvent`/`includeRenderedPropositions`/`defaultPersonalizationEnabled`, a non-string-array or duplicate `decisionScopes`/`surfaces`, or a non-object `decisionContext`; an `xdm.identityMap` (read from the page's original xdm) that is not an object whose every value is an array (a `null` namespace list is rejected, so nil does not apply to the map value) of nil-or-objects with `authenticatedState` in `ambiguous|authenticated|loggedOut`, string `id`/`xid`, boolean `primary`, `namespace` `{code:string}` (no other key) and no other keys; a non-nil, non-object `edgeConfigOverrides` (so `[]`, `0`, `""`, `false` reject; the bridge's own truthy-only check at :267 is not reused; the bridge never forwards it, but stock rejects it before the hook, so the guard follows stock). Nil (`null`/`undefined`) is accepted wherever stock's field is optional, as stock does (`datasetId:null`, `mergeId:null`, `eventType:null`, `initializePersonalization:null`, `personalization:null`, nested nulls, a null identityMap entry): the click is spent there. The helpers were differentially checked against O's real validator over ~60 values (identityMap, personalization and decisionScopes shapes, including `{ECID:null}`, `{ECID:[null]}`, `[null]` lists, NaN `eventType`): 0 mismatches, scratch `diff2.mjs` (imports as in the stock-evidence section, plus the helper block cut from `alloy-bridge.js`). **Intentional residual:** stock's `isUnique` coerces items to strings, so `decisionScopes:[null,"null"]` is rejected there; the guard only mirrors same-value duplicates, so such a call spends the click here. That class is already accepted by the owner and is not replicated.

### Acceptance criteria (R rows fail at base by assertion; G rows pass before and after; the grouped-click rows boot `bootAlloy` with `eventGroupingEnabled` and a recording `Worker`, the way the 071-36 test does, and configure the hook through `createAlloyCommandBridge(handle)`)

1. **AC1 (R48-1).** With a click saved and the hook returning `false`, a named `sendEvent` resolves `{}`, the hook runs once, the worker gets no event, and the next named call (hook passes) reaches the worker without the `webInteraction` link. Rows vary the co-present options: no `type`; `type: "t"`; an own `xdm.eventType: "web.webpagedetails.pageViews"`; with `data: {a:1}`. RED at base: the next event carries the link.
2. **AC2 (R48-2).** The same with a throwing hook: the call rejects, nothing is sent, the next named call does not carry the link. RED at base.
3. **AC3 (R48-3).** With `sessionStorageEnabled` the stored click is replaced after the drop by the page record `{pageName:"https://site.example/p", pageIDType:0}` (what a normal take stores, as in 071-36 R36-3). RED at base: the stored click is still there.
4. **AC4 (G48-1, no name).** A dropped call with no page name (`xdm` without `webPageDetails.name`, or no `xdm`) leaves the click for the next named call.
5. **AC5 (G48-2, link-click type).** A dropped named call typed `web.webinteraction.linkClicks` leaves the click, as an enqueued one does (D3).
6. **AC6 (G48-3).** A named call the hook lets through still carries the click once, and the next named call does not.
7. **AC7 (G48-4, D5).** A call rejected before the hook (`xdm: "abc"`) leaves the click, the hook does not run.
8. **AC8 (G48-5/6).** A dropped named call with no saved click, and with grouping off, resolves `{}` without error; a handle with no `consumeClick` still resolves `{}`.
9. **AC9 (R48-5, vary co-present options).** A dropped named call with a *valid* co-present `mergeId:"m"`, `initializePersonalization:true`, `datasetId:"d"`, `decisionScopes:["a","b"]`, `renderDecisions:true` or `documentUnloading:true` still spends the click. RED at base. This keeps the guard from over-reaching.
10. **AC10 (G48-7, B1).** With a dropping hook (`false`, and a throwing one), a named call carrying anything stock validation-rejects leaves the click: `{x:1}`, `renderDecisions:"yes"`, `type:5`, `documentUnloading:"y"`, `decisionScopes:"s"`, `["a","a"]`, `[1]`, `datasetId:5`, `mergeId:5`, `initializePersonalization:"y"`, `xdm.eventType:5`; `personalization:"x"`, `{sendDisplayEvent:"y"}`, `{includeRenderedPropositions:1}`, `{decisionScopes:["a","a"]}`, `{surfaces:[1]}`, `{defaultPersonalizationEnabled:"y"}`, `{decisionContext:"x"}`/`[]`, `personalization:[]`; `edgeConfigOverrides` `"x"`, `[]`, `0`, `""`, `false`; `{foo:undefined}`; `xdm.eventType` NaN; `xdm.identityMap` as a string, `[]`, `{ECID:null}`, an entry with a string `namespace`, `namespace.code:5`, `namespace:{code:"x",y:1}`, `primary:"true"` or `xid:5`, `{ECID:"x"}`, an entry with an unknown key, a bad `authenticatedState` or a numeric `id`. Green at base, green after.
    - **AC10b (R48-7, nil and valid, stock accepts).** `identityMap:{ECID:[null]}`, `decisionScopes:[null]`, `personalization:{decisionScopes:[null]}`, `mergeId:undefined`, `datasetId:null`, `mergeId:null`, `initializePersonalization:null`, `xdm.eventType:null`, `personalization:null`, a valid `personalization`, a valid `identityMap`, an object `edgeConfigOverrides` still spend the click on a drop. RED at base.
11. **AC11 (R48-6, gen bump).** N1 (a named call) takes the click and is in flight; a named call N2 dropped by the hook recalls (bumping the collector's `gen`); then a `validationRejected` verdict arrives for N1. 071-36's restore refuses (the generation moved), so the next named call N3 does not carry the click. RED at base (N2's drop never recalls, so the restore succeeds and N3 carries it).
12. **AC12.** Claims are verdicts, worker events and the saved click only. No stock message text is pinned.

### Mutations (each alone, then reverted; each was executed against a prototype of the fix (M7-M10 against the guarded prototype) and killed as listed, so none is equivalent)

| # | Mutation | Killed by (executed) |
|---|---|---|
| M1 | drop the `consumeClick` call from the bridge | R48-1 ×4, R48-2, R48-3 |
| M2 | consume only when `ran.error === undefined` (`false` but not a throw) | R48-2 |
| M3 | in `consumeClick`, skip the name check | G48-1, G48-2 |
| M4 | drop the `web.webinteraction.*` exclusion from `pageNameOf` (the helper is shared with `enqueue`, so this mutates **both** the drop path and the enqueue path) | G48-2 |
| M5 | `consumeClick` calls `clear()` instead of `recall` | R48-3 (the page record is lost) |
| M6 | call `consumeClick` before the hook runs, for every call | G48-1, G48-2, G48-3, G48-4 |
| M7 | drop the `clickReachable()` guard (always consume on a drop) | every G48-7 row (all of them) |
| M8 | guard without the `invalidOptions`/`badScopes` line | G48-7 renderDecisions, type, documentUnloading, string decisionScopes |
| M9 | guard without the duplicate-`decisionScopes` check | G48-7 duplicate decisionScopes |
| M10 | guard without the unknown-option check | G48-7 unknown option, numeric mergeId, mistyped initializePersonalization |
| M11 | guard without the `personalization` check | the six G48-7 personalization rows |
| M12 | guard without the `decisionScopes` list check / without the `surfaces` check / `strList` without the duplicate test | G48-7 duplicate personalization.decisionScopes / non-string surfaces / duplicate scopes |
| M13 | guard without the `decisionContext` check | G48-7 non-object decisionContext |
| M14 | guard without the `edgeConfigOverrides` check | G48-7 string edgeConfigOverrides |
| M15 | guard without the `identityMap` check | the identityMap G48-7 rows |
| M16 | identityMap check without the non-object test | G48-7 string identityMap and `identityMap: []` (the array row is the one that needs `isObj` to exclude arrays) |
| M17 / M18 / M21 | identityMap check without the `authenticatedState` / unknown-key / `id` test | the matching G48-7 row each |
| M19 | `nil` that treats `null` as not nil | the eight R48-7 null/nil rows |
| M22 | unknown-key check that skips undefined values | G48-7 `{foo: undefined}` |
| M23 | `eventType` read from the JSON clone | G48-7 NaN `xdm.eventType` |
| M24-M28 | identityMap `namespace` (whole / extra key / `code` type), `primary`, `xid` checks removed | the matching G48-7 row each |
| M29 / M30 | identityMap: a null entry rejected / a null namespace list accepted | R48-7 null entry / G48-7 `{ECID:null}` |
| M14b | `edgeConfigOverrides` check made truthy-only | G48-7 `0`, `""`, `false` |
| M31-M34 | `decisionContext` / array / `defaultPersonalizationEnabled` / null-entry `strList` variants | the matching G48-7 / R48-7 rows |

All mutants (M1-M5, M7-M30, M32-M37, M14b) were rerun against the committed test file with `node probes/h5-hook-drop-mutants.mjs` and every one is killed (non-equivalent by execution). The D5 "0 mismatches" claim is reproduced offline by `ALLOY_SRC=~/Projects/misc/alloy/src node probes/h5-validator-differential.mjs`; neither script is part of the default vitest suite.

Candidate rejected as equivalent: passing `ran.xdm` instead of `content.xdm` (on a drop, `ran.xdm` is the same pre-hook copy).

### Files to change (Phase B)

1. `adapters/eds/alloy-bridge.js` (the `clickReachable()` guard and one call in the `ran.dropped` branch) and `adapters/eds/index.js` (`pageNameOf` helper, `consumeClick` on the handle).
2. New `test/adobe-071-48-hook-drop-click.test.js` (RED commit first).
3. Docs: this slice (mark done), `spec.md` index, `docs/specs/README.md` (regenerated), `docs/decisions/lightweight-decisions.md`, an ADR-0069 pointer line, `CHANGELOG.md`, a README row, slice-36 residual 3 and row 10 / G36-f (hook error) tagged "superseded by 071-48".

### Residuals (out of scope)

1. **Page name of a hook-dropped call.** Stock stores the page name (`storePageViewProperties`) before the hook, so a dropped named call still becomes the "last page name" used by later link clicks. Here a dropped call creates no page record, and `recall` saves the click's own page, not the dropped call's name. Not changed (page-record timing is 071-38's area); for the coordinator to rule on.
2. D3 differences from stock: a `name` of `""` and a link-click-typed named call recall in stock, not here (before and after this slice).
3. Stock merges the recalled click into the event before the hook runs, so the hook sees `webInteraction`; here the hook never sees it (the merge happens at enqueue). Unchanged.
4. Stock recalls before `consent.awaitConsent()`; a drop here happens before the consent queue too, so the order matches. A closed-consent `recall` follows the collector's existing `consentOpen` rule (it clears the pending link without merging).
5. Back-to-back named calls and the 071-36 enqueue-to-verdict window are unchanged.

### Holds

H1, H3, H4, H6 are untouched. No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

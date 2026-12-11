---
status: ready
frame_review: true
dependencies: [071-37, 071-28, 071-26, 071-15, 069-01]
last_verified: 2026-12-11
---

## Slice 071-49 — a cold page display notification returns the query's propositions, as in stock (hold H1)

**Goal:** (Status: ready; base `1d134e865e3fae559869590950bc7c34b3b0d69e` on `vendor-adobe`.) Source: Opus queue screen after 071-46 (hold H1: "A cold-cache page display notification sends the query but discards the returned propositions (connector :431, :437, :507; 071-37 D5). Stock returns them."). Owner decisions, verbatim, `owner-decisions-hold-batch-071-47.md` (sha 835941ac…): "1. H1: FIX — fetch and return cold page-called display-notification propositions as stock; reverses that part of 071-37 D5. Frame as a slice." and "2. Residual 5: ACCEPT — keep resolving cyclic decisionContext; document as intentional residual."

**Plain summary.** Since 071-37, the first display notification a page sends before any personalization was fetched makes Airlock send stock's default query, but the answer is thrown away: `sendEvent` resolves `{propositions: [], decisions: []}`. Stock resolves the answer's propositions (`renderAttempted:false`, rendered only with `renderDecisions:true`). This slice returns them. Part (b) is documentation only: a cycle in `decisionContext` keeps resolving here (stock rejects it with `RangeError`); the owner accepted that. **Main tradeoff:** a cold, page-called, query-sending display notification is now handled like any other direct event (its answer is collected, it ends prehiding, a `renderDecisions:true` call renders it), where before it was "renderless". This changes 071-28 residual B for that one case (see D3 and AC9), and with an explicit `renderDecisions:true` it adds **new egress versus base**: the display notification for what rendered, which stock also sends (D7). **No bridge or worker protocol change**: `viewCacheCold` (071-34/071-37) and the `decisions` capability already carry everything.

### Stock evidence (executed offline; `probes/h1-cold-display-stock-differential.mjs`)

Local stock `~/Projects/misc/alloy` 2.21.1, `dist/alloy.js`, run in a node `vm` with stubbed window, document, cookies, storage and `fetch`; the fake `fetch` records each request and answers a canned interact response (`personalization:decisions` handle with `pv` and `ps`, and an html dom-action `ph`, all `__view__`/`web://…#s`/`__view__` scopes, plus an identity `state:store`). Command: `ALLOY_DIST=~/Projects/misc/alloy/dist/alloy.js node probes/h1-cold-display-stock-differential.mjs`, 21 rows (after review N2), every one matches ("every row matches the cited stock behavior"). Cold means a fresh instance whose view cache was never initialized.

Source of each verdict:

- `src/components/Personalization/createComponent.js:54-55` — every event's `onResponse` first yields `{propositions: []}`; `:81-92` `shouldFetchData()` then installs the fetch handler, which replaces it with the response's propositions (`createFetchDataHandler.js:36-75`).
- `createPersonalizationDetails.js:121-135` — `shouldFetchData` = scopes or surfaces or `shouldRequestDefaultPersonalization`; the latter = `defaultPersonalizationEnabled` truthy, or (cache not initialized and `defaultPersonalizationEnabled !== false`). So an explicit `false` suppresses the query; `null` and `undefined` do not.
- `createFetchDataHandler.js:26-33` — not `renderDecisions` calls `showContainers()` (ends prehiding) when the query is made.
- `createFetchDataHandler.js:37-41` and `:66` — with `renderDecisions` true the rendered propositions' display notification is sent (or held when `sendDisplayEvent:false`). Not executed here: the stub DOM produced no display request, so this is source-derived and is checked hermetically (AC6b).
- `collectEvent`: the local 2.21.1 has no `collectEvent` command (its `Personalization/createCollect.js:49` is the internal collect, `eventManager.sendEvent(event)` with no personalization options). The `collectEvent` parity claim therefore rests on the 1.2.2 core (`alloy-core 1.2.2 createSubscribeRulesetItems.js:94-100`, which calls `documentMayUnload` and so returns nothing in the usual case where an identity cookie is present, the probe's beacon row) and on Airlock's own `collectEvent` (`adapters/eds/index.js:2110`, `documentUnloading:true`). See D6.

| Cold stock call (rows executed) | Query | `sendEvent` result |
|---|---|---|
| display notification, default options | yes: scopes `["__view__"]`, surfaces `[page]` | `propositions` `pv,ph,ps` all `renderAttempted:false`; `decisions` `pv,ph,ps` |
| `renderDecisions:false`, `interact` type, `viewName`, name + `data`, `personalization.sendDisplayEvent:false`, `decisionContext`, `defaultPersonalizationEnabled:true` or `null` | yes | same as default |
| `renderDecisions:true` | yes | `ph` (html dom-action) `renderAttempted:true`, excluded from `decisions` (`pv,ps`) |
| plain `includeRenderedPropositions:true` | yes | same as default |
| `includeRenderedPropositions:true` + `renderDecisions:true`; `sendDisplayEvent:false` + `renderDecisions:true` | yes | same as the `renderDecisions:true` row (executed with exact `renderAttempted` and `decisions` asserts) |
| `defaultPersonalizationEnabled:false` | **no** | `propositions: []`, `decisions: []` |
| `decisionScopes:["s1"]` / `personalization.surfaces:["#x"]` | yes: scopes `["s1","__view__"]` / surfaces `[#x, page]` | all three propositions (the existing query-carrying path, already returned here) |
| second display after a cold one; display after a pageView query | no | `propositions: []` (the cache is warm) |
| identity cookie present, cold cache, plain | yes | returned |
| identity cookie present, cold cache, `documentUnloading:true` | yes, sent as a **beacon** | **nothing returned** (a beacon has no response; the cookie-less variant is a plain fetch and returns) |

Not stock-verifiable offline: rendering into a real DOM (the stub DOM never produced a display request). The `renderAttempted` flags above are the verdict.

### Current behavior at base (cites at `1d134e86`)

1. Host `adapters/eds/index.js:2468-2469` `runEntryBody`: `notification = isRenderlessNotification(event)` is true for the cold notification; `:2368-2369` `eventContext` returns `null` for it; `:2515` skips `settleDeliveries`/`finishEvent`/`endPrehiding`; `:2418-2420` `sendResult(null, slot)` returns `{propositions: [], decisions: [], destinations}`. `:2493` `withCacheHint` marks it `viewCacheCold:true` when `pageCall && noApplyAtCall && !warm && !cacheStartedByCall`.
2. Connector `connectors/alloy/connector.js:431-437`: a pure notification gets `{defaultPersonalizationEnabled: pageDefault !== false && viewCacheCold === true, sendDisplayEvent: false}`; **`:507`** `const decisions = notification ? [] : extractDecisions(result, { scope: null })` discards the query's propositions inside the chamber, so nothing is delivered to the host either (`onDecisions` never sees them).
3. 071-37 D5 and residual 1 record this as deliberate ("no render, no return of the result's propositions, no delivery"); 071-28 G28-e / G28-j pin that a renderless notification answered with decisions "follows the boot default" (071-28 residual B); 071-20 G8 and the 064-32 follow-up test pin that a query-less display collects nothing even when the fake worker answers decisions. Those four assertions encode the reversed behavior (D3, AC9).

### Decisions

- **D1 — connector returns the answer when it made the query.** `connector.js:507`: `decisions` is `extractDecisions(result, {scope: null})` when the branch is a pure notification **and** `options.personalization.defaultPersonalizationEnabled === true` (the host marked it cold and the page did not say `false`); otherwise `[]` as today. Everything else in the branch (`sendDisplayEvent:false`, `decisionContext`, non-boolean flags, empty boot scopes) is unchanged, and the comments at `:434-435` and `:503-506` are updated. A notification that carries its own scopes/surfaces/explicit default is already a non-notification (`:431`, 064-32) and already returns; it is untouched.
- **D2 — host builds a context for the cold queried notification and does not treat it as renderless.** In `runEntryBody` compute `coldNotification` (the existing `withCacheHint` condition: `pageCall && noApplyAtCall && isRenderlessNotification(event) && !warm && !cacheStartedByCall`) and `coldQuery = coldNotification` and the page's `personalization.defaultPersonalizationEnabled` is not `false` (the same rule the connector applies, so host and connector agree). Then `notification = isRenderlessNotification(event) && !coldQuery`, and `eventContext(…, coldQuery)` returns a normal direct context for it instead of `null`. Result: `deliverBody` collects the decisions, view-scoped ones fill the view cache, `sendResult` returns them, `settleDeliveries`/`finishEvent`/`endPrehiding` run (stock `showContainers()`, `createFetchDataHandler.js:26-33`), and `onDecisions` receives them once, like any query answer. Host-internal displays, `push`/`pushCritical` and warm notifications still get `null`. A cold notification with an explicit page `false` keeps `null` (no query is sent, so it must also not end prehiding, AC7).
- **D3 — rendering follows the direct-call rule (changes 071-28 residual B for this case).** The new context is a direct page call, so the 071-28 rule applies: it renders, fills a reserved box and reports exposure only with an explicit per-call `renderDecisions:true`; omitted or `false`, the answer is returned as data. That is stock (`createComponent.js` passes `renderDecisions` through; default false). At base nothing renders in production, because `connector.js:507` drops the answer before anything is delivered; 071-28 G28-e/G28-j show a render only because their fake Worker injects decisions directly (`test/adobe-071-28-configured-direct-render.test.js:322-330, :427-433`). After this slice a cold queried notification has a direct context, so a configured boot's default does not apply to it, and the two tests are rewritten to stop injecting decisions and to assert the new returned/render behavior. 071-28 residual B and ADR-0063 §5 get a pointer line (frame commit).
- **D4 — `viewName` is irrelevant here.** A cold notification carrying `webPageDetails.viewName` returns the propositions like the rest (executed row). The host passes it through `eventContext` as for any event; it names no cached view to render on a cold cache.
- **D5 — `documentUnloading:true` is unchanged.** The connector already forwards it (064-24) and returns whatever Alloy returns; with a cookie stock's beacon returns nothing, so the page sees nothing, as in stock. No special case.
- **D6 — `collectEvent` rides the same path** (`sendOne(…, {page:true})`, 071-37 D1, with `documentUnloading:true` at `:2110`), so a cold `collectEvent("display", …)` with no identity cookie returns the query's propositions to the subscriber. With a cookie present (the usual case) the call is a beacon in both stock (1.2.2 `createSubscribeRulesetItems.js:94-100`) and Airlock and returns nothing: parity, but not a return. No special case.
- **D7 — no new message, capability or contract; no ADR amend beyond a pointer.** `viewCacheCold` and `caps.decisions.deliver` are reused (071-34, 012-03). Decision record: one `lightweight-decisions.md` entry (owner decision 1, reverses 071-37 D5). Egress: the query is unchanged, but with an explicit `renderDecisions:true` the cold notification now has a direct context, so a render goes through `personalization.decided(marked, displayed, …)` (`adapters/eds/index.js:1651`) and the send/hold branch at `:2155` calls `notifyDisplayed`, which sends the display notification for what rendered, as stock does (`createFetchDataHandler.js:37-41, :66`); with `sendDisplayEvent:false` the same branch holds it instead (`:2384` is the `holdDisplay` flag it reads). That display is **new egress versus base** (owner decision 1 asks for stock parity; stated here so it is not read as "no new egress"). ADR-0063 §5 gets a one-line pointer (the semantics it describes stay true for every other renderless notification), so no `decide` entry beyond the lightweight one.
- **D8 — part (b), Residual 5, documentation only.** `docs/decisions/lightweight-decisions.md` gets one entry: a plain-object or array cycle in `decisionContext` resolves here, while stock rejects it with `RangeError` at its run stage (071-45 residual 5, 071-46 residual 1); accepted-intentional, owner decision 2, no code change. Slice-45 residual 5 and slice-46 residual 1 are marked accepted-intentional with the owner quote (done in the frame commit). Class-instance cycles resolve everywhere (unchanged).

### Acceptance criteria (R rows fail at base by assertion; G rows pass before and after; hermetic fake Worker + real `createAlloyConnector` + fake Alloy that, like stock, returns the answer's propositions when the default query is on; no real-SDK run, no acceptance credit)

1. **AC1 (R49-a, sendEvent).** A cold `handle.sendEvent` display resolves the query's propositions, each `renderAttempted:false`, with `decisions` equal to them (including a non-`__view__` scope). RED at base: `[]`.
2. **AC2 (R49-b, co-present options).** The same for `renderDecisions:false` and for an `interact` notification. RED at base.
3. **AC3 (R49-c, personalization options).** The same for `personalization` `{sendDisplayEvent:false}`, `{includeRenderedPropositions:true}`, `{decisionContext:{k:1}}`, `{defaultPersonalizationEnabled:null}`. RED at base.
4. **AC4 (R49-d, collectEvent, no identity cookie).** A cold `collectEvent("display", …)` with no identity cookie resolves the query's propositions to its caller. RED at base. G49-l: with a cookie present, `collectEvent` keeps its `documentUnloading:true` and returns nothing, as stock.
5. **AC5 (R49-e).** `onDecisions` receives the answer's `__view__` proposition exactly once. RED at base (never delivered).
6. **AC6 (R49-f).** With an explicit `renderDecisions:true` the returned html/dom-action proposition is rendered, reports `renderAttempted:true` and is absent from `decisions`; a non-rendered json proposition stays `false` and in `decisions` (stock row). RED at base.
    - **AC6b (R49-i, R49-j; new egress, D7).** With `renderDecisions:true` the rendered proposition's display notification is sent once (an `event` of the propositionDisplay type listing it). RED at base (nothing renders). With `personalization.sendDisplayEvent:false` it is **held**, not sent (R49-j, RED at base), and a later direct, non-notification `sendEvent` with `includeRenderedPropositions:true` attaches the held proposition to its own xdm and empties the store (R49-k, RED at base: the cold answer is dropped, so nothing is held to attach). This puts `holdDisplay`/`attachHeld` (`:2384-2385`) on a cold notification, which 071-32's "only a non-notification consumes held displays" (slice-32:13, :31) did not cover; it matches stock and is pinned by R49-k.
7. **AC7 (R49-g / R49-h / G49-g).** Without `renderDecisions` the answer is not rendered (the DOM is untouched, `renderAttempted:false`); a cold notification that queries ends prehiding (stock `showContainers`); one with an explicit page `false` sends no query and does **not** end prehiding. R49-g and R49-h RED at base.
8. **AC8 (G49-a/h, explicit false).** A cold notification with `personalization.defaultPersonalizationEnabled:false` sends `defaultPersonalizationEnabled:false` to Alloy and returns `[]`, even if Alloy hands propositions back (G49-h pins the connector gate, with the host gate removed too, M8).
9. **AC9 (changed assertions, reversal).** Four existing assertions encode the base behavior and are rewritten in the RED commit with a note citing this slice: 071-20 `G8` and `test/adobe-notification-delivery.test.js` "leaves a notification with no query unchanged" (they send a **cold** display and expect nothing; they now assert the propositions are returned, and a warm/explicit-false variant keeps their original "nothing collected, one event" meaning), 071-28 `G28-e` and `G28-j` (their fake Worker injects decisions that base's connector never delivers; they now run through the real connector path and assert the cold configured notification returns unrendered and renders with `renderDecisions:true`). Each is run before and after to show it flips only for the cold queried case.
10. **AC10 (G49-b).** A second display after the first, and a display after the view cache is warm, return `[]`, send no query and are not marked cold (stock rows).
11. **AC11 (G49-c).** `push` and `pushCritical` notifications stay renderless, unmarked, returning `[]`.
12. **AC12 (G49-d, G49-e, G49-f, G49-i, G49-j).** A notification carrying its own top-level `decisionScopes`, `personalization.decisionScopes` or `personalization.surfaces` returns them and is not marked cold (existing path; G49-i covers all three); a cold host-internal display (`applyPropositions` with `renderDecisions:true` on a cold cache) stays renderless and unmarked (G49-j); the cold query still sends `{defaultPersonalizationEnabled:true, sendDisplayEvent:false, decisionContext}`; an empty answer resolves `[]`.
13. **AC13 (G37 unchanged).** `test/adobe-071-37-cold-display-notification.test.js` G37-a..G37-f and AC1-AC5 pass unchanged (the marking and query shape are untouched); 071-15, 071-26, 071-29, 071-30, 071-32, 071-34, 069-01 suites unchanged.
14. **AC14 (b).** No code change for Residual 5: the 071-45 and 071-46 suites pass unchanged (a cyclic `decisionContext` still resolves).
15. **AC15.** Claims are the returned values, delivered decisions, DOM text, the options reaching Alloy, the marks on the event params and the prehiding removal. No stock message text is pinned.

### Co-present option interactions considered

Warm vs cold cache (AC10; warm after a query exchange, after a prior pageView, with `cacheStartedByCall`); `renderDecisions` omitted/false/true (AC1, AC2, AC6, AC7); `decisionScopes` / `personalization.surfaces` / `personalization.decisionScopes` vs none (AC12: already a query-carrying non-notification, not marked cold, returned before and after); every personalization option (AC3, AC8); `sendEvent` vs `collectEvent` with and without a cookie (AC1, AC4, G49-l) vs `push`/`pushCritical` (AC11); display vs interact type (AC2); `viewName`, name + `data` (executed stock rows; `viewName` handled as any event's context, D4); `documentUnloading` (D5, stock returns nothing with a cookie, we return whatever Alloy returns); configured vs unconfigured boot (D3, AC9: the unconfigured path is data-only already, and its `explicit` rule is the same; AC9's 071-20 G8 is the unconfigured one); reserved boxes/`onDecisions` (AC5, AC6).

### Mutations (each alone, then reverted; M1-M8 were executed against a prototype of the fix and killed as listed; M9-M10 were added at review and are executed with the real tests in Phase B; reproduced by `node probes/h1-cold-display-mutants.mjs`, committed with the tests)

| # | Mutation | Killed by (executed) |
|---|---|---|
| M1 | connector keeps `notification ? []` (discards the answer) | R49-a..R49-g |
| M2 | host never builds the cold context (`coldQuery = false`) | R49-a..R49-d, R49-f, R49-g, R49-h |
| M3 | host ignores an explicit page `false` (treats it as a cold query) | G49-g (prehiding ended) |
| M4 | host treats every page notification as a cold query (drops `!warm`, `noApplyAtCall`, `cacheStartedByCall`) | G49-b, R49-h |
| M5 | host drops the `pageCall` condition (marks `push`/`pushCritical`) | G49-c |
| M6 | host keeps `notification = isRenderlessNotification(event)` (skips settle/finish for a cold query) | R49-h |
| M7 | the cold context renders without `renderDecisions:true` | R49-g |
| M8 | connector **and** host both ignore an explicit page `false` | G49-g, G49-h |
| M9 | the cold context never calls `notifyDisplayed` for a rendered proposition | R49-i (added at review; executed in Phase B) |
| M10 | `holdDisplay` ignored for the cold context | R49-j, R49-k (added at review; executed in Phase B) |

Candidates rejected as equivalent: (1) the connector gate alone returning propositions for an unqueried notification (`queried = notification`) is masked by the host gate (explicit `false` keeps a null context), so it is not a mutant of the pair; M8 removes both. (2) `defaultPersonalizationEnabled === true` vs `!== false` in the connector's `queried` (the branch only sets `true` or the page's own `false`/non-boolean; a non-boolean rejects in Alloy before any return; see residual 7).

### Files to change (Phase B)

1. `connectors/alloy/connector.js` (`:507` and the comments at `:434-435`, `:503-506`) and `adapters/eds/index.js` (`eventContext` takes a `coldQuery` flag; `runEntryBody` computes `coldNotification`/`coldQuery`; `:2493` reuses `coldNotification`).
2. New `test/adobe-071-49-cold-display-returns-propositions.test.js` (RED commit first) and the four rewritten assertions of AC9 in the same RED commit.
3. New `probes/h1-cold-display-mutants.mjs` (and the already-committed `probes/h1-cold-display-stock-differential.mjs`).
4. Docs: this slice (mark done), `spec.md`, `docs/specs/README.md` (regenerated), `docs/decisions/lightweight-decisions.md` (the reversal entry; the Residual 5 entry is in the frame commit), slice-37 note, `test/fixtures/adobe-capture/s4-PENDING-RERECORD.md`, `CHANGELOG.md`; pointer lines on slice-28 residual B and ADR-0063 §5 (done in the frame commit).

### Recorded-fixture impact

None to any recorded file. The 064-20 S4 recordings (`s4-*.json`) are not edited and are not replayed against the changed path: they hold a warm, host-internal display (query null), which D2 does not touch (G37-b/G37-a, AC10). The pending live re-record of the S4 fixture (approved, deferred to the next release live check, 071-37) is unchanged in kind; its note gets one line: the cold page-called notification's *response* now also reaches the page as returned propositions, so the new scenario should capture and compare the page-visible `sendEvent` result too. Nothing is run live.

### Residuals (out of scope)

1. **Rendering into a real DOM is hermetic only.** The stock stub DOM produced no display request, so the `renderAttempted` verdict is from the source/executed result values, and Airlock's rendering is checked with the fake DOM the 071-28 suite uses. Real-browser parity goes to the release live check.
2. **Cyclic `decisionContext` resolves here, rejects in stock** — accepted-intentional (owner decision 2, D8).
3. **071-28 residual B changes only for the cold queried notification.** Any other renderless notification still has a `null` context and falls back to the boot default (ADR-0063 §5 unchanged for those). At base the cold one never rendered in production (D3).
4. `documentUnloading:true` with an identity cookie returns nothing in stock; the beacon path here is unchanged (D5).
5. An apply in flight at call time still gives no query and no return (071-37 residual 2); `push`/`pushCritical` cold notifications are still not marked (071-37 residual 3).
6. The ruleset subscriber's `collect(...)` return for a cold `collectEvent` is covered hermetically for the no-cookie case only (AC4, G49-l); the cookie case is a beacon with no return in both, and a live check is part of the pending S4 re-record.
7. (G-edge, not fixed.) A non-boolean `personalization.defaultPersonalizationEnabled` or a non-object `personalization` on a cold notification runs settle/`endPrehiding` for a call Alloy then rejects. The call still rejects; only prehiding ends early.

### Holds

No live, browser, real-SDK, download, re-record, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

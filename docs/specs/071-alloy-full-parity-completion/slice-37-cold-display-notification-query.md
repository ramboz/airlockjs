---
status: done
frame_review: false
dependencies: [071-24, 071-26, 071-29, 071-30, 071-32, 071-34, 071-36]
last_verified: 2026-12-11
---

## Slice 071-37 — a page-called display notification on a cold view cache sends stock's default personalization query (R-D(b))

**Goal:** (Status: done, base `ae012984803a4de7c59ce6144b6a7ea8f873f732` on `vendor-adobe`.) Owner decision (user-directed, verbatim, `owner-decisions-post-071-34.md`, sha256 `a8df171e…8555b`): "R-D(b) cold display-notification query: (b) FIX, going against C18's recommendation. The owner accepts the new egress and that the 064-20 S4 fixture will need a live re-record later. Do everything offline now: the code and tests, plus a clearly marked pending-re-record note on the affected fixture. The live re-record itself is NOT started by this decision; when it's ready, report it as its own blocker and I'll get explicit owner go for that live run."

**Plain summary.** When a page calls `alloy("sendEvent")` with a display notification and nothing has been fetched yet, stock Alloy also asks the server for personalization (a default query). Airlock sends only the notification. The fix: for that one case, the host marks the call cold and the connector turns the default query on. Warm calls, host-internal displays and everything else stay as they are. This is new egress, accepted by the owner. Tradeoff: the cold query's answer is not rendered or returned (residual 1); only its request shape matches stock. **Superseded in part by [071-49](slice-49-cold-display-returns-propositions.md) (owner decision 1, hold H1): the answer's propositions are now returned, as in stock; D5's "no return" and residual 1's "neither returned" no longer hold.**

### Stock evidence (carried; pinned alloy `a175b806`; stock source is not available offline, so none of it is re-verified)

- slice-24:54 (R-D(b)): stock treats a display notification on a cold cache as a default query (`Personalization/createComponent.js:46-105`, `createPersonalizationDetails.js:120-135`). Background: slice-26:42, slice-29:42, `queue-screen-071-34.md`.
- slice-25:16, slice-19:24: the query is sent when `decisionScopes` or `surfaces` are given, or `shouldRequestDefaultPersonalization` holds. That is true when `defaultPersonalizationEnabled` is `true`, or when the cache is uninitialized and the flag is not `false`. A `null` flag is treated as unset (slice-29/30).
- slice-25:16: the cache-start flag is written (`createViewCacheManager.js:51`) before the request, so a failed query still warms it.
- Stock's `collect` (`utils/createCollect.js`, slice-15:12) calls `eventManager.sendEvent(event)`, which runs the same Personalization `onBeforeEvent` hook, so a cold `collectEvent` display also queries in stock.
- The 064-20 recorded S4 (`test/fixtures/adobe-capture/s4-*.json`: base, repeat, active-base, active-repeat) has 3 requests each: seq 1 GET `alloy.min.js`, seq 2 the page-view POST with `query.personalization` (decisionScopes `[readiness scope, "__view__"]`, surfaces), seq 3 a `decisioning.propositionDisplay` POST with `query` null (stock's internal display, warm). That does not contradict this fix; it corrects slice-29:42's "contradicts S4". **No recording exists of a page-called cold notification.**
- Unverified offline: the live request bytes of a cold notification. The claim here is the Alloy options shape that makes the real SDK build a query, never recorded bytes.

**Cold means** (all must hold at the moment the page calls `sendEvent`/when the entry runs): the call is a pure proposition notification from `sendEvent` or `collectEvent` (`isPropositionNotification`, `carriesPersonalizationQuery` false: no scopes, no surfaces, no explicit `true`; an explicit page `false` is resolved in the connector, D3); the host view cache is not warm (`!cacheWarmFor(calledWarm)`); no query has yet been sent by any call (`!cacheStartedByCall`); and no `applyResponse` was in flight when the call was made.

**Request shape stock sends** (what real Alloy builds from `defaultPersonalizationEnabled:true`; unrecorded): `events[0].xdm` is the notification XDM (event type, propositions); `events[0].query.personalization = { schemas: [...], decisionScopes: ["__view__"], surfaces: [page surface] }`. `sendDisplayEvent` stays `false` (071-29/32: no extra display event rides this call). Page flags: an explicit `defaultPersonalizationEnabled:false` wins (no query); `true`/scopes/surfaces already go to the query branch (`connector.js:419`); `null`/absent means unset.

### Current behavior (airlock, cites at HEAD `ae012984`)

- `connectors/alloy/connector.js:419` `notification = isPropositionNotification(options.xdm) && !carriesPersonalizationQuery(params)`; `:421-423` the notification branch forces `personalization = { defaultPersonalizationEnabled: false, sendDisplayEvent: false }`, then keeps the 071-26 `decisionContext` and 071-30 non-boolean flag forwarding; `:461` the 071-34 cold override applies only to the else (query) branch; `:493` `decisions = notification ? [] : …`. The comment at `:422` ("recorded S4 2nd POST") over-generalizes: it holds for the warm/internal case only.
- `adapters/eds/index.js:2428-2434` `withCacheHint` returns early for any notification descriptor (strips page-supplied `viewCacheWarm`/`viewCacheCold`, adds none), so the connector never sees a cold mark for a notification. `:2439` `cacheWarmFor`, `:2442` `cacheColdFor`, `:2445-2455` `cacheStartedByCall` latch. `:2465` `runEntryBody` (hint at `:2490`). `:2557` `enqueue`: renderless notifications are not gated behind in-flight applies. `:2615` `isNotificationDescriptor`.
- `sendOne` (`:2694`) is the page `sendEvent` path (`:2722`, `origin:"direct"`) **and** the `collectEvent` path (`:2104`); `push`/`pushCritical` (`:2788/:2792`) are direct too. Host-internal displays use `notifyDisplayed` and the redirect display (`front`, `documentUnloading`).
- `cacheViewPropositions` (`:2064`) caches view propositions from any intercepted exchange with `query.personalization`, so the cache warms from a cold notification's response.

### Decisions (settled here; nothing is decided at RED)

- **D1 (scope).** Both `handle.sendEvent` (`:2722`) and `collectEvent` (`:2104`, the same `sendOne` path) are marked, because stock queries cold for both (evidence above). Not marked: `push`/`pushCritical` (Airlock-only, not a stock command), `notifyDisplayed`, the redirect display.
- **D2 (host).** `sendOne(options, { page: true })` is passed only from `handle.sendEvent` and `collectEvent`; it tags the entry. `enqueue` records `noApplyAtCall = applies.length === 0` at call time. In `runEntryBody`, for a pure (renderless) notification descriptor with the tag, `noApplyAtCall`, `!warm`, `!cacheStartedByCall`, `withCacheHint` adds `viewCacheCold:true` (page-supplied hints are still stripped first). Every other notification gets no hint, as today.
- **D3 (connector).** In the pure-notification branch, `defaultPersonalizationEnabled` is `params.viewCacheCold === true` (the host strips page `viewCacheCold`; an explicit page `personalization.defaultPersonalizationEnabled:false` is read first and stays `false`, no query). `sendDisplayEvent:false`, `decisionContext`, non-boolean flags, empty boot scopes and `decisions = []` are unchanged.
- **D4.** No new message type, capability or contract; `viewCacheCold` is reused (071-34). Decision record: one entry in `docs/decisions/lightweight-decisions.md` (owner decision, egress-affecting, no new contract). No ADR.
- **D5 (parity).** Nothing beyond stock's query is added: no render, no return of the result's propositions, no delivery. **Reversed by 071-49 (owner decision 1): the result's propositions are returned (and rendered only on an explicit `renderDecisions:true`), as in stock. The query shape, the cold marking (D1-D3) and G37-* are unchanged.**

### Acceptance criteria (each fails at base by assertion)

- **AC1+AC2 (connector, one `it`, RED via the AC1 assertion):** a notification with `viewCacheCold:true` reaches fake Alloy with `defaultPersonalizationEnabled === true` and `sendDisplayEvent === false`; the same with a page `personalization.defaultPersonalizationEnabled:false` reaches it with `false` (the AC2 half passes at base).
- **AC3 (host):** the first page `sendEvent` display notification on a fresh handle posts an `event` message with `params.viewCacheCold === true`.
- **AC4 (host):** a cold `collectEvent` display (subscriber callback invoked on the first ruleset emission, before any query exchange; test/collect-event.test.js:49-55, 071-28 G28-g :363-375) posts `viewCacheCold === true`.
- **AC5 (end-to-end offline):** host plus connector with fake Alloy: the first page display notification makes fake Alloy receive the default-query options; the second does not. The fake Alloy must, on receiving `defaultPersonalizationEnabled:true` in the first call, emit an intercepted fetch whose request has `query.personalization` (this sets `cacheStartedByCall`, `index.js:2447-2453`); otherwise both notifications would be marked.

**Code note (N2).** In `runEntryBody` the code tests `!warm` (where `warm = cacheWarmFor(calledWarm)`), equivalent to `!cacheWarmFor(calledWarm)`, in "Cold means" and D2. The pure-notification test is `isRenderlessNotification(event)` (no scopes, surfaces or explicit `true`); a query-carrying notification is never marked (G37-e, pinned by test).

### Guards (green before and after)

- G37-a warm notification (warm cache, or `cacheStartedByCall`, or an earlier failed query): no `viewCacheCold`, connector options as today.
- G37-b internal `notifyDisplayed`, the redirect display, `push`/`pushCritical` notifications: no mark, no query. A warm `collectEvent` gets no mark.
- G37-c a notification with an apply in flight at call time: no mark (pinned in `test/adobe-071-37-cold-display-notification.test.js`).
- G37-f (formerly AC2/AC4, already pass at base): the connector already forces `defaultPersonalizationEnabled:false` on a pure notification (`connector.js:421`) and forwards `decisionContext`/flags (071-26, 071-30); the host already strips page `viewCacheWarm`/`viewCacheCold` (`index.js:2431-2432`). Pinned as guards.
- G37-d a connector with no `viewCacheCold` keeps `{false, false}` (071-26 R26-5/G26-a unchanged); 071-26/29/30/32/34/35/36 suites unchanged; 071-15 C-A unchanged; 071-15 K1 and 071-28 G28-g assertions unchanged (they get setup-only edits, see Affected tests).
- G37-e no extra egress outside the cold case: a query-carrying notification is not marked (pinned by test); a non-notification event is byte-identical to base (covered by the existing 071-34/071-25/064-32 suites and G37-f).

### Files and lines to change (cites at HEAD `ae012984`)

1. `adapters/eds/index.js`: `withCacheHint` (`:2428`); `collectEvent` call site (`:2104`, passes `{page:true}`); `runEntry` (`:2456-2460`, destructures fixed entry fields: thread the page tag and `noApplyAtCall` to `runEntryBody`); `runEntryBody` (`:2465`, `:2490`); `enqueue` (`:2557`) and entry construction (`:2574-2575`, where `noApplyAtCall` and the tag are stored); `sendOne` (`:2694`); `handle.sendEvent` (`:2722`).
2. `connectors/alloy/connector.js:421-423` (and the `:422` comment).
3. Tests: new `test/adobe-071-37-cold-display-notification.test.js`; setup-only edits to `test/adobe-071-15-collect-event.test.js` and `test/adobe-071-28-configured-direct-render.test.js`; new `test/fixtures/adobe-capture/s4-PENDING-RERECORD.md`. Docs: slice doc, spec index, `CHANGELOG.md`, `lightweight-decisions.md`.

### Affected fixture and tests

- Recorded S4 JSON is **not edited**. Sidecar `test/fixtures/adobe-capture/s4-PENDING-RERECORD.md` states: the recorded S4 stays valid for the warm/internal display; a page-called cold notification has no recording; the request shape here is offline-derived; **re-recording S4 as-is reproduces the same two POSTs and cannot capture the new cold request**, so capture needs a new or modified page-called cold-notification scenario; the live run is pending explicit owner go. The note holds no IDs, cookies or tokens. It is scanned: `rig/fixture-credentials.mjs:142` (FIXTURE_ROOTS includes `test/fixtures`) via `rig/fixture-checks.test.mjs:73` reads all files including `.md`; `rig/adobe-release-check.mjs:94` filters `.json` only.
- `test/adobe-b4-personalization.test.js` AC3 S4 replay (real Chromium, held, excluded from `oracle.sh`) is expected unaffected (internal warm displays unchanged); stays held, not claimed green.
- Existing tests whose **setup** must change (assertions untouched), both because D1 marks `collectEvent` and their fake worker never models the query exchange stock would have had, leaving the host cache cold:
  - `test/adobe-071-15-collect-event.test.js` K1 (`it` at `:178-186`; `:79` is the describe, boot `:44`, `collectOf` `:49`): inside that `it`, not the shared boot, before the collect, deliver a query exchange so the host cache is warm (the same exchange `cacheViewPropositions` `:2064` consumes). Setup-only: K1 pins callback arity/identity and that a display collect carries no hint, which holds when warm.
  - `test/adobe-071-28-configured-direct-render.test.js` G28-g (`:363-395`): emit the query response before the `ruleset-items` decisions. Setup-only: it pins the stock descriptor and result, unchanged.
  - Neither is a no-query parity pin. No offline test relies on the old S4 recording for the cold shape; if one appears at RED it is marked pending re-record, never fabricated.

### Residuals (out of scope, said out loud)

1. ~~The cold query's propositions are neither returned nor rendered nor delivered (`ctx` is null, `decisions = []`); `renderDecisions:true` on a cold notification does not render. Request shape only.~~ **Closed by 071-49.**
2. An apply in flight at call time gives no query (conservative, no reordering).
3. `push`/`pushCritical` cold notifications are not marked.
4. Live request shape unverified; live re-record is approved and scheduled for the next release live check (owner decision sha256 57055493…, outside the repo).
5. R-G done (071-35), R-E done (071-36); R-F and other carried items unchanged. 304 required / 0 accepted unchanged; no acceptance credit.

### Holds

No live, browser, real-SDK, download, re-record, push or PR work. Fixtures and fakes only.

---
status: IN_PROGRESS
frame_review: false
dependencies: [071-24, 071-26, 071-29, 071-30, 071-32, 071-34, 071-36]
last_verified: 2026-12-11
---

## Slice 071-37 — a page-called display notification on a cold view cache sends stock's default personalization query (R-D(b))

**Goal:** (Status: frame, base `ae012984803a4de7c59ce6144b6a7ea8f873f732` on `vendor-adobe`.) Owner decision (user-directed, verbatim, `owner-decisions-post-071-34.md`, sha256 `a8df171e…8555b`): "R-D(b) cold display-notification query: (b) FIX, going against C18's recommendation. The owner accepts the new egress and that the 064-20 S4 fixture will need a live re-record later. Do everything offline now: the code and tests, plus a clearly marked pending-re-record note on the affected fixture. The live re-record itself is NOT started by this decision; when it's ready, report it as its own blocker and I'll get explicit owner go for that live run."

**Plain summary.** When a page calls `alloy("sendEvent")` with a display notification and nothing has been fetched yet, stock Alloy also asks the server for personalization (a default query). Airlock sends only the notification. The fix: for that one case, the host marks the call cold and the connector turns the default query on. Warm calls, host-internal displays and everything else stay as they are. This is new egress, accepted by the owner. Tradeoff: the cold query's answer is not rendered or returned (residual 1); only its request shape matches stock.

### Stock evidence (carried; pinned alloy `a175b806`; stock source is not available offline, so none of it is re-verified)

- slice-24:54 (R-D(b)): stock treats a display notification on a cold cache as a default query (`Personalization/createComponent.js:46-105`, `createPersonalizationDetails.js:120-135`). Background: slice-26:42, slice-29:42, `queue-screen-071-34.md`.
- slice-25:16, slice-19:24: the query is sent when `decisionScopes` or `surfaces` are given, or `shouldRequestDefaultPersonalization` holds. That is true when `defaultPersonalizationEnabled` is `true`, or when the cache is uninitialized and the flag is not `false`. A `null` flag is treated as unset (slice-29/30).
- slice-25:16: the cache-start flag is written (`createViewCacheManager.js:51`) before the request, so a failed query still warms it.
- The 064-20 recorded S4 (`test/fixtures/adobe-capture/s4-*.json`: base, repeat, active-base, active-repeat) is POST 1 boot, POST 2 the page view with its query, POST 3 stock's own internal display notification with no `query`. POST 3 is internal and warm, so it does not contradict this fix. **No recording exists of a page-called cold notification.**
- Unverified offline: the live request bytes of a cold notification. The claim here is the Alloy options shape that makes the real SDK build a query, never recorded bytes.

**Cold means** (all must hold at the moment the page calls `sendEvent`/when the entry runs): the call is a pure proposition notification (`isPropositionNotification`, no scopes, no surfaces, no explicit default flag; `carriesPersonalizationQuery` false); the host view cache is not warm (`!cacheWarmFor(calledWarm)`); no query has yet been sent by any call (`!cacheStartedByCall`); and no `applyResponse` was in flight when the call was made.

**Request shape stock sends** (what real Alloy builds from `defaultPersonalizationEnabled:true`; unrecorded): `events[0].xdm` is the notification XDM (event type, propositions); `events[0].query.personalization = { schemas: [...], decisionScopes: ["__view__"], surfaces: [page surface] }`. `sendDisplayEvent` stays `false` (071-29/32: no extra display event rides this call). Page flags: an explicit `defaultPersonalizationEnabled:false` wins (no query); `true`/scopes/surfaces already go to the query branch (`connector.js:419`); `null`/absent means unset.

### Current behavior (airlock, cites at HEAD `ae012984`)

- `connectors/alloy/connector.js:419` `notification = isPropositionNotification(options.xdm) && !carriesPersonalizationQuery(params)`; `:421-423` the notification branch forces `personalization = { defaultPersonalizationEnabled: false, sendDisplayEvent: false }`, then keeps the 071-26 `decisionContext` and 071-30 non-boolean flag forwarding; `:461` the 071-34 cold override applies only to the else (query) branch; `:493` `decisions = notification ? [] : …`. The comment at `:422` ("recorded S4 2nd POST") over-generalizes: it holds for the warm/internal case only.
- `adapters/eds/index.js:2428-2434` `withCacheHint` returns early for any notification descriptor (strips page-supplied `viewCacheWarm`/`viewCacheCold`, adds none), so the connector never sees a cold mark for a notification. `:2439` `cacheWarmFor`, `:2442` `cacheColdFor`, `:2445-2455` `cacheStartedByCall` latch. `:2465` `runEntryBody` (hint at `:2490`). `:2557` `enqueue`: renderless notifications are not gated behind in-flight applies. `:2615` `isNotificationDescriptor`.
- `sendOne` (`:2692`) is the page `sendEvent` path (`:2722`, `origin:"direct"`) **and** the `collectEvent` path (`:2104`); `push`/`pushCritical` (`:2788/:2792`) are direct too. Host-internal displays use `notifyDisplayed` and the redirect display (`front`, `documentUnloading`).
- `cacheViewPropositions` (`:2058`) caches view propositions from any intercepted exchange with `query.personalization`, so the cache warms from a cold notification's response.

### Decisions (settled here; nothing is decided at RED)

- **D1 (scope).** Only a page `handle.sendEvent` call (`:2722`) is marked. Not `collectEvent` (stock's `collectEvent` goes through `collect`, no query; the prototype showed 071-15 K1 and 071-28 G28-g would otherwise break), not `push`/`pushCritical` (Airlock-only, not a stock command), not `notifyDisplayed`, not the redirect display.
- **D2 (host).** `sendOne(options, { page: true })` is passed only from `handle.sendEvent`; it tags the entry. `enqueue` records `noApplyAtCall = applies.length === 0` at call time. In `runEntryBody`, for a notification descriptor with the tag, `noApplyAtCall`, `!warm`, `!cacheStartedByCall`, `withCacheHint` adds `viewCacheCold:true` (page-supplied hints are still stripped first). Every other notification gets no hint, as today.
- **D3 (connector).** In the pure-notification branch, `defaultPersonalizationEnabled` is `params.viewCacheCold === true` (page-explicit `false` is impossible here: the host strips `viewCacheCold` from page input, and an explicit page `false` is read first: if `personalization.defaultPersonalizationEnabled === false`, it stays `false`). `sendDisplayEvent:false`, `decisionContext`, non-boolean flags, empty boot scopes and `decisions = []` are unchanged.
- **D4.** No new message type, capability or contract; `viewCacheCold` is reused (071-34). Decision record: one entry in `docs/decisions/lightweight-decisions.md` (owner decision, egress-affecting, no new contract). No ADR.
- **D5 (parity).** Nothing beyond stock's query is added: no render, no return of the result's propositions, no delivery.

### Acceptance criteria (each fails at base by assertion)

- **AC1 (connector):** a notification with `viewCacheCold:true` reaches fake Alloy with `personalization.defaultPersonalizationEnabled === true` and `sendDisplayEvent === false`.
- **AC2 (connector):** same with a page `personalization.defaultPersonalizationEnabled:false` gives `false`; `decisionContext` and a non-boolean flag still forward.
- **AC3 (host):** the first page `sendEvent` display notification on a fresh handle posts an `event` message with `params.viewCacheCold === true`.
- **AC4 (host):** page-supplied `viewCacheCold`/`viewCacheWarm` on a notification are stripped on warm cases; the mark never comes from the page.
- **AC5 (end-to-end offline):** host plus connector with fake Alloy: the first page display notification makes fake Alloy receive the default-query options; the second does not (the first response warmed the cache).

### Guards (green before and after)

- G37-a warm notification (warm cache, or `cacheStartedByCall`, or an earlier failed query): no `viewCacheCold`, connector options as today.
- G37-b internal `notifyDisplayed`, the redirect display, `collectEvent`, `push`/`pushCritical` notifications: no mark, no query.
- G37-c a notification with an apply in flight at call time: no mark.
- G37-d a connector with no `viewCacheCold` keeps `{false, false}` (071-26 R26-5/G26-a unchanged); 071-26/29/30/32/34/35/36 suites unchanged; 071-15 K1/C-A and 071-28 G28-g unchanged.
- G37-e no extra egress outside the cold case: a non-notification event and a query-carrying call are byte-identical to base.

### Files and lines to change (cites at HEAD `ae012984`)

1. `adapters/eds/index.js`: `withCacheHint` (`:2428`), `runEntryBody` (`:2465`, `:2490`), `enqueue` (`:2557`), `sendOne` (`:2692`), `handle.sendEvent` (`:2722`).
2. `connectors/alloy/connector.js:421-423` (and the `:422` comment).
3. Tests: new `test/adobe-071-37-cold-display-notification.test.js`. Docs: slice doc, spec index, `CHANGELOG.md`, `lightweight-decisions.md`.

### Affected fixture and tests

- Recorded S4 JSON is **not edited**. Its warm/internal POST 3 stays valid. A sidecar `test/fixtures/adobe-capture/s4-PENDING-RERECORD.md` states: a page-called cold notification has no recording; the request shape here is offline-derived; a live capture is pending explicit owner go. Nothing scans that directory.
- `test/adobe-b4-personalization.test.js` AC3 S4 replay (real Chromium, held, excluded from `oracle.sh`) is expected unaffected (internal warm displays unchanged); it stays held, not claimed green here.
- A prototype run found two existing offline tests that a broader (unscoped) mark would break (071-15 K1, 071-28 G28-g); D1 keeps them untouched. No offline test relies on the old S4 recording for the cold shape, so none needs marking; if one appears at RED it is marked pending re-record, never fabricated.

### Residuals (out of scope, said out loud)

1. The cold query's propositions are neither returned nor rendered nor delivered (`ctx` is null, `decisions = []`); `renderDecisions:true` on a cold notification does not render. Request shape only.
2. An apply in flight at call time gives no query (conservative, no reordering).
3. `push`/`pushCritical` cold notifications are not marked.
4. Live request shape unverified; live re-record is its own blocker needing explicit owner go.
5. R-G done (071-35), R-E done (071-36); R-F and other carried items unchanged. 304 required / 0 accepted unchanged; no acceptance credit.

### Holds

No live, browser, real-SDK, download, re-record, push or PR work. Fixtures and fakes only.

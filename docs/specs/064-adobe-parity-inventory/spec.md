---
status: DONE
skill: jig:spec-workflow
use_cases: [UC-2, UC-7, UC-8, UC-10]
---

# Spec 064: Adobe parity inventory (Alloy 2.31.1)

> Frozen inventory and capture plan. Written 2026-11. Pinned to Alloy 2.31.1.
> Definition of done: [ADR-0061](../../decisions/adr-0061-definition-of-done-vendor-compatibility.md). Not re-opened here.
> Adoption path: [ADR-0038](../../decisions/adr-0038-reframe-onto-adobe-first-compatibility.md). Acceptance boundary: [ADR-0039](../../decisions/adr-0039-airlock-boundary-acceptance.md), partly superseded by ADR-0061.
> Simplified 2026-11-13 against the Alloy 2.31.1 source (tag `@adobe/alloy@2.31.1`, commit a175b806), owner-approved. The source and the pinned bundle were only read, never executed.
> Sister specs: 065 (Google inventory) and 066 (Meta inventory) are reserved. This spec creates no 067+ specs; build work is an ordered slice list (section 8).

## 0. Summary for the owner

This spec turns "Adobe compatibility" into a list we can build against. It pins Alloy 2.31.1, lists every behavior we owe, and plans one capture session that records the real tag so each slice can be proven against recordings.

No captures, live vendor calls or production probes run until you approve it. Two read-only or tooling tasks (T2, B0) may start before.

It also retires the old plan. Specs 052 to 057 were unsliced outlines. Spec 051 carried a stock baseline and an 8-hour spike that ADR-0061 makes unnecessary. Section 7 closes or reframes each one, and section 8 gives two pre-capture tasks, the capture session, and eight slices (B1 to B8), each sized for one fresh session and ordered by bridge surface.

The main tradeoff is front-loading. We spend one capture session before any slice. In exchange, every slice has fixtures, and the pilot (capture session plus slice B1) tells us if the corpus was complete.

The Alloy source made the plan smaller. The command list is closed from source, the field rules are seeded from source (recordings confirm them), and twelve build slices became eight. D1 to D7 were made on 2026-11-12 and D8 on 2026-11-13. All are in section 11.

## 1. Scope and frozen inventory rules

- Pin: Alloy **2.31.1**, SHA-256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`, 152,336 bytes. ACDL 3.0.1. `aem-martech` at `1aa3dee3c4791636efa9ad2994342f861c8e149b`. The reference trailing-LF difference stays disclosed.
- Frozen per ADR-0061 point 3. A later discovery goes to the next Alloy version unless it breaks a covered row. A missing capture for an inventoried behavior is a gap we fill in this session.
- Class for every row: `worker-native` (runs in the chamber unchanged), `mediated` (needs a capability-bridge call), `host-side` (stays on the main thread), `incompatible` (stated, with reason), `live-only` (cannot be fixture-proven, tagged up front).
- Each row has an owning slice (section 8). A row without an owner is a defect in this spec. An owner is a slice, or task T2 for rows still being closed.

## 2. Inventory

### 2.1 Commands

Read from the Alloy 2.31.1 source and checked against the pinned bundle: **17 commands**, 2 core and 15 from components. The list is closed. Earlier "two identifier-referenced commands" were not commands. They are the registry destructure `{commands, lifecycle}` and the `getLibraryInfo` result key. Only Context, DataCollector, Identity and LibraryInfo are required in custom builds. The other 11 components are optional (`scripts/alloyBuilder.js`), and all 15 command-bearing components are in `alloy.min.js`. Audiences, ActivityCollector, Advertising and Context add no commands.

| # | Command | Component | Initial class | Slice | Notes |
|---|---|---|---|---|---|
| 1 | `configure` | core | mediated | B1 | Unknown option keys throw (`core/buildAndValidateConfig.js:17`). Options subset recorded |
| 2 | `setDebug` | core | worker-native | B1 | Debug flag in sessionStorage (`com.adobe.alloy.instance.<name>.debug`) |
| 3 | `sendEvent` | DataCollector | mediated | B3 | XDM, data, `renderDecisions`, `decisionScopes`, `mergeId`, `edge.hostname` override |
| 4 | `applyResponse` | DataCollector | worker-native | B3 | Consumes a stored response. Site-callable via `handle.command` (064-26) |
| 5 | `getIdentity` | Identity | mediated | B3 | ECID rule in 4.6. Site-callable via `handle.command` (064-26) |
| 6 | `appendIdentityToUrl` | Identity | worker-native | B3 | Pure function of ECID, URL, org ID and time (`Identity/appendIdentityToUrl/injectAppendIdentityToUrl.js:32`). Not host-side. Site-callable via `handle.command` (064-26) |
| 7 | `getLibraryInfo` | LibraryInfo | worker-native | B3 | Version string equals 2.31.1. S1 calls it as the self-enumeration check. Site-callable via `handle.command` (064-26) |
| 8 | `setConsent` | Consent | mediated | B3 | Endpoint `privacy/set-consent` (`Consent/createConsentRequest.js:20`) |
| 9 | `createEventMergeId` | EventMerge | worker-native | B3 | uuid (`EventMerge/createEventMergeId.js:17`). Site-callable via `handle.command` (064-26) |
| 10 | `applyPropositions` | Personalization | host-side | B4 | DOM rendering. Built in 064-20 (differential vs stock); parity for these paths with 064-29 DONE; edge cases in 064-32 (064-32 closeout: all four required reviews pass (final compliance, craft and architecture at `eb0314ca`, reconciliation at `82c04b8c`); current lifecycle state is the slice frontmatter; landing pending; SPA view cache closed in 064-23, redirect display closed in 064-24, interact notification closed in 064-25, `applyResponse` view cache, `track` wait for deliveries and warmed redirect closed in 064-28; `track` waiting on a redirect display's send, first push and queue ordering closed in 064-29) |
| 11 | `evaluateRulesets` | RulesEngine | worker-native | B4 | Reads non-standard window props (see 2.2). 064-20: runs in the chamber, rig-reachable only: the owner kept it out of the `handle.command` allowlist (ADR-0063) |
| 12 | `subscribeRulesetItems` | RulesEngine | worker-native | B4 | Function-valued `callback` (B3 decides). 064-20: mediated as data, built |
| 13 | `createMediaSession` | StreamingMedia | incompatible until proven | B6 | Function-valued `getPlayerDetails` |
| 14 | `sendMediaEvent` | StreamingMedia | incompatible until proven | B6 | |
| 15 | `getMediaAnalyticsTracker` | MediaAnalyticsBridge | incompatible until proven | B6 | |
| 16 | `sendPushSubscription` | PushNotifications | incompatible until proven | B6 | Needs a separate service-worker build, not in `alloy.min.js` |
| 17 | `sendConversationEvent` | BrandConcierge | incompatible until proven | B6 | Streaming fetch; function-valued `onStreamResponse` |

The 6 function-valued options (`onBeforeEventSend`, `clickCollection.filterClickProperties`, `onBeforeLinkClickSend`, `subscribeRulesetItems.callback`, `createMediaSession.getPlayerDetails`, `sendConversationEvent.onStreamResponse`) are decided inside B3, not here. Note: the `onBeforeLinkClickSend` deprecation message names `filterClickDetails`, but the validator key is `filterClickProperties`. We use the validator key.

**Decided in 064-19 (2026-11-20):** `onBeforeEventSend`, `filterClickProperties`, `onBeforeLinkClickSend`, `createMediaSession.getPlayerDetails` and `sendConversationEvent.onStreamResponse` are **incompatible as functions** (they cannot cross the airlock and the chamber has no site code or DOM); each has a data-form equivalent on the main thread, see the slice 064-19 notes. `subscribeRulesetItems.callback` is **mediated as data** (results delivered through the `decisions` capability, no function). 064-20 and 064-22 cite that table.

**Amendment (064-20, 2026-11-20; 064-24 hand-offs to 064-28: redirect display `track` wait, warmed view-scoped redirect):** B4 built rendering, prehiding, link-click collection and ruleset data delivery, proven by differentials against stock Alloy 2.31.1, but the s2.2 Personalization and SPA-view Lifecycle rows are **not parity**: SPA view cache and first-event-only `decisionScopes` (closed in 064-23, 2026-11-20), redirect display notification (closed in 064-24, 2026-11-20), interact notification shape (closed in 064-25, 2026-11-20). 064-29 (DONE, 2026-11-20) closed the first push after `applyResponse`, so 064-15 may report these rows as parity. 064-32 (closeout: all four required reviews pass (final compliance, craft and architecture at `eb0314ca`, reconciliation at `82c04b8c`); current lifecycle state is the slice frontmatter; landing pending) covers the first push query edge cases (invalid surfaces and scopes, notification-shaped push with scopes, placement scopes spent by `applyResponse`, call order). Still open: a notification-shaped push does not deliver its decisions to the page, the page's default `web://host/` surface differs in the query, and three smaller gaps are carried (see the 064-32 Findings).

**Amendment (064-19, 2026-11-20):** rows 3, 5 and 8 run in the chamber (worker-native) with egress still mediated by the seal; row 12 `subscribeRulesetItems` is `mediated as data` (callback). Rows 4 to 7 and 9 are site-callable through `handle.command` since 064-26 (ADR-0063); `evaluateRulesets` stays rig-only.

### 2.2 Other rows

| Area | Rows | Initial class | Slice |
|---|---|---|---|
| Network | Endpoints `interact`, `collect`, `privacy/set-consent`, `identity/acquire`. Default `edgeDomain` is `edge.adobedc.net`; demdex is used only for the first identity call when third-party cookies are on and the UA is Chrome. Location-hint path segment, `configId` override, Assurance `adobeAepValidationToken` query, request body shape, query string, headers. Each request gets a request-level class: `always`, `conditional` (with its rule), or `volatile`. Endpoint presence, multiplicity and redirects are classed too | mediated | B2 |
| Transport | The fetch init (`credentials: include`, `cache: no-cache`, `referrerPolicy`) is dropped by the bridge today. `sendBeacon` is denied. ID-sync and URL-destination pixels and script or iframe loads are inert | mediated | B2 |
| Response handling | The SDK consumes 8 handle types: `state:store`, `identity:result`, `identity:exchange`, `personalization:decisions`, `activation:push`, `activation:pull`, `media-analytics:new-session`, `brand-concierge:conversation`. Any other type is ignored by the SDK. The Edge also returns types the SDK ignores, so the "unknown handle" rule (section 6) uses the 8 consumed types plus the ignored types observed in capture. `redirect` is a proposition item schema, not a handle type. The response exposes payloads, errors, warnings and the `x-adobe-edge` header | worker-native | B2 |
| Storage | `kndctr_<org>_{identity,consent,cluster,bc_session_id,advertising}` cookies, `AMCV_<org>`, `s_ecid`, `mboxEdgeCluster`, probe cookie `com.adobe.alloy.getTld`. localStorage and sessionStorage under `com.adobe.alloy.` (`validation.clientId`, `<org>.consentHashes.*`, `instance.<name>.debug`, and the optional `decisioning.events`, `clickData`, `pushNotifications.*`). Before-state is seeded by replay (D8, ADR-0061 point 1) | mediated | B1 |
| Identity | ECID mint, `identityMap`, CORE namespace, `idMigrationEnabled`, third-party ID sync, `?adobe_mc` | mixed | B3 |
| Consent | `defaultConsent`, `in`/`out`/`pending`, IAB TCF 2.0 and `adobe`/`gpc` standards. Airlock's hold is a deliberate exception (D8); fixtures supply the recorded consent state | mediated | B3 |
| Context | `context` option. Default is stock `[web, device, environment, placeContext]` (D8), fed by real host values. The shim values (`airlock.example`, 1280x800, `en-US`) go away. A reduced `context` is a site opt-in. Mediated, shim-fed today, not worker-native. RulesEngine reads `window.title/url/referrer/height/width`, which are undefined on a real Window, so the shim must not define them | mediated | B1 |
| Personalization | Proposition types: HTML content, JSON content, DOM action set, redirect, rule set, Target activity. Rendering, `renderDecisions`, `prehidingStyle`, click and display notifications | host-side | B4 (built in 064-20; SPA view cache closed in 064-23; redirect display closed in 064-24 (stock-verified synthetic redirect answer; bounded wait then navigate when the display is held or failed, where stock does not navigate on failure; renders only the redirect, as stock `onlyRenderThis`); interact notification closed in 064-25 (merged click event, `viewName`, AJO auto-collect, full-body compare); `applyResponse` view cache, warmed redirect closed in 064-28 (`track` waiting on the display send, 064-29 AC3); first push after `applyResponse` closed in 064-29; first push query edge cases are in 064-32 (current lifecycle state is the slice frontmatter; all four required reviews pass; landing pending)) |
| Lifecycle | Page view, SPA view change (`viewStart`), link-click collection (capture-phase document listener) | mixed | B3, B4 (link-click built in 064-20; SPA view cache and first-event-only `decisionScopes` built in 064-23; `applyResponse` warms the cache in 064-28; first push after it closed in 064-29) |
| Errors | Failed network, non-200, malformed response, consent pending queue | worker-native | B2, B3 |
| Launch and `aem-martech` | `aem-martech` plugin API, ACDL 3.0.1 data-layer events, Launch extension bridge | host-side (verdict: wrapper inside ADR-0063, no shipped page global, measured through a test-only shim, 064-21 2026-11-20; product path = Airlock-native martech library, owner decision 2026-11-20; Launch bridge `live-only`, no property exists) | B5 |
| Components outside the default surface | Audiences (activation pixels), Advertising (iframe, `message` listener, ID5 script), ActivityCollector config, BrandConcierge (streaming fetch, `bc_session_id` cookie), Media, Push | live-only or incompatible, decided in B6 | B6 |
| Debug | Adobe Assurance. The request side is page input (`adb_validation_sessionid` in `location.search` plus localStorage `validation.clientId`), so it can be fixtured. Only the session itself is live-only | mixed | B6 |

The chamber header comment names `@adobe/alloy@2.35.0` and "766 KB". The pinned bundle is 2.31.1 and 152,336 bytes. B1 fixes the comment.

Every row gets a one-line fixture reference once the capture session finishes. Unknown rows found during capture are added to this table before the freeze commit. After that commit the table is frozen.

### 2.3 Field-rule table (seeded from source)

Each rule cites its source `path:line` (Alloy 2.31.1 source, `packages/core/src/`) and the byte offset of the matching literal in the SHA-pinned bundle (first occurrence). Recordings confirm the rules, and the held-out check (4.7) stays. B0 loads this table into the comparator.

| Field | Class | Rule | Source | Bundle offset |
|---|---|---|---|---|
| URL template, action | fixed | `https://<edgeDomain>/<edgeBasePath>/v1/<action>?configId=<id>&requestId=<uuid>`; action is `interact` or `collect` | `core/edgeNetwork/injectSendEdgeNetworkRequest.js:70-93` | `edge.adobedc.net` 43458, `edgeBasePath` 43477 |
| `interact` vs `collect` | input-derived | Chosen by whether the request expects a response | `utils/request/createDataCollectionRequest.js:55-65` | `interact` 26761, `collect` 26751 |
| `requestId` | generated | uuid | `utils/request/createRequest.js:54` | `requestId` 25290 |
| Fetch init | fixed | `credentials`, `cache: no-cache`, `referrerPolicy` | `core/network/requestMethods/injectSendFetchRequest.js:15-22` | `"no-cache"` 43913, `credentials` 43924, `referrerPolicy` 43999 |
| `Content-Type` | fixed | `text/plain; charset=UTF-8` | `core/network/requestMethods/injectSendFetchRequest.js:20` | 43971 |
| `implementationDetails` | fixed | name `https://ns.adobe.com/experience/alloy`, version, environment `browser` | `components/Context/implementationDetails.js` | name 32155, `implementationDetails` 32126, `"2.31.1"` 29496 |
| `timestamp` | generated | ISO time | `components/Context/index.js:46` (required contexts) | `timestamp` 29478 |
| `meta.state.cookiesEnabled` | fixed | `true` | `core/createCookieTransfer.js:33` | `cookiesEnabled` 45827 |
| `meta.state.entries` | input-derived | Transferable cookies; present only when the edge is not first-party | `core/createCookieTransfer.js:20-56` | `meta` 20723 |
| `meta.queueTimeMillis` | generated | Time spent queued | `core/edgeNetwork/injectSendEdgeNetworkRequest.js:128` | 49380 |
| `query.identity.fetch` | fixed | `[ECID]`, plus `CORE` when third-party cookies are on and the UA is Chrome | `components/Identity/injectAddEcidQueryToPayload.js:22-26` | `identity:result` 35947 |
| ECID | server-context-derived on fresh, input-derived on returning | Minted by the first response | `components/Identity/` | `identity:result` 35947 |
| `web.webPageDetails.URL` | input-derived | `location.href` | `components/Context/injectWeb.js` | `webPageDetails` 21441 |
| `web.webReferrer.URL` | input-derived | `document.referrer` | `components/Context/injectWeb.js:20` | 29826 |
| `environment.browserDetails.viewportWidth/Height` | input-derived | `documentElement.clientWidth/Height` | `components/Context/injectEnvironment.js:25` | 30580, 30674 |
| `device.screenWidth/Height`, orientation | input-derived | `screen` | `components/Context/injectDevice.js:62` | 29984, 30026 |
| Client hints | input-derived | `navigator.userAgentData` | `components/Context/` | 31390 |
| `placeContext.localTime`, `localTimezoneOffset` | generated, input-derived | Local time and `getTimezoneOffset()` | `components/Context/injectPlaceContext.js:20` | 31246, 30815 |
| `Accept-Language` | browser-set | Alloy never reads `navigator.language` | not in source; absent from bundle | none |
| `eventMergeId` | generated | uuid | `components/EventMerge/createEventMergeId.js:17` | 33556 |
| `adobe_mc` | input-derived | Query-string identity param | `constants/queryStringIdentityParam.js:13` | 38166 |
| `adobeAepValidationToken` | input-derived | From `adb_validation_sessionid` in `location.search` and localStorage `validation.clientId` | `utils/request/createGetAssuranceValidationTokenParams.js:40` | 44761, 44590 |
| Consent endpoint | fixed | `privacy/set-consent` | `components/Consent/createConsentRequest.js:20` | 65286 |
| Identity endpoint | fixed | `identity/acquire` | `components/Identity/getIdentity/createIdentityRequest.js:20` | 36138 |
| Apex probe cookie | generated | `com.adobe.alloy.getTld` | `utils/getApexDomain.js:16` | 6301 |
| Caller-supplied | caller-supplied | `xdm`, `data`, `type`, `mergeId`, `decisionScopes`, `renderDecisions`, overrides | `components/DataCollector/index.js:53` | `decisionScopes` 32861 |
| `x-adobe-edge` header | server-context-derived | Region id | `core/injectCreateResponse.js:58` | 48404 |

Offsets in the pinned bundle: `edgeDomain` at 43424 (its default value `edge.adobedc.net` starts at 43458), the `"kndctr"` literal at 6316 (the `kndctr_<org>_<name>` builder `K` is at 6348; 18013 is the decoder's "Malformed kndctr cookie" error message), and `AMCV_` at 36787. A literal that is absent from the bundle (`navigator.language`, `Accept-Language`) is itself a rule: Alloy does not set or read it.

## 3. Adoption path (ADR-0038)

1. Investigate an Airlock-backed `aem-martech` adoption path. Slice B5 owns this. The decision output is one of: drop-in, wrapper, or not viable, with the evidence.
2. Reach full pinned Alloy.js compatibility, row by row, with the fixtures from section 5.
3. Validate Adobe workflows (spec 056 outline). Under ADR-0039 downstream reporting stays a nonblocking follow-up.
4. SDK boot alone is never product proof.

## 4. Capture session plan (ADR-0061)

One session, run by agents on the owner's standing approval for test-only scripted captures (ADR-0061 point 6). Owner sessions are only for settings changes and the normal-browser capture. Production sites and real-user data keep the old gates (section 9).

### 4.1 Positive control first (point 8)

The session starts by recording at least one complete native beacon with the exact capture setup:

- fresh profile (section 4.2), desktop Chromium, **headed or headless stated per run in the manifest**;
- full request and response fan-out: every request the tag makes (edge `interact`, `collect`, any identity sync, any Analytics receipt), with headers, body, status and response body;
- Adobe's prior finding (R-014 ~1132-1183): HeadlessChrome was classed as bot traffic and returned no Analytics receipt, while headed returned the ordinary one. So the positive control runs headed first, then headless. If they differ, headed is the capture mode and the difference is a recorded row.
- Capture mode rule: the mode whose control shows the full fan-out (including the Analytics receipt) is the capture mode. If both do, headed is used. The escalation ladder (ADR-0061 point 8: headless, headed, owner's normal browser, then `blocked`, never synthetic) applies only when a run produces no traffic or no receipt.
- If the control cannot be recorded, nothing else is captured.

Served-script drift probe (ADR-0061 point 10): not applicable to the script, because the Alloy bundle is SHA-pinned (section 1). The same-day noise floor is taken as three same-day loads of S1 (base plus two repeats) before any other state counts, then the day-2 loads in S11.

### 4.2 Test identities and profile (point 5)

- Only two owned test-account IDs are committed: the Adobe org ID (`DEADBEEFDEADBEEFDEADBEEF@AdobeOrg`) and the datastream ID (`23190fa7-9e6b-4250-b87b-abcdc8ebc297`). Both are visible in every Edge request. The Analytics report suite, Target property token, Target environment ID and Launch property stay out of the public repo and are written as labels (D9). Nothing from a customer or production tenant. Redacted, see bug 013: the owner decision "redact" supersedes the commitment of the real org ID; the value shown is a placeholder.
- Reference site: the owned EDS test site and local harness only.
- Fresh Chromium profile created for this session, never logged in to any vendor, separate from the owner's console session. One new profile per "fresh" recording; one reused profile per "returning" recording.
- Pre-commit check, added before the first capture is stored: it rejects vendor login or session cookies, bearer and API tokens, Adobe IMS tokens, and VPN or proxy credentials in any staged fixture. It is a test in the repo, runs in `npm test`, and has its own positive and negative cases. It scans request headers, response headers, bodies, and stored cookie and storage dumps.
- The Edge `kndctr_*` and ECID values are test-profile values. They may be committed. Everything else in the cookie jar is checked by name against an allow-list.

### 4.3 Recording set per state (point 1)

Every state is recorded as base plus same-setup repeat. The one-factor-at-a-time (OFAT) variants are recorded for S1 only, because the factors (viewport, locale, referrer, profile kind, edge domain kind) are context or transport fields that do not depend on the command. Each variant has an exact expected difference from base (the table after the factor list). Any other difference is a finding. Consent and datastream variants are their own states (S6, S9). Section 5 is the authoritative per-state matrix. Each recording is:

1. base;
2. same-setup repeat (same profile kind, same inputs; gives the noise floor);
3. one-factor-at-a-time variants:

| Factor | Applies to Adobe? | Why |
|---|---|---|
| Viewport | Yes | Context block carries viewport; Target decisions can key on it |
| Locale and timezone | Yes | Context block and `Accept-Language` |
| Referrer | Yes | Context block and Target audience rules |
| Fresh vs returning profile | Yes | ECID and `kndctr_*` state; see 4.6 |
| Egress region | **Probe once, expected No** | See 4.4 |
| Edge domain kind (first-party CNAME vs Adobe) | Yes (Adobe-specific) | `meta.state.entries` appears only when the edge is not first-party. Record whichever form the adoption site uses |
| Consent state (`in`/`out`/`pending`) | Yes (Adobe-specific) | Changes whether and what is sent |
| Datastream config state | Yes (Adobe-specific) | Section 6 |

Exact expected differences from the S1 base, from source:

| Variant | Expected differing fields | Must not differ |
|---|---|---|
| Viewport | `environment.browserDetails.viewportWidth/Height` and `device.screenWidth/Height` (`injectEnvironment.js:25`, `injectDevice.js:62`) | everything else except the generated fields |
| Referrer | `web.webReferrer.URL` (`injectWeb.js:20`) | everything else except the generated fields |
| Locale | only the browser-set `Accept-Language` header. Alloy never reads `navigator.language` | any body field |
| Timezone | only `placeContext.localTime` and `localTimezoneOffset` (`injectPlaceContext.js:20`) | everything else except the generated fields |
| Fresh vs returning | ECID source (minted vs sent), `query.identity.fetch` and the stored cookies | context fields |

The generated fields (`requestId`, `eventMergeId`, `timestamp`, `queueTimeMillis`) always differ and are compared by shape.

### 4.4 Egress region

ADR-0061 point 1 makes egress region a factor only for Google and Meta, because `dma` is geo-derived. It was never an ADR requirement for Adobe. S13 is an owner-approved extra check (D2), not an ADR obligation. Adobe has no client-side geo-derived field. The Edge Network chooses a region by anycast and `locationHint`, and the SDK stores the hint in `kndctr_*` state. So egress region is **not a recording factor** for Adobe request fields.

It might still change response fields (`locationHint:result`, Target geo audiences, Edge cluster in a response header). One check covers it: a single pair of test captures of the same state, one from the default egress and one from a second region, compared on response fields only. If any response field differs in a way the chamber would need to handle, egress region becomes a factor in the base set. This uses a VPN, so the VPN credential check (4.2) applies and the pair needs the owner to provide the second egress. The owner decided yes (D2, 2026-11-12) and provides the second egress, so S13 runs. If it later becomes unavailable, the row is tagged `live-only: geo` and the gap is stated in the freeze note.

### 4.5 Full stored input state (point 1)

Every fixture stores, in its manifest: URL and referrer, viewport, locale, timezone, egress region, browser name and version, headed or headless, profile kind (fresh or returning), and cookies, localStorage and sessionStorage **before and after** the run. A fixture without that block is rejected by the recorded wire checker (051-07 extension, slice B0).

### 4.6 ECID fresh-vs-returning rule

- A fresh profile has no ECID. The first response mints one. The fixture records the minted ECID as `server-context-derived`, not `fixed`.
- A returning profile reuses a stored ECID from a prior fixture in the same session. Its manifest names the source fixture.
- Never compare a fresh recording with a returning one except as the declared one-factor variant. The comparator treats ECID fields as `server-context-derived` on fresh and `input-derived` on returning.
- The held-out check (4.7) must include one returning-profile recording whose ECID was not used to derive the rule.

### 4.7 Held-out check of derived rules (point 7)

Every field rule we derive (for example "ECID is a 38-digit minted value", "`eventId` is a UUID", "timestamp is within N seconds") is checked against recordings not used to derive it. The held-out set is the second-day drift-probe loads plus at least one extra setup (a different viewport and locale on a fresh profile). A rule that fails the held-out set is rewritten or the field is tagged `volatile` and compared as shape only.

### 4.8 Owner's normal-browser reference capture

The owner does one capture in a normal browser of a state the agents also record. We compare it field by field with the agent recording. Any difference in a fixed or generated field goes to the owner before the freeze commit. The expected explanation is the capture setup, but it is checked, not assumed. A state is never marked `blocked` before a normal-browser try.

### 4.9 Live-only tags

Rows that need something fixtures cannot hold are tagged `live-only` now, with the reason, before capture. Initial list: downstream Analytics reporting (spec 056 follow-up), Target activity serving window (the owned activity is currently inactive; reactivating is an owner settings change), Assurance debug sessions, any geo-dependent response (4.4 if the owner declines the second egress). Live-only rows are checked once at the release check (ADR-0061 point 1).

### 4.10 Browser scope (point 9)

Desktop Chromium only for v1.0. Firefox, Safari, mobile and WebView are out and listed as out in the freeze note.

### 4.11 Pilot definition (point 7)

The pilot is the capture session plus slice B1. We report how many captures B1 needed beyond the corpus. The number is written into this spec at pilot close. If B1 needs more than three extra captures, that is a kill criterion trigger (section 10), not a quiet top-up.

**Pilot result (B1, 064-17):** 0 captures beyond the corpus. Two replay inputs were derived, not captured: the page title (`airlock064-page`, read from the recorded `webPageDetails.name`) and the 15 px classic scrollbar of the headed runs (`innerWidth` is the window width minus 15; CAP finding). One coverage limit is carried, not counted: no fixture has a localStorage or sessionStorage *before*-state, so storage seeding is proven by unit tests only. A fixture with a seeded `consentHashes` key would be the first extra capture if a later slice needs that parity. 064-27 later proved two-load persistence in real Chromium with a SYNTHETIC second-load state (0 extra captures).

The ADR's Google/Meta clean-room risk is **not** tested by this pilot, because Adobe runs the pinned open-source SDK in the chamber.

## 5. Capture corpus (what gets recorded)

| ID | State | Variants |
|---|---|---|
| S0 | Positive control, native beacon | headed, headless |
| S1 | Page view, no consent restriction, fresh. Also calls `getLibraryInfo` (self-enumeration check: version 2.31.1) | base, repeat, viewport, locale, timezone, referrer, edge domain kind |
| S2 | Page view, returning | base, repeat |
| S3 | `sendEvent` with custom XDM and `mergeId` | base, repeat |
| S4 | `sendEvent` with `decisionScopes` and `renderDecisions` | base, repeat; Target activity response (inactive: records the no-decision shape; active: owner reactivates it) |
| S5 | `getIdentity`, `appendIdentityToUrl` | fresh, returning |
| S6 | `setConsent` out, in, pending then in | each with queued events |
| S7 | Link click and SPA view change | base, repeat |
| S8 | Error shapes (blocked network, non-200) | one each, scripted |
| S9 | Datastream config states (section 6.2) | 13 states, S9-00 to S9-12, one per setting group, with S9-11 as the combined-settings state. Each state is recorded once, no repeat (D12) |
| S10 | POC site with pinned `aem-martech` + ACDL + Alloy 2.31.1, no Launch (D10). Compared in 064-21: set-consent, interact and two collects in order; collect bodies by a SYNTHETIC differential | base, repeat |
| S11 | Second-day drift probe | repeat of S1, S3 on day 2 |
| S12 | Normal-browser reference (owner) | repeat of S1 |
| S13 | Egress response-field pair (only if D2 = yes) | default egress vs second region, response fields only |

Estimated size: 48 recordings after T2 and D12 (6.3; T2 first counted 61 with S9 repeats; the earlier estimate was about 45). Kill criterion 4 fires if the session needs more than 60 recordings or more than one owner settings window; the owner proceeded on it under D12.

### 5.1 Capture run order

1. Agent-only states, in this order: S0, three same-day S1 loads, S2, S3, S4 (no-decision shape), S5, S6, S7, S8, S10.
2. One owner settings window: for each S9 setting the owner changes it and says so; the agent polls until the response changes (states that change the response) or waits the propagation time (10 minutes default; the S9-11 batch waits the longest wait seen so far in the window), records once, and logs the change and time in the manifest. D3 (Target reactivation) happens in the same window. S12 is done by the owner in the same window. If the window runs past about 3 h it continues in a second short sitting (D12); that is not a kill.
3. Restore step: the owner restores the datastream to its original settings and the agent records one S1 load to confirm it matches the step 1 recordings.
4. S11 and S13 follow on day 2.
5. Every manifest records the SHA-256 of the Alloy bundle actually loaded. The session aborts on a mismatch with the pin in section 1.

## 6. Datastream and edge configuration (ADR-0061 points 10, 11 analogue)

For Google and Meta the "config" is in the page (`gtag/js?id=`, `signals/config`). For Adobe the page only carries `datastreamId` and `orgId`. The datastream is server-side. It changes responses without changing the SDK or the page.

Datastream settings that change served behavior are listed in the table in 6.1 (36 rows, from T2).

Each setting is listed with its triggering page input (for example Target needs a `decisionScopes` or page-load request; consent handling needs a consent state). A setting is dispositioned "no effect" only if: (a) the check came after a stated propagation wait (default 10 minutes after the owner's change, recorded in the manifest); (b) the Adobe analogue of served config bytes was checked, meaning the full response body and the `handle` set; and (c) the triggering input was present in the request.

Rules:

- **Settings-state list.** S9 records one state per setting above that the owner can change on the owned test datastream. The owner changes settings (owner session, ADR-0061 point 6); agents record.
- **Completeness analogue.** The Google/Meta check compares our inventory against real configs. For Adobe, we compare against the datastream configuration *schema* and the set of `handle` types seen. Task T2 (which also reconciles Adobe's public command list against the 17 source commands) lists every datastream setting from Adobe's public docs and schema only (the agent has no console access; see D6 for an optional owner export of the owned datastream config) and marks each "covered by S9", "affects no wire field we send or receive", or "gap". A gap is filled now or tagged `live-only`.
- **Production probes.** Comparing against real production datastreams needs production-site or tenant access. Production sites stay unapproved, with one exception: the owner's dedicated POC site and datastream (section 9, D4).
- **Point 11 analogue.** Point 11 has no design yet even for Google and Meta. For Adobe the analogue is a visible diagnostic when a response contains a `handle` type or datastream-driven behavior outside the inventory (for example, an unknown `handle.type`). The design is deferred to the same place as Google/Meta and is a listed pilot check: B2 must surface a `handle` type outside the known list as a loud, visible error, never silent. The known list is the 8 types the SDK consumes (2.2) plus the ignored types observed in capture, because the Edge returns types the SDK ignores and a consumed-only list would fire on every response. Design of the user-facing form is left to the point 11 decision; this spec only requires "not silent".

### 6.1 Datastream setting table (T2, 064-02)

Sources, read only: the public Experience League datastream pages (Create and configure datastreams, Configure datastream overrides, Bot detection, Dynamic datastream configurations) and the Web SDK `configure`, `edgeConfigOverrides` and `edgeDomain` pages, read from `AdobeDocs/experience-platform.en` at `eb869b80cc` (2026-11-13). No console access, no live call. The owned test datastream is `23190fa7-9e6b-4250-b87b-abcdc8ebc297` ("Airlock Web Events - Test"), org ID `DEADBEEFDEADBEEFDEADBEEF@AdobeOrg`. The repo is public, so per D9 the report suite, Target property token and Target environment ID are labels (owned test report suite, owned Target property, owned Target environment), not IDs. No Launch property exists. The owner said Analytics and Target are the only services on, so every other service is currently off. Every other value is `confirm at window start`: the agent reads it in the settings window before the first change.

Dispositions:

- **S9-nn**: covered by that S9 state (6.2). The state records the response body and `handle` set, so the finding is whatever the recording shows.
- **no effect (C)**: expected to change no wire field. It is flipped in the combined state S9-11, with a request that carries the triggering input. That gives conditions (a) to (c) of section 6 at once: the propagation wait, the full body and `handle` set, and the trigger present. If S9-11 differs from S9-08, the row is bisected (reserve in 6.3) and the effect becomes an S9 state.
- **gap, live-only**: a downstream object the test org may not have (segments, destinations, decision rules, campaigns) or a command outside the capture corpus is needed to see any effect. Tagged `live-only` per 4.9.

| ID | Setting | Triggering page input | Disposition | Owned value |
|---|---|---|---|---|
| DS-01 | Analytics service | any `interact` or `collect` request | S9-09 | on (report suite below) |
| DS-02 | Analytics report suite ID | any request with Analytics on | no effect (C). Downstream reporting is live-only (4.9) | on (owned test report suite) |
| DS-03 | Analytics Visitor ID namespace | `sendEvent` with an `identityMap` entry in that namespace | no effect (C) | confirm at window start |
| DS-04 | Analytics report suite overrides (list) | page-sent `edgeConfigOverrides.com_adobe_analytics.reportSuites` | no effect (C) | confirm at window start |
| DS-05 | Target service | `sendEvent` with `renderDecisions` or `decisionScopes`, or a page-load request | S9-10 | on |
| DS-06 | Target property token | same as DS-05, activity scoped to a property | S9-02 | on (owned Target property) |
| DS-07 | Target environment ID | same as DS-05 | S9-01 | on (owned Target environment) |
| DS-08 | Target Third Party ID namespace | `sendEvent` with an `identityMap` entry in that namespace | no effect (C) | confirm at window start |
| DS-09 | Target property token overrides (list) | page-sent `edgeConfigOverrides.com_adobe_target.propertyToken` | no effect (C) | confirm at window start |
| DS-10 | Audience Manager service | first request with identity, third-party cookies on, Chrome | S9-03 | off |
| DS-11 | Audience Manager cookie destinations | any request, with a destination and a qualifying trait | S9-04 | confirm at window start |
| DS-12 | Audience Manager URL destinations | same as DS-11 | S9-04 | confirm at window start |
| DS-13 | Experience Platform service | any request | S9-07 | off |
| DS-14 | Experience Platform event dataset(s) | any request with the service on | S9-07 | confirm at window start |
| DS-15 | Experience Platform profile dataset (consent, push token, region) | `setConsent` (S6 inputs) | S9-08 | confirm at window start |
| DS-16 | Mapping schema and Data Prep rules | any request with the service on | no effect (C) | confirm at window start |
| DS-17 | Decision Management (Offer Decisioning) | `decisionScopes` for an offer placement | gap, live-only: needs an owned decision | confirm at window start |
| DS-18 | Edge Segmentation | request for a profile with segment membership | gap, live-only: needs an owned segment | confirm at window start |
| DS-19 | Personalization Destinations | request for a profile mapped to an edge destination | gap, live-only: needs an owned destination | confirm at window start |
| DS-20 | Adobe Journey Optimizer | `decisionScopes` or surfaces for a campaign | gap, live-only: needs an owned campaign | confirm at window start |
| DS-21 | Event dataset overrides (list) | page-sent `edgeConfigOverrides.com_adobe_experience_platform.datasets` | no effect (C) | confirm at window start |
| DS-22 | Adobe Advertising service | Advertising component configured on the page (iframe, ID5 script) | gap, live-only: B6 owns the component | off |
| DS-23 | Event Forwarding service (Launch property, environment) | any request with the service on | no effect (C) | off. Launch property not yet provided |
| DS-24 | Media Analytics | `createMediaSession` (not in the corpus, B6) | gap, live-only: trigger command is outside S1 to S13 | confirm at window start |
| DS-25 | Geo Lookup (country, postal code, state, DMA, city, lat/long) | any request (IP-derived) | no effect (C) | confirm at window start |
| DS-26 | Network Lookup (carrier, domain, ISP, connection type) | any request (IP-derived) | no effect (C) | confirm at window start |
| DS-27 | Device Lookup (keep UA and client hints, device lookup, or none) | any request carrying UA and client hints | no effect (C) | confirm at window start |
| DS-28 | IP Obfuscation (none, partial, full) | any request (IP-derived) | no effect (C) | confirm at window start |
| DS-29 | First Party ID cookie (name) | page sets a cookie with that name | S9-06 | confirm at window start |
| DS-30 | Third Party ID Sync (on, container ID) | first request with identity, AAM on | S9-05 | confirm at window start |
| DS-31 | Container ID overrides (list) | page-sent `edgeConfigOverrides.com_adobe_identity.idSyncContainerId` | no effect (C) | confirm at window start |
| DS-32 | Access Type (mixed, authenticated only) | any unauthenticated Web SDK request | S9-12 | confirm at window start |
| DS-33 | Bot detection rules (IP, IP range, header) | a request that matches a rule (the harness sends a matching header) | no effect (C) | confirm at window start |
| DS-34 | Dynamic datastream configuration rules | an event whose fields match a rule (for example `eventType`) | gap, live-only: rule evaluation has a 25 ms budget and falls back silently. The effects it can route are the service toggles above | confirm at window start |
| DS-35 | Page-sent `edgeConfigOverrides` (`configure`, `sendEvent`, `setConsent`, `getIdentity`, `appendIdentityToUrl`) | `configure` or per-command option; per-service `enabled: false` | S9-00 | not a datastream setting |
| DS-36 | Edge domain (`edgeDomain`: first-party CNAME or Adobe) | `configure` `edgeDomain` | S1 edge-domain-kind variant (4.3), no owner change | Adobe default `edge.adobedc.net`, no first-party CNAME (POC repo opt-in stock entry sets it, `tools/airlock-stock/stock-site.mjs:347` at main 2bd8accf). Page-side, not a datastream setting |

36 rows: 24 service rows (DS-01 to DS-24), 10 advanced rows (DS-25 to DS-34), 2 page-side rows (DS-35, DS-36). Explicit non-rows, each with its reason:

- Name, description, datastream ID (it is the page input `datastreamId`), sandbox and permissions: no served behavior.
- Datastream-level consent handling, listed in the earlier version of this section: the public docs have no such setting. Consent is page-side (`defaultConsent`, `setConsent`, S6), and its only datastream effect is the AEP profile dataset (DS-15).
- `defaultConsent`, `thirdPartyCookiesEnabled`, `idMigrationEnabled`, `targetMigrationEnabled`, `context`, `edgeBasePath` and the other `configure` options: page-side, owned by B1 and B3.
- Dynamic datastream rules and client overrides exclude each other per event (Adobe docs). An event with `edgeConfigOverrides` skips the rules silently. S9-00 therefore never exercises DS-34.

### 6.2 Settings window checklist (ordered)

Order rule: each state changes one setting (or one tightly paired pair) from the state before it, and nothing is reverted until the restore step, except that S9-03 restores the two Target changes of S9-01 and S9-02. That is one propagation wait per change. Dependencies set the order (ID sync needs Audience Manager; profile dataset needs the AEP service; the no-effect rows need their service on and their trigger present), so the service-off states come after S9-11.

| State | When | Owner change | Rows |
|---|---|---|---|
| S9-00 | agent only, before the window, no wait | none: the page sends `edgeConfigOverrides` with `enabled: false` for Target and Analytics (no IDs) | DS-35 |
| window start | | Agent reads every current value (read-only). Owner reactivates the Target activity (D3) and does S12 | |
| S9-01 | | Target environment ID: switch to another existing environment (its ID stays out of the repo) | DS-07 |
| S9-02 | | Target property token: clear it | DS-06 |
| S9-03 | | Restore the Target environment ID and property token (paired with the next change, one wait), then Audience Manager service: on | DS-10 |
| S9-04 | | Audience Manager cookie destinations and URL destinations: both on | DS-11, DS-12 |
| S9-05 | | Third Party ID Sync: on, container ID 0 | DS-30 |
| S9-06 | | First Party ID cookie: on, with a cookie name the harness page sets | DS-29 |
| S9-07 | | Experience Platform service: on, with an event dataset and a mapping schema | DS-13, DS-14 |
| S9-08 | | Experience Platform profile dataset: set. The agent sends the S6 `setConsent` inputs | DS-15 |
| S9-11 | combined state | All no-effect rows flipped at once: report suite and Visitor ID namespace, Target third-party namespace, every override list, Data Prep rule, Event Forwarding on, Geo, Network, Device, IP obfuscation, a bot rule matching the harness header. The agent sends the matching triggers (identityMap entries, overrides, header) | DS-02, 03, 04, 08, 09, 16, 21, 23, 25 to 28, 31, 33 |
| S9-10 | | Target service: off | DS-05 |
| S9-09 | | Analytics service: off | DS-01 |
| S9-12 | | Access Type: authenticated only | DS-32 |
| restore | 5.1 step 3 | Owner restores the original settings; the agent records one S1 load | |

The state IDs keep their numbers from 6.1; the table lists them in toggle order. S9-03 restores the S9-01 and S9-02 changes so the later Target states (S9-10, S9-11) see a working Target.

Inputs the owner supplies at window start for S9-11 and S9-01 (test values, kept out of the repo per D9): a second Target environment, a second report suite, a test identity namespace, an AEP event dataset and mapping schema, a Launch property for Event Forwarding. If one is missing, its row stays `no effect (C)` unverified and is listed in the manifest. The org ID is known (4.2). Window order, top to bottom: S9-01 to S9-08, S9-11, S9-10, S9-09, S9-12, restore.

The Target activity must be active (D3) for S9-01 to S9-03 and S9-10 to show a difference. Without D3 those states record the no-decision shape.

### 6.3 Size of S9 against kill criterion 4

Public docs say a saved datastream change takes **up to 35 minutes** to propagate. Section 5.1 and condition (a) above assume 10 minutes. The 10 minutes is not an Adobe figure. This is reported for the owner. D1 to D8 are not edited.

Recordings. Every state is base plus repeat (4.3) except S9, which is recorded once per state (D12); the S1 same-day loads give the noise floor:

| Group | Recordings |
|---|---|
| S0 (headed, headless) | 2 |
| S1 (base, two same-day repeats, viewport, locale, timezone, referrer, edge domain kind) | 8 |
| S2, S3, S7, S8, S10 (base and repeat each) | 10 |
| S4 (no-decision base and repeat, then active base and repeat) | 4 |
| S5 (fresh, returning) | 2 |
| S6 (out, in, pending then in) | 3 |
| S11 (S1 and S3 on day 2) | 2 |
| S12 | 1 |
| S13 (default and second egress) | 2 |
| Restore confirmation (one S1 load) | 1 |
| **Subtotal without S9** | **35** |
| S9: 12 window states and S9-00, one each (D12) | 13 |
| **Total** | **48** |

With S9 repeats the count was 61, above the 60 of kill criterion 4, so the criterion tripped. The owner chose to proceed by dropping the S9 repeats (D12), which gives 48. The earlier estimate was about 45. A bisect of S9-11 would add 1 recording per extra state; that reserve is not in the 48.

Window time. Each owner change costs one propagation wait plus about 4 minutes (owner click, one recording, manifest entry). There are 12 changes and the restore, so 13 waits, plus about 30 minutes for the window start (value read, D3, S12). Time = 13 x (wait + 4) + 30 minutes.

| Propagation wait | Window |
|---|---|
| 5 minutes | about 147 min (fits one ~3 h window) |
| 10 minutes (section 5.1 default) | about 212 min (3.5 h) |
| 35 minutes (public docs cap) | about 537 min (9 h, several sittings) |

The times are lower bounds (owner lookup and retries are not counted). Polling for the states that change the response (S9-01 to S9-03, S9-09, S9-10, S9-12) cuts the wait to the time the change takes to show. The S9-11 no-effect batch cannot be polled, so it waits the longest wait seen so far. If the window passes about 3 h it continues in a second short sitting, which the owner accepted under D12 and which does not count as a kill of criterion 4.

### 6.4 Command list reconciliation (T2)

Public list: the command pages in `AdobeDocs/experience-platform.en` at `help/collection/js/commands/` (`eb869b80cc`, 2026-11-13). It has **14** commands: `configure`, `sendEvent`, `setConsent`, `getIdentity`, `appendIdentityToUrl`, `setDebug`, `getLibraryInfo`, `applyResponse`, `applyPropositions`, `subscribeRulesetItems`, `createMediaSession`, `sendMediaEvent`, `getMediaAnalyticsTracker`, `sendPushSubscription`. Source list: the 17 in 2.1, re-read from the tag `@adobe/alloy@2.31.1` (commit `a175b80`).

| Difference | Rows | Reading |
|---|---|---|
| In source, no public command page | 3: `createEventMergeId` (`components/EventMerge/createComponent.js:16`), `evaluateRulesets` (`components/RulesEngine/index.js:125`), `sendConversationEvent` (`components/BrandConcierge/index.js:82`) | `createEventMergeId` and `evaluateRulesets` appear in the public custom-build component table (`install/create-custom-build.md`, lines 49 and 50) and `evaluateRulesets` in one release note, with no command page. `sendConversationEvent` has no command page, only the `conversation` configure page (Web SDK 2.31.0 or later, Brand Concierge beta). All three stay in 2.1 with their slices (B3, B3, B6). No new row |
| In public list, not in source | 0 | Explicit non-row. Every public command is one of the 17 |
| Names that differ | 0 | Explicit non-row |
| Tag-extension actions (for example the reset-event-merge-ID action) | n/a | Tag actions, not library commands. Non-row. B5 covers the Launch bridge |

Result: 17 = 14 public plus 3 source-only. The closed list in 2.1 stands and nothing is added to it.

### 6.5 Out-of-inventory rate (section 10)

Rate = settings not covered by S9, divided by all settings listed. Covered means an S9 state, the combined state S9-11, or (DS-36) the S1 edge-domain variant. `gap, live-only` rows are not covered.

- Listed settings: 36 (6.1).
- Not covered: 7 (DS-17, DS-18, DS-19, DS-20, DS-22, DS-24, DS-34).
- **Out-of-inventory rate: 7 / 36 = 19.4%, above the 10% threshold. Kill criterion 6 trips on this count.** Scope is not changed. It is recorded and reported; the owner chose to proceed (D11).
- Sensitivity only, not applied: if DS-17 to DS-20 were switched on in S9-07 as sub-toggles of the AEP service, the rate would be 3 / 36 = 8.3%. Those toggles show no effect without an owned decision, segment, destination or campaign, so they would still fail condition (c).
- Observed `handle` types (064-18, from the 46-fixture corpus, 59 HTTP 200 JSON responses): `identity:result`, `personalization:decisions`, `state:store`, `identity:exchange` (4 of the 8 consumed), plus `locationHint:result` and `consent:preferences`, which Alloy ignores. The known list was built as the 8 consumed types plus these 2 observed ignored ones, so nothing in the corpus is unknown by construction. 6 observed, 0 outside the list.

Kill criteria 6 and 4 both tripped on the T2 counts. Neither was reached by a scope change. The owner proceeded on both (D11, D12). The 7 gap rows are known gaps owned by B6 (064-22) and stay outside the v1.0 compatibility claim until owned resources exist.

## 7. Disposition of specs 051 to 057

History is kept. Each spec gets a dated rescope note and its slices get new statuses. No record is rewritten.

| Spec / slice | Today | Disposition |
|---|---|---|
| 051-01 access preflight | DONE | Stays DONE |
| 051-02 stock baseline (live reporting and process gates) | IN_PROGRESS | **Reframed.** The local stock harness and page setup are reused; S1 to S3 are re-recorded under section 4 (old recordings lack the stored-input manifest) Live reporting gates move to the live-only list. Remaining ACs closed as "superseded by ADR-0061, spec 064" |
| 051-03 SDK compatibility spike (8 hours) | DRAFT | **Abandoned.** Replaced by the capture session and the B1 pilot |
| 051-04 workspace confirmation | DONE | Stays DONE |
| 051-05 local stock harness | DONE | Reused by B0 and the capture session |
| 051-06 deployed stock smoke | DONE | Reused for the owner's normal-browser capture (S12) |
| 051-07 recorded wire checker | DONE | Extended in B0 |
| 051-08 browser wire recorder | DONE | Reused as the capture driver |
| 051-09 focused chamber journey | IN_PROGRESS | **Reframed** as new B1 plus the part of B2 that is already built. Its ~25 witness files stay as evidence |
| 051 spec | IN_PROGRESS | Closes when 051-02/03/09 are dispositioned. Goal is carried by 064 |
| 052 events and commands bridge | DRAFT outline | **Superseded** by B1, B2, B3, B6 |
| 053 personalization and reporting | DRAFT outline | **Superseded** by B4. Reporting goes to 056 follow-up |
| 054 `aem-martech` and Launch migration | DRAFT outline | **Superseded** by B5 |
| 055 consent, identity, delivery | DRAFT outline | **Superseded** by B1, B3 |
| 056 product workflow validation | DRAFT outline | Kept as the nonblocking follow-up (ADR-0039) |
| 057 adoption, perf, release qualification | DRAFT outline | **Reframed** as B7 and B8 (ADR-0061) |

## 8. Ordered slice list (Adobe first)

Counting rule: T2 and B0 are pre-capture preparation tasks with their own completion checks (no fixture comparison, because the corpus does not exist yet, per ADR-0061 point 7). CAP is the capture session. B1 to B8 are slices, ordered by bridge surface. T2 is read-only (public docs, source, owned datastream export) and may start before D1. B0 writes tooling only. CAP and anything after it wait for D1 (approved). T1 was dropped on 2026-11-13: the command list is closed from source, and its docs reconcile moved to T2. Each slice is sized for one fresh session and ends with a recorded-fixture comparison through real chamber dispatch (ADR-0061 point 1).

Slice files in this directory: T2 = 064-02, B0 = 064-03, CAP = 064-04, B1 to B6 = 064-17 to 064-22, B7 = 064-15, B8 = 064-16, B4 follow-ups = 064-23 (SPA view cache, DONE), 064-24 (redirect display, DONE), 064-25 (interact parity, DONE); B5 follow-ups = 064-30 (stock Adobe consent path, ADR-0064) and 064-31 (stock `alloy()` wrapper parity; re-scoped 2026-11-21 against ADR-0065, DONE by reference 2026-11-23: its ACs moved to spec 069 slices 069-01 and 069-03 or were dropped). 064-26 is the host command entry; 064-27 is the storage grant; 064-28 makes `applyResponse` warm the host view cache (DONE); 064-29 makes the first push after it match stock (DONE); 064-32 covers its edge cases; 064-33 closes the opt-out forward's unchecked consent body; 064-34 closes the overlap of back-to-back consent updates. Abandoned on 2026-11-13: 064-01 (T1) and 064-05 to 064-14 (the old B1 to B10), each with a note naming its replacement. Spec numbers 067+ were not used.

| Slice | Goal | Depends on |
|---|---|---|
| T2 (task, 064-02) | Datastream setting list and completeness table; reconcile Adobe's public command list against the 17 source commands | none |
| B0 (task, 064-03) | Capture tooling: manifest schema, stored-input-state check, pre-commit secrets check, extension of the 051-07 checker, the field-rule table of 2.3, and native field-rule evaluation in the comparator (today `native_normalization_unsupported`, rig/native-tag-comparison.md lines 186-194; ADR-0061 Consequences). B1 is blocked until this lands. The comparator field-rule part is shared toolkit work that lands on main and is merged into the vendor branches; B0 consumes it and does not fork it | none |
| CAP (064-04) | **Capture session** (section 4). One session, owner approval first | B0, T2 |
| B1 (064-17) | Environment snapshot and storage seeding: location, referrer, viewport, screen, UA and client hints, apex probe, `context` option (stock default, D8), cookie, localStorage and sessionStorage before-state. **Pilot slice** | CAP |
| B2 (064-18) | Egress bridge: fetch init, `interact` / `collect` and `sendBeacon`, edge domain vs demdex, location-hint path, `x-adobe-edge`, error shapes, ID-sync and URL-destination pixels, unknown-handle diagnostic | B1 |
| B3 (064-19) | Command coverage and callbacks: the 17-command matrix, each row to a fixture; disposition of the 6 function-valued options | B2 |
| B4 (064-20) | Personalization and host DOM: `applyPropositions`, rendering, prehiding, redirects, click collection, rulesets context | B3 |
| B5 (064-21) | `aem-martech`, ACDL, Launch bridge. Adoption path decision (ADR-0038 step 1) | B3, B4 |
| B6 (064-22) | Out-of-default-surface disposition: media, push (separate service-worker build), conversation, Advertising, Assurance | B2 |
| Storage grant (064-27) | The default Alloy storage grant equals the stock set (ADR-0062 point 7); activity-map persistence dispositioned | B1, B4 |
| B7 (064-15) | Compatibility report and perf budget (spec 057 content) | B1 to B6 |
| B8 (064-16) | Release check wiring: fixtures against live, live-only rows (ADR-0061 point 1) | B7 |

Dependency order: B1, then B2, then B3 and B4, then B5. B6 follows B2. B7 then B8.

Each slice carries its own DoR and acceptance in its file. The existing connector is the starting point for B1. It sends `context: []` (`connectors/alloy/connector.js:104`) and uses shim values in `alloy-chamber.worker.js:258-268,354`. Under D8 both go.

## 9. Production-site probes

No probe touching a production site, tenant or real-user data runs without the owner's written approval in this section, naming the site and the probe. 

**Approved (D4, 2026-11-12):** the owner's dedicated POC site and dedicated POC datastream only, for the datastream completeness comparison and read-only probes. In the owner's words: "I have a dedicated site and dedicated datastream for the POC, so yes we can use it if it helps". Before the probe runs the owner fills in:

- POC site URL: `https://main--aem-eds-airlock-poc--adobe-rnd.aem.live/` (owner-stated test site, 2026-11-14)
- POC datastream ID: `23190fa7-9e6b-4250-b87b-abcdc8ebc297` (the same owned test datastream)

The probe does not run until the owner confirms both. The POC site loads no Alloy, Launch or aem-martech by default; its opt-in stock entry (`tools/airlock-stock/`, disabled) would load Alloy 2.31.1 with no Launch. Nothing else in production is approved.

## 10. Applicability of ADR-0061 carried checks and kill criteria

| Check | Applies to Adobe? | Why |
|---|---|---|
| Inventory completeness against real configs (`gtag/js?id=`, `signals/config`) | Yes, as the datastream analogue | The config is server-side. Section 6 and T2. No production probes without D4 |
| Point 11, visible diagnostic on out-of-inventory config | Yes, as an unknown-`handle` rule | Design is open for all three vendors. Adobe requires "not silent" in B2 |
| Meta owner-only capture route time-box | No | Meta-specific. Adobe's capture route is agent scripted plus one owner normal-browser capture |
| Egress region factor | Probed once (S13) if D2 = yes, expected No; otherwise `live-only: geo` | Section 4.4 |
| Clean-room risk | No | The pinned open-source SDK runs unchanged |
| Pre-commit credential check | Yes | Section 4.2 |
| Held-out rule check | Yes | Section 4.7 |
| Drift and field classes (point 10) | Yes, adapted | Alloy is versioned. Field classes are `fixed`, `generated`, `input-derived`, `server-context-derived` (a source field is named, for example the edge region or datastream), `volatile`. Request classes are in section 2.2. A field that differs across setups or days without an explanation makes the state `unstable` and goes to the owner |

Completeness metric: out-of-inventory rate = (datastream settings and observed `handle` types not covered by S9) divided by (all listed). Threshold: above 10% is a kill criterion (item 6). Value so far: 7 of 36 settings = 19.4% (T2, 6.5); the `handle` half measured in 064-18 is 0 of 6 (0%), and the list was built from this same corpus, so that 0% follows from how it was built. Combined: 7 of 42 = 16.7%, still above the threshold and still driven by the settings count. This is above the threshold, so kill criterion 6 tripped on the settings count; scope is not changed and the owner proceeded (D11).

Kill criteria, from ADR-0061 plus the completeness metric:

1. The capture set cannot be acquired (including the positive control).
2. Fixed fields move across most states.
3. Derived rules fail the held-out recordings.
4. The inventory needs more states than one session can cover.
5. The release check finds fixtures drifting from live behavior.
6. The out-of-inventory rate exceeds 10%.

## 11. Decisions for the owner

Decided by the owner on 2026-11-12:

- **D1. Approved.** Spec and slice order as written.
- **D2. Yes.** The owner provides a second egress region, so S13 runs. The VPN credential check (4.2) applies.
- **D3. Yes.** The owner reactivates the Target activity in the settings window (5.1).
- **D4. Yes, for the dedicated POC site and datastream only** (section 9). The site URL and datastream ID are placeholders the owner fills in before the probe runs.
- **D5. One state** for the normal-browser capture (S12).
- **D6. Yes.** The owner exports the test datastream config into the repo before T2 (test IDs only).
- **D7. Yes.** One settings window of about 3 hours (5.1).

Decided by the owner on 2026-11-13:

- **D8. Match stock by default, always, for all tracks.** In the owner's words: "we want full parity, just with better controls, so we should match stock by default, always, for all tracks". For Adobe this means `context` defaults to stock (`[web, device, environment, placeContext]`) and is fed by real host values, not the hard-coded `airlock.example`, 1280x800 and `en-US` shims. A reduced `context` is a site opt-in. The rule is [ADR-0062](../../decisions/adr-0062-stock-default-parity.md) (Accepted). B1 owns the change.
- **D8 exception (a): the consent hold stays.** Asked whether the seal should also default to stock, the owner chose: "No, keep the consent hold as the one exception to the rule". Stock Alloy sends right away (`defaultConsent: "in"`). Airlock holds events until consent is explicitly given (ADR-0062 point 4, Accepted). A site with no consent setup holds and sends nothing, and Airlock logs a diagnostic warning. Alloy today sends when `egressPurposes` is empty and drops while pending. ADR-0062's follow-up slices fix both (empty-`egressPurposes` hold-and-warn, pending hold-and-flush, spec 045-02). That is shared seal work on main. 064 depends on it and does not build it.
- **D8 exception (b): the credentials denylist stays.** The ADR-0012 denylist (`password`, `cvv`, `ssn`, card fields) stays on by default (ADR-0062 point 4b). A field it removes from a stock recording is a documented, deliberate difference, not a parity failure.
- **Fixture comparisons** supply the recorded consent state (S6 and every consent row), so the hold never counts as a parity failure (ADR-0062 point 5). The default egress allowlist covers every destination Alloy contacts in the inventory, including `privacy/set-consent`, `identity/acquire`, the location-hint path and the Assurance query. B2 checks this.
- Also approved the same day: drop T1 (P1), seed the field-rule table from source (P2), regroup the build slices into eight (P3), and give each one-factor variant an exact expected difference (P5). S13 and D2 stand.

Decided by the owner on 2026-11-14:

- **D9.** Only the org ID and datastream ID are committed; the report suite, Target property and environment IDs stay out of the public repo. Superseded by bug 013 (owner decision: redact): the org ID is now a placeholder.

Decided by the owner on 2026-11-14 (after T2):

- **D10 (S10).** Record `aem-martech` + ACDL without Launch on the POC site (pinned `aem-martech` 1aa3dee3, ACDL, Alloy 2.31.1; no Launch property exists). The Launch bridge becomes a gap row owned by B5 (064-21), added if B5 shows it is needed. No customer sites: the section 9 gate, the pin mismatch on a Launch-built Alloy, test traffic in customer data and uncommittable IDs rule them out. **Outcome (064-21, 2026-11-20):** the Launch bridge is tagged `live-only`: the POC page has `launchUrls: []`, so the S10 journey loads no Launch property and sends nothing to a Launch host. `aem-martech` runs through a site-side wrapper, not drop-in (slice 064-21 Findings).
- **D11 (kill criterion 6).** Proceed. Owner: "I'm fine with proceeding. just keep in mind we have the full source code, so we can also likely infer most of the logic". The 7 rows (DS-17 to DS-20, DS-22, DS-24, DS-34) are known gaps owned by B6 (064-22) and stay outside the v1.0 claim until owned resources exist. B6 derives their client-side handling from the pinned 2.31.1 source, labeled source-derived, not capture-verified. Only their server responses stay unverified. The rate stays reported as 19.4%.
- **D12 (kill criterion 4).** Drop S9 repeats and poll for changes; continue in a second sitting if needed. Each S9 state is recorded once (61 down to 48). The agent polls until the change shows for response-changing states; the S9-11 batch waits the longest wait seen. A second short sitting past about 3 h does not count as a kill.

## 12. Review log and carried findings

Review rounds are capped at three before owner review (owner decision). Findings left after round 3 are carried into the pilot as listed checks, as ADR-0061 did with round 10.

- Round 1 (independent review): 4 findings. Pre-capture items relabeled as tasks; counts fixed; B9 split into B9, B10, B11, B12. All fixed.
- Round 2 (fresh Opus reviewer): 10 findings (4 blocking). Fixed: comparator field-rule work added to B0; OFAT matrix made consistent; request-level classes and the unstable-state rule added; datastream no-effect conditions added; completeness metric, kill criterion and combined state added; normal-browser difference escalation restored; drift probe sequencing stated; ladder order unified; setDebug single owner; T1/T2 approval stated.
- Round 3 (fresh Opus reviewer): 8 findings (3 blocking). Fixed: T2 input source (docs only, optional owner export D6); capture run order, restore step and owner window added (5.1, D7); 051-02 recordings are re-taken, not reused; ECID class naming; S13 added; summary wording; kill criterion 4 bounded; bundle SHA recorded per manifest. Nothing carried open.
- Owner decisions D1 to D7 recorded 2026-11-12; slice files 064-01 to 064-16 created and moved to READY_FOR_IMPLEMENTATION through jig's transition helper (the spec-level status is the jig rollup of its slices).
- Jig consistency check (`/jig:analyze`) run 2026-11-13 on spec 064 and its slice files after the simplification: 8 findings (0 CRITICAL, 3 HIGH, 3 MEDIUM, 2 LOW; the ADR-0062 citation MEDIUM was closed on 2026-11-13 when ADR-0062 was accepted). The 3 HIGH are fixed (B3 AC covered rows owned by B4 and B6; S6 owned by both B2 and B3; B6 wrote results into the frozen section 2). Carried into the slices: MEDIUM, slice file names 064-15 and 064-16 still say b11 and b12 (B7 and B8, names kept to preserve history); MEDIUM, B4 owns `applyPropositions` while B5 consumes it, so B5 must not re-test rendering. LOW, the 064-17..22 file names use the new B numbers while 064-05..14 keep the old ones; LOW, section 12 lists D1 to D7 in one entry and D8 in section 11 only.
- Alloy-source simplification pass, 2026-11-13 (owner-approved, one jig consistency check instead of new rounds): T1 dropped; field-rule table added (2.3); B1 to B12 regrouped into B1 to B8; exact expected OFAT differences added; 13 source-review errors fixed (row 18, `appendIdentityToUrl` class, Context class, handle list, unknown-handle rule, network and transport inventory, missing components, push build, RulesEngine globals, Assurance request side, edge domain kind factor, stale chamber comment and deprecation note); D8 recorded.
- Slice 064-02 (T2) review: one Opus 5.5 pass, 2 rounds (reviews/slice-02-*.md; D10 to D12 were added after the rounds, by owner decision). Round 1: needs-changes, 2 blocking, fixed; round 2: pass on all three passes.
- Anything still open after round 3 goes to the pilot as a listed check.
- Slice 064-18 (B2) review: one Opus 5.5 pass, 2 rounds (reviews/slice-18-*.md). Round 1: pass, 0 blocking, 3 to 6 non-blocking per pass; the medium findings (keepalive in-flight quota, seal holds throwing `TypeError`, S6 `s6-out` coverage) fixed in round 2. B2 changed three "today" facts in the frozen s2.2 Transport row (the fetch init is no longer dropped, `sendBeacon` is bridged through the seal, element loads are tagged, not inert); the table is left as frozen. The first-party CNAME edge domain stays the existing CAP freeze gap (DS-29, S9-06, an unverified row): B2 tests it synthetically (`edgeDomain` option, pinned host), and it is not re-captured without the owner. It is not a new open question.
- Slice 064-19 (B3) review: one Opus 5.5 pass, 1 round (reviews/slice-19-*.md). Round 1: compliance and reconciliation changes-requested, craft pass. Fixed the low findings; the host command surface (H1), `s6-out` opt-out, 067-03 flush, `subscribeRulesetItems`, S4 production-path replay are carried in the slice notes and `docs/refinement-todo.md`.
- Slice 064-26 (H1) review: three Opus 5.5 passes (reviews/slice-26-*.md). Compliance 3 rounds, craft and reconciliation 2 rounds before the AC-coverage rework (craft round 3 on the new tests), all approved after fixes. The rework closed the consent matrix, worker raw-message, `applyResponse` differential, boot-level `renderDecisions` and in-flight load-loss gaps; the two `renderDecisions:true` differences from stock are recorded as gaps in the slice notes.
- Slice 064-20 (B4): personalization rendering, prehiding, redirects, click collection and `subscribeRulesetItems` (M3, mediated as data, built) on the main thread; S4 compares clean on the production path, S7 only with filters carried to 064-23; ACs reworded on 2026-11-20 to what is met, each with an `except -> 064-NN` (064-23/24/25 added); synthetic stock-vs-airlock differentials cover what the corpus lacks; 0 extra captures; storage grant not needed. Opus 5.5 review: round 1 changes-requested, round 2 pass (reviews/slice-20-*; mediums fixed or carried, see slice notes); round 3 needs-changes on the cutline (R10 High, R11-R12 Medium, R13-R15 Low), all fixed in 63f84b92, cap of three rounds reached, fixes checked by the coordinator.
- Slice 064-25 (B4 follow-up, DONE 2026-11-20): click interact notification parity. One merged click event (link click plus `propositionInteract`, `viewName`, `propositionAction`), `trackingLabel` from item characteristics, AJO auto-collect built (`autoCollectPropositionInteractions`), click items left out of the display notification, display carries `viewName`; full POST bodies compare clean against stock 2.31.1 on synthetic answers. No `core/` change.
- Slice 064-24 (B4 follow-up, DONE 2026-11-20): redirect display notification. A redirect prehides BODY, pushes the display with the `documentUnloading` hint (keepalive through the seal; stock uses `sendBeacon` only when the identity cookie exists, so the differential's synthetic answer sets one with the fixture placeholder org), then calls `location.replace`; compares clean against stock Alloy 2.31.1 including keepalive. 0 captures. The hint-less `/ee/v1/collect` is added to the ceiling (source-derived; closes 064-18 F3). Deviation, owned by AC3: when the display is held or fails, the airlock navigates after a bounded wait (`redirectDisplayTimeoutMs`, default 1500 ms) and diagnoses it, where stock un-hides and stays. Only the redirect renders (stock `onlyRenderThis`). The redirect's display stays a separate keepalive event; whether `track` waits for it and whether a warmed view-scoped redirect navigates are owned by 064-28 (track wait, warmed view-scoped redirect; closed by 064-28; `track` waiting on the display send closed by 064-29 AC3); the redirect's display stays its own keepalive collect, as stock does, and the 064-25 AC6 fold does not cover it.
- Slice 064-23 (B4 follow-up): main-thread SPA view cache (read off the relayed Edge response), per-event `renderDecisions`, in-event view display notification and `data-adobe-proposition-ids` marking, differential against stock 2.31.1; connector sends `decisionScopes` on the first event only; S7 compares clean with stock's POST count and only the `webPageDetails.URL` filter; 0 extra captures; click-type display exclusion carried to 064-25 AC5; `applyResponse` view-cache warming and the `track` pending-delivery low carried to 064-28. Opus 5.5 reviews: two rounds, reviews/slice-23-*.
- Slice 064-21 (B5, DONE 2026-11-20): `aem-martech` 1aa3dee3 + ACDL 3.0.1 + Alloy 2.31.1 (S10) through a wrapper inside ADR-0063 (`adapters/eds/alloy-bridge.js`, no page global, measured through the test-only `rig/alloy-queue-shim.mjs`; product path = an Airlock-native martech library per the 2026-11-20 owner decision, ADR and slice separate); mapping: `sendEvent` to `push`, `setConsent` to `handle.setConsent`, `configure` takes only `onBeforeEventSend`, the rest is boot options; connector fix so `propositionFetch` is a query, not a notification, and `push` carries per-call `decisionScopes` and plain `personalization` options. Launch bridge `live-only`. The interact compares with the recording except the identity fetch list; collect bodies are a SYNTHETIC stock-vs-airlock differential (no capture). The set-consent body and host differences go to 064-30 (ADR-0064), the identity list, the `sendEvent` result and the `onBeforeEventSend` argument to new slice 064-31. 3 independent reviews: see `reviews/slice-21-*.md`.
- Slice 064-31 (re-scoped 2026-11-21, ADR-0065; DONE by reference 2026-11-23): the product path for `aem-martech` sites is the Airlock martech library (spec 069, `adapters/eds/martech.js`, no page global); the wrapper stays as a lower-level API. AC1 dropped (closed by 064-30), AC2, AC3, AC5, AC8 moved to 069-01, AC6 and AC7 to 069-03 (built 2026-11-22, DONE 2026-11-23 with 069-05 after the owner accepted AC8: `adapters/eds/martech.js`). Slice 064-31 closed by reference on 2026-11-23: its moved ACs are built in 069-01 and 069-03; the dropped ACs are AC1 (closed by 064-30) and AC4 (moved to 064-30).
- Slice 064-34 (IN_PROGRESS, reopened 2026-11-24; owner-approved rounds 4 to 6, see its Decision log): an opt-out in flight for a superseded consent update still forwards. Registration logic is adapter-only (vendor-adobe), and a failed, non-ok, body-rejected or host-timed-out request restores its own generation once; the host-timeout part depends on main-first core slice 068-04 (`caps.egress.onTimeout`). Design: each update adds a generation (the page's object plus the vector), the registration is their union, and when a request leaves, the oldest generation holding its consent and every older one are consumed (key-order-free; no timer or cap). Hermetic tests fail on the 064-33 code; a real-Chromium wire check (SYNTHETIC, 0 captures, GATING in `browser-oracle`) passes on both old and new code. Reviews: reviews/slice-34-*.
- Slice 064-33 (DONE 2026-11-23): the opt-out forward carries only the consent the page gave. 068-03 (main) owns the core check and the ADR-0062 amendment; the adapter registers the page's object plus the vector-shaped consent on the 064-30 path and the vector elsewhere. In-flight overlap of back-to-back updates and a real-browser refusal check: closed by 064-34.
- Slice 064-30 (DONE 2026-11-21): stock Adobe consent path (ADR-0064). `handle.setAdobeConsent(object)` passes the page's Adobe 2.0 consent object to Alloy's `setConsent` while the seal decides from the vector derived in the same call; objects the adapter cannot read with certainty take the vector-shaped fallback with a diagnostic; a boolean `thirdPartyCookiesEnabled` boot option closes the set-consent host difference and also the S10 interact `query.identity.fetch` difference (064-31 AC1's cause needs re-pointing). The S10 B5 differential now has no consent exceptions. The unchecked opt-out subtree stays with 064-33.
- Slice 064-28 (B4 follow-up, DONE 2026-11-20): `applyResponse` warms the host view cache (also initializing it); `track` waits for every delivery and a redirect's display is queued ahead of waiting page events; `onDecisions` view propositions carry `renderAttempted` as stock; a warmed view-scoped redirect sends only its display and navigates, as stock. Differentials against stock 2.31.1, SYNTHETIC responses, 0 captures; two differences found outside the ACs are owned by 064-29. No `core/` change. Opus 5.5 reviews: reviews/slice-28-*.
- Slice 064-29 (B4 follow-up, DONE 2026-11-20): the first push after `applyResponse` matches stock 2.31.1: no personalization query when the call passes no scopes on a warm cache (the host tells the chamber the cache is warm), a scoped push answers a named view from the fetch only (placeholder when absent), `track` waits for a redirect display's send, the consent ring keeps a queued display and a dropped display settles `redirectDisplay`, a push waits for an earlier `applyResponse`, and a view-store failure is a warn diagnostic. Hermetic and real-Chromium differential tests, SYNTHETIC responses, 0 captures; no `core/` change. Five review findings outside the ACs are owned by 064-32 (its AC1 to AC5). Opus 5.5 reviews: reviews/slice-29-*.
- Slice 064-32 (B4 follow-up, current lifecycle state is the slice frontmatter: rounds 4 and 5 final reviews all changes-requested; round 5 (owner: match stock) changed the 064-29 gate order, the cold hint for own scopes and added a bounded navigation hold; round 6 (bounded, owner approved) built at 425012c6 and all three final reviews returned needs-changes; round 7 (bounded, owner approved) added request attribution for the navigation gate and tests; its three final reviews on f18f648b returned needs-changes; round 8 on e808b4b1 failed the same way; rounds 9 to 11: the owner accepted ADR-0066 (2026-11-25), which orders the chamber `result` and `fatal` behind bridge requests and makes the gate settlement-only with its existing 250 ms cap, so a fetch parked at the core seam releases at the cap; it is implemented at `f39aa2ce`, tests added through `ba445d42`, and the four required reviews passed after a docs and diagnostics pass; landing pending)
- Slice 064-27 (Alloy storage grant): the default Alloy storage grant equals the stock set (consent hash `Adobe.2.0`, Assurance `validation.clientId`, debug flag); two-load persistence proven in real Chromium, second-load state SYNTHETIC; 0 extra captures; activity-map persistence dispositioned (not a grant item, stays open). Opus 5.5 review: compliance round 2 pass, craft round 3 pass, reconciliation round 2 pass (reviews/slice-27-*; mediums fixed).
- Pilot count of extra captures: **0** (B1, 064-17, 2026-11-20). S1 with its variants, S2 and S5 replay clean from the frozen corpus alone; the kill criterion (more than 3) is not triggered. See section 4.11.

## 13. Clarifications

None open.

**064-32 status (round 11, closeout):** ADR-0066 was implemented (`f39aa2ce`, tests to `ba445d42`). The final compliance review on `fb239b2c` returned needs-changes. After a docs and diagnostics pass, fresh final compliance, craft and architecture reviews at `eb0314ca` all passed, and the reconciliation review at `82c04b8c` passed. The current lifecycle state is the slice frontmatter. Landing is pending. Earlier rows and lines in this file that say 064-32 closed or reached parity are not supported and stand as failed-review findings. See `064-adobe-parity-inventory/reviews/slice-32-history.md`.

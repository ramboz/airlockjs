# Alloy full-parity gap register (071-01)

> Status: **Inventory-mapped subtotal; denominator pending; not accepted.** Base `586d30a116ab003b18d561bd2ca10ab03bc0104a`
> (tree `31dafa1cb3577bc89d18175bdec9017e7bfb882a`). Docs only. Slice
> [071-01](../specs/071-alloy-full-parity-completion/slice-01-gap-register.md) lifecycle is untouched.

## Summary

**This register is an inventory-mapped subtotal, not a denominator.** It maps the 123 inventory rows
to **54 behavior items** so each row has a class, home, reason, regression check and owner. It is not
a complete enumeration of pinned Alloy 2.31.1 behavior. 54 is not frozen, not a baseline and not a
schedule input. The campaign denominator is **pending** (see "FT-1 result").

- **Accepted: 0.** 16 items are candidates (compared-clean in the inventory), but closeout blockers
  3 and 4 (applicability on the measured head; source/build identity) are open. No percentage is
  stated, and "51 of 123" is not a progress figure.
- **A-11, A-13 and DS-12 stay live-only, required and open.** No live grant exists (the V19 hosted
  attempt's grant is spent).
- **Media, push, conversation and streaming stay visible, required and open.** "Incompatible" describes
  the current build only. It is not an accepted exclusion and does not lower the bar.
- **No completion estimate is given.** It needs a resolved scope, counting grain and enumerated
  denominator.

## Rules this register follows

- **Counting grain (proposed, to validate during enumeration).** One unit is a *functionally verifiable
  behavior*: something a test can drive through a public command, option, callback, result field,
  error or side effect and observe as pass or fail on its own. Units are counted at that one grain
  throughout. Evidence records (inventory rows, fixtures, captures, recordings) are **not** units;
  they attach to units, and one unit may have many records. The current 54 items mix grains (whole
  commands next to single wire fields and service groups), so they are not final units.
- **Scope.** 071 is an additive contract inventory and crosswalk for the full pinned campaign.
  Spec 064's frozen inventory and its historical records are untouched. ADR-0061 next-version routing
  still applies to the old freeze and to anything genuinely outside 071's eventual freeze. No product
  contract is reduced, and no new owner scope approval is needed to enumerate.
- **Additions.** Anything FT-1 later finds is a dated change-log entry, never a silent edit, and
  gets an owner or a bounded blocker in this register.
- **Classes.**
  - `IP` implemented-proven: implemented and compared against recorded real-tag traffic. Only a
    *candidate* until applicability on the verified head is confirmed.
  - `IU` implemented-unproven: differential, recorded-not-replayed, synthetic, source-derived or
    live-only evidence, or no evidence.
  - `MI` missing: required, no implementation on the surface a site needs.
  - `IN` incompatible: cannot work through the airlock as built. A current-build fact, not an
    accepted exclusion; each needs a resolution path or an owner decision.
- **Placement** (ADR-0067): `core` shared core; `host` shared wrapped-SDK host
  (`core/wrapped-sdk-host.js`); `alloy` Alloy connector/chamber (`connectors/alloy/`); `eds` EDS
  adapter (`adapters/eds/`); `tools` out-of-runtime (`rig/`, `probes/`).
- **Applicability.** Inventory evidence is bound to accepted source commit
  `04ef8fdac434b178d37481df12cb54eabcce620a`, not rebound to this branch. Every `IP` stays a
  candidate until the coordinator re-verifies it on the measured head.
- **Not accepted by analogy:** differential rows (C-04, C-10, C-11, C-12, F-04, A-08, A-09, A-11,
  H-04, R-02, S-04, S-10) and the private notification candidate.
- Owner handles are lane handles from the [campaign manifest](campaign-manifest.md);
  `shared-gap-N` is the batch lane in the closure plan below.

## FT-1 result

**FT-1 outcome: command surface closed against inspectable source; option-level partly listed;
results, errors, side effects, nested schemas and the full config set still open; denominator
pending.** Input checks 1 and 2 below are history. Input check 3 supplied the source.

- **Required (history):** the pinned Alloy 2.31.1 bundle, SHA-256
  `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8` (152,336 bytes), and its
  inspectable source. The `aem-martech` `index.js` and ACDL 3.0.1 are wanted for the demo.
- **Input check 1 (this checkout):** only the pin is recorded. No bundle, source tree or
  `node_modules/@adobe`; the rig would download it, which is out of bounds.
- **Input check 2 (retained inputs, read-only):** The bounded custody check found only site assets,
  not the pinned vendor inputs. A historical capture reference did not resolve to a retained
  file matching the Alloy digest.
- **Input check 3 (owner-approved one-time asset-only fetch, no execution):**

  | Input | Identity | Digest check |
  |---|---|---|
  | Alloy 2.31.1 bundle (public CDN) | 152,336 bytes, SHA-256 `7dd09409…da32e8` | equals the pin |
  | `aem-martech` `src/index.js` @ `1aa3dee3c4791636efa9ad2994342f861c8e149b` | 32,421 bytes, SHA-256 `e26eeb5f…032f` | equals the pin |
  | ACDL `src/acdl.min.js` (same commit) | 6,281 bytes, SHA-256 `c8d3a947…778c` | equals the pin |
  | `adobe/alloy` tag `@adobe/alloy@2.31.1` | commit `a175b806b3573d0c758ad6c8316c25f648500b56`, tree `4368cfff57324c4ec37aa83103e9f261550915e1`, `package.json` version 2.31.1, checked-out HEAD equals the commit | matches recorded prefix `a175b806` |

  The assets sit in private custody, not in this repository. Nothing was installed, built or run.
  **Limits:** the matching digest identifies the bundle bytes and the tag identifies the source
  revision. Neither proves that the bundle was built from this source (the "trailing-LF" note in
  064 section 1 is unchanged), and neither accepts any behavior.
- **Evidence label.** The source tree is not attached to Scout (no local attach tool), so everything
  below is **unindexed third-party evidence**: targeted local read-only parsing of command
  registrations and validators, paths relative to `packages/core/src/`. Option lists come from the
  source validators, not from the bundle; no bundle behavior was observed.

### Facet 1: commands (closed)

The registry has **17 public commands** (2 core, 15 from components), the same set as spec 064's
closed list. Audiences, ActivityCollector, Advertising and Context add none. Dispatch, errors for
unknown/early commands and result normalization are in `core/injectExecuteCommand.js`.

| Command | Registration | Top-level options (validator) | Register item |
|---|---|---|---|
| `configure` | `core/injectExecuteCommand.js` | config keys (facet 3) | CMD-01 |
| `setDebug` | `core/injectExecuteCommand.js` | `enabled` (required, no unknown) | CMD-02 |
| `sendEvent` | `components/DataCollector/index.js:19` | `type, xdm, data, documentUnloading, renderDecisions, decisionScopes, personalization{decisionScopes, surfaces, sendDisplayEvent, includeRenderedPropositions, defaultPersonalizationEnabled, decisionContext}, datasetId, mergeId, edgeConfigOverrides, advertising{handleAdvertisingData}` (`validateUserEventOptions.js`) | CMD-03, DSE-05, ADV-01 |
| `applyResponse` | `components/DataCollector/index.js` | `renderDecisions, responseHeaders, responseBody{handle[{type,payload}]}, personalization{sendDisplayEvent, decisionContext}` (`validateApplyResponse.js`) | CMD-04 |
| `applyPropositions` | `components/Personalization/createComponent.js:125` | `propositions[{id, scope, scopeDetails{decisionProvider}, items[{id, schema, data}]}], metadata, viewName` | CMD-10 |
| `evaluateRulesets` | `components/RulesEngine/index.js:124` | `renderDecisions, personalization{decisionContext}` (`createEvaluateRulesetsCommand.js`) | CMD-11 |
| `subscribeRulesetItems` | `components/RulesEngine/createSubscribeRulesetItems.js` | `surfaces, schemas, callback` (callback required) | CMD-12 |
| `getIdentity` | `components/Identity/createComponent.js:64` | `namespaces` (ECID, CORE; `createGetIdentityOptionsValidator.js`) | CMD-05 |
| `appendIdentityToUrl` | `components/Identity/createComponent.js` | `url` (required, non-empty) | CMD-06 |
| `setConsent` | `components/Consent/createComponent.js:54` | `consent` (required, non-empty), `identityMap`, `edgeConfigOverrides` | CMD-08 |
| `createEventMergeId` | `components/EventMerge/createComponent.js:15` | none | CMD-09 |
| `getLibraryInfo` | `components/LibraryInfo/index.js:41` | none; result `libraryInfo{version, configs, commands, components}` | CMD-07 |
| `createMediaSession` | `components/StreamingMedia/createStreamingMediaComponent.js:37` | `playerId, getPlayerDetails` (callback, required), `xdm.mediaCollection.sessionDetails`; second form adds `playhead` (`validateMediaSessionOptions.js`) | MED-01 |
| `sendMediaEvent` | same file | `playerId, xdm{eventType, mediaCollection}`; second form requires `playhead` and `sessionID` | MED-01 |
| `getMediaAnalyticsTracker` | `components/MediaAnalyticsBridge/createMediaAnalyticsBridgeComponent.js:50` | none; resolves a tracker with `getInstance`, event/type constants and helpers | MED-01 |
| `sendPushSubscription` | `components/PushNotifications/index.js:80` | none; throws when unconfigured | PUSH-01 |
| `sendConversationEvent` | `components/BrandConcierge/index.js:81` | `message` or `xdm{interactionId, conversationId, conversation.feedback{…}}` or `data{type, payload}`; each of the `message` and `data` forms takes `onStreamResponse` | CONV-01, STRM-01 |

All 17 are already carried by an existing item; none is a new row. Granularity differs: CMD-03 and
MED-01 bundle several command forms that a test can drive and verify separately.

### Facet 2: callbacks seen in the source

`onBeforeEventSend` (core config; cancel message in `core/createEventManager.js:18`),
`onBeforeLinkClickSend` (deprecated) and `clickCollection.filterClickProperties`
(`components/ActivityCollector/configValidators.js`), `subscribeRulesetItems.callback`,
`createMediaSession.getPlayerDetails`, and `sendConversationEvent.onStreamResponse`. Each maps to
CB-01..CB-03, CMD-12, MED-01 and STRM-01. Callback return and ordering semantics are **not yet
enumerated**.

### Facet 3: configuration observed (partial)

Core: `debugEnabled, datastreamId, edgeDomain, edgeBasePath, orgId, onBeforeEventSend,
edgeConfigOverrides` (`core/config/createCoreConfigs.js:25-31`). By component:
ActivityCollector `clickCollectionEnabled, clickCollection{internalLinkEnabled, externalLinkEnabled,
downloadLinkEnabled, sessionStorageEnabled, eventGroupingEnabled, filterClickProperties},
onBeforeLinkClickSend`; Advertising `advertising{rampIdJSPath, dspEnabled, advertiserSettings[…]}`;
BrandConcierge `conversation{stickyConversationSession, streamTimeout, …}`; Consent
`defaultConsent`; Identity `thirdPartyCookiesEnabled, idMigrationEnabled`; StreamingMedia
`streamingMedia{channel, playerName, appVersion, mainPingInterval, adPingInterval, …}`; RulesEngine
`personalizationStorageEnabled`; Personalization `prehidingStyle, targetMigrationEnabled,
autoCollectPropositionInteractions`; Context `context`; PushNotifications `pushNotifications{vapidPublicKey,
appId, trackingDatasetId}`. The "…" marks keys not yet read. Config keys map to CMD-01 and the
component items; ADV-01, MED-01, PUSH-01 and CONV-01 own the keys of the exposure-gated components.

### Facet 4: errors and early outcomes (partial)

Recorded from source, mapped to ERR-01 (shape already compared clean) and the owning command item:
configure called twice, command before configure, unknown command (lists available commands),
command skipped when configure failed (resolves never), option-validation failure with
`documentationUri`, "Streaming media is not configured." (`sendMediaEvent`,
`getMediaAnalyticsTracker`), "Push notifications module is not configured." (`sendPushSubscription`),
and the event cancel on `onBeforeEventSend` returning false. Each non-result is normalized to `{}`
when a command resolves a non-object. Per-command error lists are not complete.

### Facet status and what stays open

| Facet | Status |
|---|---|
| 1. Commands (17) | **Closed** at registration and top-level option level |
| 2. Callbacks | Named; semantics open |
| 3. Config keys | Partial; `…` keys unread |
| 4. Errors | Partial |
| 5. Results and side effects (cookies, storage, requests, DOM, timers, lifecycle hooks) | **Not enumerated** |
| 6. Nested schemas (`xdm`, `identityMap`, `edgeConfigOverrides`, media and conversation payloads) | **Not enumerated** |

Because facets 2-6 cannot be closed in this pass, **no denominator is stated**. A unit count would
mix a closed facet with open ones. Media (MED-01), push (PUSH-01), conversation (CONV-01) and
streaming (STRM-01) stay visible, required and open, and no exclusion is accepted.

**Remaining FT-1 work (timeboxed, not started):** read facets 2-6 from the same source, then
decompose bundled items to the counting grain below. Dependent on nothing beyond the custody above.

## Items

Evidence for the inventory columns is [the compatibility report](../releases/adobe-compatibility-report.md);
placement code is cited in the reason. "State" is open for every item.

| Item | Behavior | Class | Home | Reason | Regression | Owner |
|---|---|---|---|---|---|---|
| CMD-01 | `configure` | IP | alloy | Compared clean (C-01). | `test/adobe-b3-commands.test.js` | coordinator |
| CMD-02 | `setDebug` | IU | alloy | Not claimed (C-02); worker-native. | `test/adobe-b3-commands.test.js` | shared-gap-1 |
| CMD-03 | `sendEvent`: interact/collect, page view fresh/returning, custom XDM | IP | alloy | C-03, S-01..S-03 clean; egress mediated by the seal. | `test/adobe-b1-replay.test.js` | coordinator |
| CMD-04 | `applyResponse` | IU | alloy | Differential (C-04); site-callable via `handle.command` (064-26). | `test/adobe-apply-response-queue.test.js` | shared-gap-2 |
| CMD-05 | `getIdentity` plus `identity:result` and `identity:exchange` handles | IP | alloy | C-05, H-02, H-03, R-24, S-05, A-05 clean. | `test/adobe-b3-commands.test.js` | coordinator |
| CMD-06 | `appendIdentityToUrl` and `adobe_mc` | IP | alloy | C-06, R-21 clean. | `test/adobe-b3-commands.test.js` | coordinator |
| CMD-07 | `getLibraryInfo` | IP | alloy | Compared clean (C-07). | `test/adobe-b3-commands.test.js` | coordinator |
| CMD-08 | `setConsent` out, in, pending-then-in; consent endpoint | IP | alloy | C-08, R-23, S-06, A-06 clean. Residual: stale "in" cookie with page consent pending is dropped, not flushed (067-03). | `test/alloy-consent.test.js`, `test/adobe-064-34-consent-refusal-chromium.test.js` | coordinator |
| CMD-09 | `createEventMergeId` and `eventMergeId` | IP | alloy | C-09, R-20 clean. | `test/adobe-b3-commands.test.js` | coordinator |
| CMD-10 | `applyPropositions` | IU | host | Differential (C-10); host-side. | `test/adobe-b4-personalization.test.js` | shared-gap-2 |
| CMD-11 | `evaluateRulesets` | MI | host | Worker-native and rig-only (ADR-0063): not in the `handle.command` allowlist, so a site cannot call it (C-11 differential). | `test/adobe-h1-host-command.test.js` | shared-gap-2 |
| CMD-12 | `subscribeRulesetItems` and its callback | IU | host | Differential (C-12, F-04); callback mediated as data through decisions. | `test/adobe-b4-personalization.test.js` | shared-gap-2 |
| MED-01 | Media: `createMediaSession`, `sendMediaEvent`, `getMediaAnalyticsTracker`, `getPlayerDetails`, `media-analytics:new-session`, Media Analytics service | IN | alloy | C-13..C-15, F-05, H-07, DS-24. No `streamingMedia` host option, so Alloy rejects as unconfigured; `/va` is not allowlisted (B6). | `test/adobe-b6-surface.test.js` | shared-gap-4 |
| PUSH-01 | `sendPushSubscription` and push component | IN | alloy | C-16, A-12. Needs a separate service-worker build `alloy.min.js` does not contain, plus config not exposed (B6). | `test/adobe-b6-surface.test.js` | shared-gap-4 |
| CONV-01 | `sendConversationEvent`, BrandConcierge, `brand-concierge:conversation` | IN | alloy | C-17, H-08, A-12. `/brand-concierge/conversations` is not allowlisted; held at the seal (B6). | `test/adobe-b6-surface.test.js` | shared-gap-4 |
| STRM-01 | Streaming responses (`onStreamResponse`, incremental chunks) | IN | core | F-06. The seal bridges whole responses, not chunks; needs an egress design, not an allowlist entry. | `test/adobe-b6-surface.test.js` | shared-gap-4 |
| CB-01 | `onBeforeEventSend` function option | IN | host | F-01. A function cannot cross the airlock; source-derived only. | `test/adobe-b5-martech.test.js` | shared-gap-3 |
| CB-02 | `clickCollection.filterClickProperties` | IN | host | F-02. Same boundary; x-adobe-edge acting-on proof still open. | `test/adobe-b5-martech.test.js` | shared-gap-3 |
| CB-03 | `onBeforeLinkClickSend` | IN | host | F-03. Same boundary. | `test/adobe-b5-martech.test.js` | shared-gap-3 |
| WIRE-01 | Request envelope: URL/action, fetch init, headers, requestId, timestamp, state, query, ECID, page/referrer/viewport/screen/time context, caller fields | IP | core | R-01, R-03..R-16, R-18, R-26 clean. | `test/adobe-stock-wire.test.js`, `test/stock-context.test.js` | coordinator |
| WIRE-02 | interact versus collect selection | IU | core | Differential (R-02). | `test/adobe-b1-replay.test.js` | shared-gap-1 |
| WIRE-03 | Client hints (high-entropy `userAgentData`) | MI | core | R-17 not collected; `core/stock-context.js` reads only basic brands/mobile/platform. | `test/stock-context.test.js` | shared-gap-1 |
| WIRE-04 | `Accept-Language` | IU | core | Browser-set, not claimed (R-19). | `test/adobe-b2-egress.test.js` | shared-gap-1 |
| WIRE-05 | `x-adobe-edge` response header | IU | core | Recorded only (R-27). | `test/adobe-stock-wire.test.js` | shared-gap-1 |
| ID-03 | `adobeAepValidationToken` | IU | alloy | Synthetic (R-22). | `test/alloy-adobe-consent.test.js` | shared-gap-1 |
| NET-01 | Network and transport (positive control, beacon, retries) | IP | core | A-01, A-02, S-00 clean. Residuals: blob beacon type, SCRIPT/IFRAME over-report. | `test/adobe-b2-egress.test.js` | coordinator |
| RESP-01 | Response handling | IP | alloy | A-03 clean. | `test/adobe-b1-replay.test.js` | coordinator |
| ERR-01 | Error shapes | IP | alloy | A-10, S-08 clean. | `test/adobe-b3-commands.test.js` | coordinator |
| STORE-01 | Storage, cookies, `state:store`, apex probe cookie | IP | core | A-04, H-01, R-25 clean. Residuals: consent-retry/storage (unfiled "064-35"), getTld mirror, activity-map persistence. | `test/adobe-storage-grant.test.js`, `test/cookie-scope.test.js` | coordinator |
| CTX-01 | Context collection | IP | core | A-07 clean. Related gap is WIRE-03. | `test/stock-context.test.js` | coordinator |
| PERS-01 | Personalization: decisions, scopes, rendering, `personalization:decisions` | IU | host | A-08 and H-04 differential, S-04 differential. Carries: notification-shaped push does not deliver decisions (064-32), default surface `web://host/` in query, awaited-apply ordering race, bare `decisionScopes:null`, cold cache hint, query-less notification, reserved-box fills send no display notification. | `test/adobe-b4-personalization.test.js`, `test/adobe-notification-delivery.test.js` | shared-gap-2 |
| LIFE-01 | Lifecycle: link click, SPA view change | IP | eds | A-09 mixed, S-07 clean. Differential parts are tracked under PERS-01. | `test/adobe-b5-martech.test.js` | coordinator |
| LAUNCH-01 | Launch and `aem-martech` wrapper | IU | eds | **Live-only, required, open.** A-11 differential; collects are synthetic; S-10 differential. Needs live evidence. | `test/adobe-069-03-martech.test.js` | coordinator |
| DBG-01 | Debug and Assurance session | IU | alloy | **Live-only, required, open.** A-13 synthetic. | `test/adobe-b6-surface.test.js` | coordinator |
| ADV-01 | Advertising, ActivityCollector and Advertising service | MI | alloy | A-12 remainder, DS-22. No path on the default surface; B6 disposition must be confirmed. | `test/adobe-b6-surface.test.js` | shared-gap-4 |
| AUD-01 | Audience activation: `activation:push`, `activation:pull`, pixels | IU | host | H-05, H-06 source-derived; URL/ID-sync pixels do not leave the chamber. | `test/adobe-b6-surface.test.js` | shared-gap-2 |
| HND-01 | `locationHint:result` and `consent:preferences` handles | IU | alloy | H-09, H-10 observed and ignored by Alloy; recorded only. | `test/adobe-069-01-handle-results.test.js` | shared-gap-1 |
| EVID-01 | Drift and reference evidence (second-day, normal browser, egress pair) | IU | tools | S-11, S-12, S-13: recorded, not replayed. Tooling, not runtime. | `test/adobe-compat-report.test.js` | shared-gap-5 |
| DSA-01 | Analytics service, report suite, visitor namespace | IU | tools | DS-01..DS-04 recorded or no effect. DS-02 live-only, nonblocking per closeout. | `test/adobe-compat-report.test.js` | shared-gap-5 |
| DST-01 | Target service, property token, environment, namespace | IU | tools | DS-05..DS-09 recorded or no effect. | `test/adobe-compat-report.test.js` | shared-gap-5 |
| DSM-01 | Audience Manager service and cookie destinations | IU | tools | DS-10, DS-11. | `test/adobe-compat-report.test.js` | shared-gap-5 |
| DSM-02 | Audience Manager URL destinations | IU | tools | **Live-only, required, open.** DS-12 recorded; URL destinations need live proof. | `test/adobe-b6-surface.test.js` | coordinator |
| DSP-01 | Experience Platform datasets, mapping, Data Prep, dataset overrides, Event Forwarding | IU | tools | DS-13..DS-16, DS-21, DS-23. S9-07 and S9-08 skipped: no owned dataset or schema. | `test/adobe-compat-report.test.js` | shared-gap-5 |
| DSG-17 | Decision Management | IU | tools | DS-17 gap; client `decisionScopes` reaches the wire (`connectors/alloy/connector.js`), server side unverified. | `test/adobe-b6-surface.test.js` | shared-gap-5 |
| DSG-18 | Edge Segmentation | IU | tools | DS-18 gap, live-only evidence. | `test/adobe-b6-surface.test.js` | shared-gap-5 |
| DSG-19 | Personalization Destinations | IU | tools | DS-19 gap; client side is `activation:push` (see AUD-01). | `test/adobe-b6-surface.test.js` | shared-gap-5 |
| DSG-20 | Adobe Journey Optimizer | IU | tools | DS-20 gap. | `test/adobe-b6-surface.test.js` | shared-gap-5 |
| DSG-34 | Dynamic datastream configuration rules | MI | tools | DS-34 gap; no evidence of a client path. | `test/adobe-compat-report.test.js` | shared-gap-5 |
| DSL-01 | Geo, network, device lookup, IP obfuscation, container overrides, bot rules | IU | tools | DS-25..DS-28, DS-31, DS-33: server-side, no client effect (recorded or not claimed). | `test/adobe-compat-report.test.js` | shared-gap-5 |
| DSE-01 | First Party ID cookie | IU | core | DS-29; FPID never recorded. | `test/adobe-storage-grant.test.js` | shared-gap-5 |
| DSE-02 | Edge domain (first-party CNAME or Adobe) | IP | core | DS-36 clean for the Adobe domain; CNAME never recorded (residual). | `test/adobe-b2-egress.test.js` | coordinator |
| DSE-03 | Third-party ID sync | IP | alloy | DS-30 clean. | `test/alloy-sync-cookie-cache.test.js` | coordinator |
| DSE-04 | Access type and datastream configuration states | IU | tools | DS-32 recorded; S-09 (13 recordings), recorded not replayed. | `test/adobe-compat-report.test.js` | shared-gap-5 |
| DSE-05 | Page-sent `edgeConfigOverrides`, `datasetId`, `type` | IU | alloy | DS-35 recorded; per-event overrides moved to 069-03. | `test/adobe-069-03-martech.test.js` | shared-gap-5 |

## 123-row map

Every inventory row appears once. Format: item: rows.

- CMD-01: C-01
- CMD-02: C-02
- CMD-03: C-03, S-01, S-02, S-03
- CMD-04: C-04
- CMD-05: C-05, H-02, H-03, R-24, S-05, A-05
- CMD-06: C-06, R-21
- CMD-07: C-07
- CMD-08: C-08, R-23, S-06, A-06
- CMD-09: C-09, R-20
- CMD-10: C-10
- CMD-11: C-11
- CMD-12: C-12, F-04
- MED-01: C-13, C-14, C-15, F-05, H-07, DS-24
- PUSH-01: C-16
- CONV-01: C-17, H-08
- STRM-01: F-06
- CB-01: F-01
- CB-02: F-02
- CB-03: F-03
- WIRE-01: R-01, R-03, R-04, R-05, R-06, R-07, R-08, R-09, R-10, R-11, R-12, R-13, R-14, R-15, R-16, R-18, R-26
- WIRE-02: R-02
- WIRE-03: R-17
- WIRE-04: R-19
- WIRE-05: R-27
- ID-03: R-22
- NET-01: A-01, A-02, S-00
- RESP-01: A-03
- ERR-01: A-10, S-08
- STORE-01: A-04, H-01, R-25
- CTX-01: A-07
- PERS-01: A-08, H-04, S-04
- LIFE-01: A-09, S-07
- LAUNCH-01: A-11, S-10
- DBG-01: A-13
- ADV-01: A-12, DS-22
- AUD-01: H-05, H-06
- HND-01: H-09, H-10
- EVID-01: S-11, S-12, S-13
- DSA-01: DS-01, DS-02, DS-03, DS-04
- DST-01: DS-05, DS-06, DS-07, DS-08, DS-09
- DSM-01: DS-10, DS-11
- DSM-02: DS-12
- DSP-01: DS-13, DS-14, DS-15, DS-16, DS-21, DS-23
- DSG-17: DS-17
- DSG-18: DS-18
- DSG-19: DS-19
- DSG-20: DS-20
- DSG-34: DS-34
- DSL-01: DS-25, DS-26, DS-27, DS-28, DS-31, DS-33
- DSE-01: DS-29
- DSE-02: DS-36
- DSE-03: DS-30
- DSE-04: DS-32, S-09
- DSE-05: DS-35
- S-13 is evidence only; S-12 and S-11 likewise. They are mapped to EVID-01 above.

## Proposed outcome counts (inventory-mapped subtotal only)

| Class | Items | Meaning |
|---|---|---|
| IP candidate | 16 | Not accepted until applicability on the measured head is verified |
| IU | 27 | Evidence exists but is differential, recorded, synthetic, source-derived or live-only |
| MI | 4 | CMD-11, WIRE-03, ADV-01, DSG-34 |
| IN | 7 | MED-01, PUSH-01, CONV-01, STRM-01, CB-01..CB-03 (current build; not accepted exclusions) |
| **Mapped subtotal** | **54** | Not a denominator. Accepted: **0** |

Live-only and required (open): LAUNCH-01 (A-11), DBG-01 (A-13), DSM-02 (DS-12). DS-02 is
nonblocking per the closeout.

## Retained acceptance (reused, not re-audited)

DONE and reused as-is: 064-02..04 and 064-15..34 (064-01, 064-05..14 are abandoned), 068-01..04,
045-01..03, 049-01..02, 069-01, 069-02, 069-03, 069-05, bugs 001 and 004..008. Closed 064-15,
064-16, 064-32 and bug 008 stay closed. 069-04 (Proxy trap-free rejection, low priority) is ready
but not scheduled; it belongs to batch 3. 051-09 is in progress and out of this register's scope.

The private notification candidate is neither merged nor claimed. No performance band is approved.

## Residuals and their home

| Residual | Home item | Tracked by |
|---|---|---|
| Notification-shaped push does not deliver decisions | PERS-01 | 064-32 (open residual) |
| Consent-retry and storage behavior | STORE-01 | **Unfiled**: "064-35" is named only in bug 006 and the report; no slice file exists |
| getTld mirror; activity-map persistence (`eventGroupingEnabled`, `sessionStorageEnabled`) | STORE-01 | shared-gap-1 |
| Stale "in" consent cookie with page consent pending | CMD-08 | 067-03 residual |
| CNAME / FPID never recorded | DSE-01, DSE-02 | shared-gap-5 |
| Trusted Types; K5, K6, K7, K10 | NET-01 | shared-gap-1 |
| Blob beacon type, SCRIPT/IFRAME over-report, C5, C7, C8 | NET-01 | shared-gap-1 |
| 064-34 retry and generation residuals | CMD-08 | 064-34 |
| `customCode` incompatible by design | LAUNCH-01 | decision needed in batch 6 |
| Browser-oracle failure on the 064-32 docs commit, undiagnosed | PERS-01 | coordinator |
| Environment-gated skips (native-render, real-sdk, production-driver, guard custody) | EVID-01 | coordinator |

## Closure plan

Order is risk first: shared-neutral work that unblocks many items comes before wrapper-specific work.

| Batch | Items | Home layer | Depends on |
|---|---|---|---|
| 1 `shared-gap-1` | WIRE-02..05, ID-03, CMD-02, HND-01, NET-01 residuals, STORE-01 residuals | core, alloy | none |
| 2 `shared-gap-2` | CMD-04, CMD-10..12, PERS-01, AUD-01 | host, eds | batch 1 for wire facts |
| 3 `shared-gap-3` | CB-01..03, 069-04 | host | design decision (ADR) |
| 4 `shared-gap-4` | MED-01, PUSH-01, CONV-01, STRM-01, ADV-01 | core, alloy | design decision (ADR or FT-2) |
| 5 `shared-gap-5` | DS items, EVID-01 | tools | live authority for live-only evidence |
| 6 `coordinator` | LAUNCH-01, DBG-01, DSM-02, applicability re-verification of all 16 IP candidates, source/build identity | any | live grant, which does not exist today |

Critical path: batch 6 applicability and identity gate acceptance of everything, and batches 3 and 4
need a design decision before any code. Batches 1, 2 and 5 can run in parallel.

## Completion estimate

**None.** An estimate needs a resolved counting grain and a denominator enumerated across all FT-1
facets. FT-1 has closed only the command facet (above), so the denominator is still pending. FT-2
(media, push and streaming feasibility) is deferred and not started. The
batches and critical path above are ordering only, not a schedule.

## Open decisions

1. Validate the counting grain during FT-1. The denominator is not frozen before enumeration.
2. Complete the remaining read-only FT-1 facets and decompose bundled items before using them as
   countable outcomes.
3. Whether function-valued options (CB-01..CB-03) get a data-expression design, or an owner decision
   on their disposition. No exclusion is accepted meanwhile.
4. Whether `evaluateRulesets` becomes site-callable (CMD-11).
5. Who files the missing "064-35" consent-retry slice.
6. A live grant for LAUNCH-01, DBG-01 and DSM-02.

## Change log

- 2026-12-08: inventory-mapped subtotal of 54 items from the 123-row inventory at base `586d30a`.
- 2026-12-08: correction after frame critique. 54 relabeled a subtotal; frozen-denominator claim,
  accepted-numerator ratio and completion range removed; counting grain added; FT-1 attempted and
  blocked on missing hash-verified material.
- 2026-12-08: scope hold removed (071 is an additive crosswalk; 064 untouched). FT-1 re-checked
  against supplied custody pointers: Alloy bundle and source, `aem-martech` and ACDL not found.
- 2026-12-08: owner-approved one-time asset fetch verified (digests equal pins; source tag commit
  `a175b806…`). FT-1 command facet (17 commands) closed from unindexed source; facets 2-6 open;
  denominator still pending; no class, count or item changed.

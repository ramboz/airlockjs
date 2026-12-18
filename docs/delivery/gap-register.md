# Alloy full-parity gap register (071-01)

> Status: **304 required outcomes adopted after 071-01 reconciliation; 0 accepted at adoption.** Base `586d30a116ab003b18d561bd2ca10ab03bc0104a`
> (tree `31dafa1cb3577bc89d18175bdec9017e7bfb882a`). Docs only. Slice
> [071-01](../specs/071-alloy-full-parity-completion/slice-01-gap-register.md) is done; this does not close product outcomes.

## Summary

The 123 inventory rows map to **54 items** for placement and ownership. The **304 active
outcome IDs** in the current canonical tally are the frozen denominator for parity, not the
item or inventory totals. The [scorecard](status.md) adopted the denominator after reconciliation.

- **Accepted on head evidence: 113 of 304** (113 of 199 in scope after [ADR-0072](../decisions/adr-0072-descope-r55-5-rows.md) de-scoped the 105 R55-5 rows; release closeout blockers 3 and 4 remain open; 071-125 added S-04.4 (a consent hash is written for each `standard.version` key: after Adobe 2.0 then Adobe 1.0 both arms write both keys with the recorded hashes; the chamber after the Tier A grant of the Adobe 1.0 key under OD-C57-7, the Tier A boot seed of the adapter's hash mirror under OD-C57-8, and its narrowing to explicit grants under OD-C57-9; review commit PENDING-REVIEW-COMMIT); 071-123 added E-36.2 (Identity ID-sync failure does not reject sendEvent: the failure is BUILT BY THE TEST, a sink opt-in aborts the recorded ID-sync image hops; it is not recorded behaviour; owner decision OD-14, test sink only); 071-122 added E-39 (a corrupt ECID cookie makes getIdentity ask the server once, on the recorded s5-fresh identity/acquire; test config, owner decision OD-13: both arms set edgeDomain adobedc.demdex.net; no product change); 071-121 added E-20 (with no identity cookie in the answer the queued second request still goes out, one at a time, both arms, on the s6-in recording with thirdPartyCookiesEnabled off; response trigger only, test-side); 071-120 added SR-10.1 (getIdentity resolves null for a namespace the server did not return, shown on the recorded s2-base; no product change); 071-117 added SR-29.2 (Target migration cookies forwarded; open divergence with the option off: stock still honours an existing `mboxEdgeCluster` hint and uses `/ee/t34/`, the chamber, granted no cookie, uses `/ee/v1/`; pinned in the 071-117 test); 071-116 added SR-29.1 (prehidingStyle only for a rendering request); 071-115 added SR-25.4 (client side; the names written after an answer are the Edge's state:store keys, not client-derived (identity, cluster and consent names only read, consent cleared; pinned 2.31.1 min.js K(e,t) at byte 6348)); 071-113 added SR-37 and S-07 through the sink on recorded s1-base (stock and chamber send adobeAepValidationToken=<session>|<clientId> with the stored client id, reused on load 2); 071-114 added S-05 (the Apex probe cookie is expired and absent from the final jar on both arms; the Domain scope of surviving cookies stays pinned open); 071-119 added SR-35.2 (host-vetted local getIdentity override, OD-9); 071-118 added S-09 after the owner-granted Tier A change OD-8 (the stored click is overwritten with the page name on both arms); 071-105 added SR-06 (SR-29.1 and SR-29.2 stay open, pinned); 071-101 added SR-04.4 and SR-12.4 through the sink; 071-102 added SR-30.6 through the sink after the row-only product change; 071-103 added S-04.3 through the sink; 071-104 added SR-26.1 to SR-26.8 on a local stock recording (S-09 stays open); 071-110 added SR-09.2, SR-09.4 and SR-09.6 through the sink on recorded s1-base (SR-09.1, SR-09.3 and SR-09.5 stay open); 071-97 added SR-35.1 through the sink (SR-35.2 stays open); 071-98 added SR-28.1 and SR-28.2 by chamber-file `idMigrationEnabled` replays; 071-100 added SR-25.1 on a local stock recording; 071-87 added SR-25.2 and SR-35.3 on a local stock recording; 071-85 added SR-02.1, SR-02.2 and E-19.2 through the sink; 071-84 added SR-22.1 to SR-22.3 and SR-23.1 to SR-23.4 by chamber-file link-filter replays; 071-95 added SR-12.5 by the offline replay of the one live capture booted consent pending (both arms alike; the held-while-in-flight order is asserted and a no-suspend mutant fails it); 071-83 added E-15, E-16 and SR-21.1 to SR-21.4 by chamber-file hook replays; 071-94 added SR-27.2 by the offline replay of the 071-92 capture after the owner-approved seam change (a stored `general=in` consent cookie opens the seam); 071-93 added E-19.4 by the offline replay of the 071-92 capture; 071-86 accepted E-18 and E-19.3 through the sink; 071-90 accepted E-17.1 and E-17.2 through the sink and S-12.4 by the recorded-204 replay; 071-74 accepted S-04.1 through the sink (S-14 stays open, no-evidence); 071-72 accepted SR-30.7, SR-11.2 and S-04.5 through the sink; 071-71 accepted SR-04.2, SR-04.3, SR-12.3, SR-30.5 and SR-30.8 through the sink; 071-56 accepted SR-14.1 and SR-41.2, 071-60, 071-61, 071-62, 071-64, 071-63, 071-65 and 071-66 accepted 9, 8, 7, 3, 9, 1 and 4 more, 94 stay open and 105 are de-scoped; see the map). 16 items are candidates (compared-clean in the inventory), but closeout blockers
  3 and 4 (applicability on the measured head; source/build identity) are open. Compared-clean and
  differential results are not acceptance; "51 of 123" is not a progress figure.
- **A-11, A-13 and DS-12 stay live-only, required and open.** No live grant exists (the V19 hosted
  attempt's grant is spent).
- **Media, push, conversation and streaming stay visible, required and open.** "Incompatible" describes
  the current build only. It is not an accepted exclusion and does not lower the bar.
- **Completion timing remains open.** FT-3 bounds the residual inventory work; it does not estimate
  closure of mechanisms or live proof.

## Current canonical tally (as of the FT-3 closure, from f2ec50f5; labels reconciled from 2665febf)

This header is the one current tally. Every earlier running total (208, 232, 239, 247, 263, 271, 273) and
"pending baseline" or "denominator pending" phrase below is historical, kept for the change trail, and
superseded by this header. The frozen membership is every distinct ID in the first column of an E, S or SR
definition table, less the retirement IDs below. **Accepted on head evidence: 113 of 304** (071-125 added S-04.4 (a consent hash is written for each `standard.version` key: after Adobe 2.0 then Adobe 1.0 both arms write both keys with the recorded hashes; the chamber after the Tier A grant of the Adobe 1.0 key under OD-C57-7, the Tier A boot seed of the adapter's hash mirror under OD-C57-8, and its narrowing to explicit grants under OD-C57-9; review commit PENDING-REVIEW-COMMIT); 071-123 added E-36.2 (Identity ID-sync failure does not reject sendEvent: the failure is BUILT BY THE TEST, a sink opt-in aborts the recorded ID-sync image hops; it is not recorded behaviour; owner decision OD-14, test sink only); 071-122 added E-39 (a corrupt ECID cookie makes getIdentity ask the server once, on the recorded s5-fresh identity/acquire; test config, owner decision OD-13: both arms set edgeDomain adobedc.demdex.net; no product change); 071-121 added E-20 (with no identity cookie in the answer the queued second request still goes out, both arms, on the s6-in recording with thirdPartyCookiesEnabled off; response trigger only, test-side); 071-120 added SR-10.1 (getIdentity resolves null for a namespace the server did not return, shown on the recorded s2-base; no product change); 071-117 added SR-29.2 (Target migration cookies forwarded; open divergence with the option off: stock still honours an existing `mboxEdgeCluster` hint and uses `/ee/t34/`, the chamber, granted no cookie, uses `/ee/v1/`; pinned in the 071-117 test); 071-116 added SR-29.1 (prehidingStyle only for a rendering request); 071-115 added 1 row (SR-25.4, client side; the names written after an answer are the Edge's state:store keys, not client-derived (identity, cluster and consent names only read, consent cleared; pinned 2.31.1 min.js K(e,t) at byte 6348)); 071-113 added 2 rows (SR-37 and S-07) through the sink; 071-114 added 1 row (S-05); 071-119 added 1 row (SR-35.2, a host-vetted local getIdentity override replaces per top-level key (no deep merge) as on stock; OD-9); 071-118 added 1 row (S-09, the stored click is overwritten with the page name on both arms, after the owner-granted Tier A change OD-8); 071-105 added 1 row (SR-06, applyResponse processes the identity, personalization and state handles of the recorded body identically on both arms; SR-29.1 and SR-29.2 stay open, pinned); 071-101 added 2 rows (SR-04.4 and SR-12.4 through the sink); 071-102 added 1 row (SR-30.6 by the sink replay); 071-103 added 1 row (S-04.3 through the sink); 071-99 added 2 rows (SR-41.6 by the logged authoring-mode warning, the `enabled:false` request and no returned proposition, and S-06 by the session-storage debug key after `setDebug` true and false, both through the ADR-0073 sink with no product change); 071-104 added 8 rows (SR-26.1 to SR-26.8); 071-110 added 3 rows (SR-09.2, SR-09.4 and SR-09.6, subscribeRulesetItems through the sink on recorded s1-base, counted under owner decision OD-3 = (b), sha256 e11d2cdb…; SR-09.1, SR-09.3 and SR-09.5 stay open); 071-97 added 1 row (SR-35.1); 071-98 added 2 rows (SR-28.1 and SR-28.2 by chamber-file `idMigrationEnabled` replays); 071-100 added 1 row (SR-25.1); 071-87 added 2 rows (SR-25.2 and SR-35.3); 071-84 added 7 rows (SR-22.1 to SR-22.3, SR-23.1 to SR-23.4); 071-85 added 3 rows (SR-02.1, SR-02.2 and E-19.2 through the sink); 071-95 added 1 row (SR-12.5 by the offline replay of the 071-95 pending-boot live capture); 071-83 added 6 rows (E-15, E-16, SR-21.1 to SR-21.4); 071-94 added 1 row (SR-27.2 by the offline replay of the 071-92 capture, the 5th Tier A change, owner exception); 071-93 added 1 row (E-19.4 by the offline replay of the 071-92 capture; SR-12.5, SR-12.6 and SR-27.2 stay open); 071-86 added 2 rows; 071-90 added 3 rows; 071-74 added 1 row; 071-72 added 3 rows; 071-71 added 5 rows; 071-67: ADR-0072 de-scoped 105 rows, 43 of 199 in scope; 071-66 added 4 rows; 071-65 added 1 row; 071-63 added 9 rows; 071-55 baseline 86ea0f57 was 0; recounted by 071-56: SR-14.1 and SR-41.2 accepted; 071-60 added 9 rows, 071-61 added 8, 071-62 added 7 and 071-64 added 3; release closeout blockers 3 and 4 remain open; see [acceptance-map.md](acceptance-map.md)); no retained acceptance
applies to a current outcome without applicable evidence. Any membership change requires a dated
change-log entry naming the affected IDs and rationale, and a matching status change.

| Measure | Count |
|---|---|
| Defined IDs | **353** |
| Retired or folded (replaced by children or a named owner) | **49** |
| Active required outcomes | **304** (SR 206, E 66, S 32) |
| Inventory-mapped items (unchanged, subtotal only) | 54 |

Arithmetic: base 320 defined, 47 retired, 273 active (SR 179, E 62, S 32); this turn adds SR-17.1 to
SR-17.28 and E-28.1 to E-28.5 (33 IDs), retires SR-17 and E-28 (+2): 353, 49, 304.

**Retirement IDs.** This turn: SR-17, E-28. Earlier, by pass: the retired, alias and trace-only IDs of the canonical tally
view (c853e7e9; 29 retired or folded IDs, listed in that section); SR-30, SR-34, E-06; SR-28, SR-32, SR-33 and E-40 (folded); E-19; SR-02, SR-05,
SR-10, SR-11, SR-12, SR-14, SR-27; SR-03, SR-08; E-31. Each child list is in its own section.

**Proof stages (ordinary unexecuted proof, not membership).** The one authoritative case-to-batch
mapping is the table under "Synthetic proof grouping" in the FT-1 result. Each of the 14 RT groups,
RT-ORDER and T-CFG appears there exactly once, as a primary placement. FT-2 regressions are dependencies
of those batches, not alternative batches.

**What "tools" means here.** Items homed in `tools` (the DS-xx and EVID rows; `rig/` and `probes/`) are
server-side or recorded evidence and proof (reports, comparisons, recorded fixtures). They are not
product implementation, are not shipped runtime and do not reduce the bar. Live-only A-11, A-13 and
DS-12 stay required and open.

**Mechanism feasibility is separate from membership.** Where an obligation needs a design that does not
exist yet (function values, chunked bridge, push page capability), it is still counted. The
design only decides where the work goes and when it can be proved.

## FT-3: named, timeboxed residue

Timebox 45 minutes, read-only and static, with the parity-map worker and coordinator. The exit is a
source-backed membership disposition for each residual, not an execution or mechanism decision.

| Residue | Input | Owner | Exit | Depends on |
|---|---|---|---|---|
| E-28 recovery grain | Pinned `getPushSubscriptionDetails.js` | parity map | Record distinct return, retry and rejection outcomes, with equivalent retries parameterized | None |
| SR-17 helper and tracker effects | Pinned `createMediaHelper.js`, `createGetInstance.js` | parity map | Enumerate exported helper and tracker effects | None |
| Config key `filterClickProperties` (SR-22.3) | Hash-verified pinned bundle | coordinator | Locate references and inspect their roles | None |

Static exit met on Dec 8: the source dispositions are below. The bundle has one literal
`filterClickProperties` occurrence, in its validator declaration, and no observed call site.
Keep the config obligation without adding a callback effect. Synthetic proof remains queued in
the proof stages above; no SDK, browser or subscription was run for FT-3.

## Stock residue closure (static, 2026-12-08, from f2ec50f5)

Read: `PushNotifications/helpers/getPushSubscriptionDetails.js`, `MediaAnalyticsBridge/createMediaHelper.js`,
`createGetInstance.js`, `createMediaAnalyticsBridgeComponent.js`, and the only occurrence of
`filterClickProperties` in the retained source (`ActivityCollector/configValidators.js`). Nothing executed.

**E-28 (retired into five).** The failure outcomes differ, not just a parameter: the first two reject with the
original error, the third succeeds, the fourth rejects with a different error, the fifth rejects with the
browser error.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| E-28.1 | Subscribe fails and no existing subscription is found: the subscribe error rejects | `getPushSubscriptionDetails.js:89-118` | RT |
| E-28.2 | Subscribe fails, a subscription exists and `unsubscribe()` returns false: the subscribe error rejects | same | RT |
| E-28.3 | Subscribe fails, `unsubscribe()` returns true and the retry succeeds: the command resolves with endpoint and keys | same | RT |
| E-28.4 | The retry also fails: the retry's own error rejects, not the first error (the code comment says "original"; the code re-enters the function). The loop repeats while each retry leaves a subscription; this is one parameterized case, not an ID per pass | same | RT |
| E-28.5 | `getSubscription()` or `unsubscribe()` itself rejects: that rejection propagates | same | RT |

**SR-22.3 (resolved).** `filterClickProperties` appears only in the config validator (a callback key); no
invocation exists in the retained source. The key is accepted and nothing else happens, so it stays one
counted config-validation obligation. FT-3 also checked the retained bundle.

**SR-17 (retired into 28).** `getMediaAnalyticsTracker` rejects when `streamingMedia` is not configured
(E-24). Otherwise it logs and resolves:

| ID | Assertion | Proof |
|---|---|---|
| SR-17.1 | The result exposes the constant sets `Event`, `MediaType`, `PlayerState`, `StreamType`, `MediaObjectKey`, `VideoMetadataKeys`, `AudioMetadataKeys`, `AdMetadataKeys` | shape |
| SR-17.2 | `getInstance()` returns a tracker with its own state; the first valid start from null state mints its player ID | shape |
| SR-17.3 | `createMediaObject` with valid input returns `{sessionDetails}` with `length` rounded | shape |
| SR-17.4 | `createAdBreakObject` returns `{advertisingPodDetails}` mapping the position to `offset` and start time to `index` | shape |
| SR-17.5 | `createAdObject` returns `{advertisingDetails}` mapping the id to `name` and position to `podPosition` | shape |
| SR-17.6 | `createChapterObject` returns `{chapterDetails}` | shape |
| SR-17.7 | `createStateObject` returns `{name}` for a name matching `[a-zA-Z0-9_]{1,64}` | shape |
| SR-17.8 | `createQoEObject` returns `bitrate`, `droppedFrames`, `framesPerSecond` (from `fps`) and `timeToStart` (from `startupTime`) | shape |
| SR-17.9 | `createMediaObject` with invalid input logs a warning and returns `{}` | shape |
| SR-17.10 | `createAdBreakObject` with invalid input logs a warning and returns `{}` | shape |
| SR-17.11 | `createAdObject` with invalid input logs a warning and returns `{}` | shape |
| SR-17.12 | `createChapterObject` with invalid input logs a warning and returns `{}` | shape |
| SR-17.13 | `createStateObject` with invalid input logs a warning and returns `{}` | shape |
| SR-17.14 | `createQoEObject` with invalid input logs a warning and returns `{}` | shape |
| SR-17.15 | `trackSessionStart` with a valid media object sends the session start and returns that send's result | shape |
| SR-17.16 | `trackSessionStart` with an empty media object warns and returns `{}` | shape |
| SR-17.17 | `trackSessionStart` with valid input warns and instantiates a session when tracker state is null (first start or after `destroy`) | shape |
| SR-17.18 | `trackPlay` sends `play` | shape |
| SR-17.19 | `trackPause` sends `pause` | shape |
| SR-17.20 | `trackSessionEnd` sends `sessionEnd` | shape |
| SR-17.21 | `trackComplete` sends `sessionComplete` | shape |
| SR-17.22 | `trackError` sends `error` with the error name and source `player` | shape |
| SR-17.23 | With null tracker state, `track*` event methods warn and return `{}` (one parameterized case); `destroy` resets that state, but completion alone does not | shape |
| SR-17.24 | `trackEvent` maps `bufferComplete` and `seekComplete` to play, `stateStart` and `stateEnd` to a state update and `seekStart` to pause | shape |
| SR-17.25 | `trackEvent` with empty info or an unknown event type warns and returns `{}` | shape |
| SR-17.26 | `updatePlayhead` stores an integer for a number and ignores a non-number | shape |
| SR-17.27 | `updateQoEObject` stores the object and ignores a falsy value | shape |
| SR-17.28 | `destroy` warns and ends the session | shape |

The stored playhead and QoE are read back by the augmentation callback (SR-24.1, SR-24.2); that read
stays with SR-24 and is not a second outcome. Ambiguous or open: none that changes membership.

## Rules this register follows

- **Counting grain.** One unit is a *functionally verifiable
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
- **Placement** ([coordinator dispatch rules](alloy-delivery-plan.md#gap-register)): `core` shared core; `host` shared wrapped-SDK host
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

**FT-1 outcome: facets 1, 2, 3 and 6 closed; facets 4 and 5 mapped to observable-outcome units
(provisional; unresolved units and runtime-proof units flagged); denominator pending.** Input checks 1 and 2 below are history. Input check 3 supplied the source.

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
CB-01..CB-03, CMD-12, MED-01 and STRM-01. Semantics traversed (source coordinates relative to
`packages/core/src/`):

| Callback | Observed semantics |
|---|---|
| `onBeforeEventSend` | Runs in `event.finalize` (`core/createEvent.js:102-153`). Receives `{xdm, data}` copies the callback may replace; a throw cancels the event; `false` cancels; any other return sends; an emptied `xdm` is dropped |
| `onBeforeLinkClickSend` | Deprecated; validator warns; takes precedence over event grouping rules (`ActivityCollector/createInjectClickedElementProperties.js:58-64`) |
| `clickCollection.filterClickProperties` | Click-property filter; the deprecation text names `filterClickDetails`, a key the validator does not define (observation only) |
| `subscribeRulesetItems.callback` | Required; invoked per emission with propositions; command returns an `unsubscribe` handle (`RulesEngine/createSubscribeRulesetItems.js:131-149`) |
| `createMediaSession.getPlayerDetails` | Required for form 1; returns `{playhead, qoeDataDetails}` and is called at augmentation (`StreamingMedia/createMediaEventManager.js:64-68`) |
| `sendConversationEvent.onStreamResponse` | Called with stream events and `{error}` on failure or timeout (`BrandConcierge/createSendConversationEvent.js:102-142`, `createTimeoutWrapper.js`) |

Facet 2 is **closed** at six callbacks. Not claimed: runtime ordering across lifecycle hooks.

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
appId, trackingDatasetId}`. Completed keys: core `edgeConfigId` (alias of `datastreamId`);
ActivityCollector `downloadLinkQualifier`; Advertising `advertising.id5PartnerId`; Identity none
beyond the two above; Context default-enabled `web, device, environment, placeContext` and
default-disabled `highEntropyUserAgentHints, oneTimeAnalyticsReferrer`; StreamingMedia
`mainPingInterval` (10-50) and `adPingInterval` (1-10); Personalization
`autoCollectPropositionInteractions{AJO, Target}`. The combined validator rejects unknown keys and
requires `datastreamId` and `orgId` (`core/buildAndValidateConfig.js`). Audiences, DataCollector,
EventMerge, LibraryInfo and MediaAnalyticsBridge add none. Config keys map to CMD-01 and the
component items; ADV-01, MED-01, PUSH-01 and CONV-01 own the keys of the exposure-gated components.
Facet 3 is **closed**.

**Option keys (facet 1 depth, also closed):** `sendEvent` (`xdm.eventType, xdm.identityMap, type,
data, documentUnloading, renderDecisions, decisionScopes, personalization{decisionScopes, surfaces,
sendDisplayEvent, includeRenderedPropositions, defaultPersonalizationEnabled, decisionContext},
datasetId` (deprecated), `mergeId, edgeConfigOverrides, advertising.handleAdvertisingData`);
`applyResponse` (`renderDecisions, responseHeaders, responseBody.handle[], personalization`);
`applyPropositions` (`propositions[], metadata, viewName`); `evaluateRulesets` (`renderDecisions,
personalization.decisionContext`); `subscribeRulesetItems` (`surfaces, schemas, callback`);
`getIdentity` (`namespaces`); `appendIdentityToUrl` (`url`); `setConsent` (`consent, identityMap,
edgeConfigOverrides`); `createMediaSession` (two forms; `playerId, getPlayerDetails, xdm, playhead,
sessionDetails, edgeConfigOverrides`); `sendMediaEvent` (`playerId, xdm{eventType, mediaCollection},
playhead, sessionID`; 18 event types); `sendConversationEvent` (three forms: `message`+callback,
`xdm.conversation.feedback`, `data{type, payload}`+callback); `setDebug` (`enabled`).

### Facet 4: errors and early outcomes (partial)

Recorded from source, mapped to ERR-01 (shape already compared clean) and the owning command item:
configure called twice, command before configure, unknown command (lists available commands),
command skipped when configure failed (resolves never), option-validation failure with
`documentationUri`, "Streaming media is not configured." (`sendMediaEvent`,
`getMediaAnalyticsTracker`), "Push notifications module is not configured." (`sendPushSubscription`),
and the event cancel on `onBeforeEventSend` returning false. Each non-result is normalized to `{}`
when a command resolves a non-object. Further categories read from source (about 73 throw sites;
categories only, messages not transcribed): consent declined and pending; identity cookie not found
and legacy opt-in declined; network request failure; push preconditions (module unconfigured, no
service worker support, no push support, no registration, no VAPID key); BrandConcierge request
status and stream timeout; Advertising RampID timeout/retries and ID5 partner/object checks;
`loadScript` and `awaitSelector` failures; ECID cookie decode errors; `createEvent` finalize-order
errors (`core/createEvent.js:44,188`). The category list above is superseded by the
observable-outcome map below (E-01..E-39); exact message text per throw site stays a per-item
regression task, not an enumeration unit.

### Facet 5: results and side effects

Lifecycle hooks (`core/createLifecycle.js`): `onBeforeEvent, onBeforeRequest, onClick,
onComponentsRegistered, onDecision, onRequestFailure, onResponse`. Users: ActivityCollector
(BeforeEvent, Click, ComponentsRegistered), Advertising (BeforeEvent, ComponentsRegistered),
Audiences (Response), BrandConcierge (BeforeEvent), Consent (Response, RequestFailure), Context
(BeforeEvent), Identity (BeforeRequest, Response), MediaAnalyticsBridge (BeforeEvent, Response),
Personalization (BeforeEvent, BeforeRequest, Click, ComponentsRegistered, RequestFailure, Response),
RulesEngine (BeforeEvent, BeforeRequest, ComponentsRegistered, Response), StreamingMedia
(BeforeEvent, Response). DataCollector, EventMerge, LibraryInfo and PushNotifications register none.
Response handles consumed: `personalization:decisions, activation:push, activation:pull,
identity:exchange, identity:result, identity:persist, state:store`, the BrandConcierge conversation
handle and `media-analytics:new-session`; `locationHint:result` and `consent:preferences` are not
consumed (existing H-09/H-10). Result shapes: `getLibraryInfo` returns `{libraryInfo{version,
configs, commands, components}}`; `getIdentity` returns `{identity, edge}`; `appendIdentityToUrl`
returns `{url}`; `sendEvent`/`applyResponse` return the response object with `propositions`;
non-objects normalize to `{}`. Personalization registers 16 DOM-action modules
(`initDomActionsModules.js`: append/prepend/replace/set HTML, set text, set attribute, set style,
set image source, insert before/after, move, rearrange, remove, resize, custom code, collect
interactions) plus in-app-message, redirect, ruleset-item and measurement handlers. Side-effect
classes: cookies (`kndctr`, `mboxEdgeCluster`, `adobe_mc`, legacy `AMCV`, `demdex`), persistent and
session storage, network paths (`/v1/interact`, push and `/brand-concierge`), DOM mutation, timers
(media pings, stream timeouts) and script loading. The side-effect units S-01..S-22 below supersede
this class list; per-hook cookie and storage keys are verified per item, not enumerated here.

### Facet 6: nested payloads

Enumerated SDK semantics: option keys above, 16 DOM actions, 18 media event types, handle types,
`identityMap` entry fields (`authenticatedState` ambiguous/authenticated/loggedOut, `id`,
`namespace.code`, `primary`, `xid`). Dynamic and not SDK semantics: `xdm`, `data`, `payload`,
`sessionDetails`, `mediaCollection` content, `edgeConfigOverrides` content and server response
schemas. Facet 6 is **closed** on that split.

### Facets 4-5 at contract grain: observable outcomes (source-anchored, provisional)

Grain correction (coordinator, after `eae559db`): the unit is an **observable outcome that needs its
own assertion**, not a throw site, hook invocation or internal key. Throw, reject, cookie, storage,
network and timer sites found by a source-wide pattern scan (unindexed, hand-assigned, not
machine-verified) are **trace coverage** for these units. Sites are grouped only where the same
observable outcome is demonstrated by the source; otherwise they stay separate or are flagged.
Anchors are relative to `packages/core/src/`. "Proof" = what must be shown; every unit keeps its
parent item's class and none is accepted. **RT** marks a unit whose outcome cannot be settled from
static reading and needs controlled runtime proof.

**Error and early-outcome units**

| Unit | Observable outcome | Anchor | Item | Proof |
|---|---|---|---|---|
| E-01 | `configure` twice rejects with the "may only be configured once" message | `core/injectExecuteCommand.js:31` | CMD-01 | assert |
| E-02 | Any command before `configure` rejects "must be configured first" | `core/injectExecuteCommand.js:43` | CMD-01 | assert |
| E-03 | Unknown command rejects and lists available commands (incl. `configure`, `setDebug`) | `core/injectExecuteCommand.js:69` | CMD-01 | assert |
| E-04 | Option-validation failure: aggregated messages `'path': Expected X, but got Y` and `'path' is a required option` plus doc URI; one shape across the validator family (required, noUnknownFields, objectOf, arrayOf, mapOf) | `utils/validation/*.js`, `core/validateCommandOptions.js:27` | ERR-01 | assert per validator class |
| E-05 | `edgeConfigId` warns and maps to `datastreamId`, or rejects a conflicting value | `core/config/createCoreConfigs.js:32`, `utils/validation/createRenamedValidator.js:32-40` | CMD-01 | RT (which branch throws) |
| E-06 | Config validation failure: "Resolve these configuration problems" and `configure` rejects | `core/buildAndValidateConfig.js:20` | CMD-01 | assert |
| E-07 | Commands issued after a failed `configure` reject with `must be configured first` (corrected by 071-63; the earlier wording "never resolve" was wrong, see the 2026-12-12 log line) | `core/injectExecuteCommand.js:64-113` | CMD-01 | RT |
| E-08 | Component init/registration failure rejects `configure` with stacked message | `core/initializeComponents.js:29`, `core/createComponentRegistry.js:22,27` | CMD-01 | trace only (no public trigger with the fixed component set) |
| E-09 | Duplicate command name across components | `core/createComponentRegistry.js:51` | n/a | trace only (internal invariant) |
| E-10 | `getIdentity` rejects `CORE` namespace when third-party cookies are disabled | `components/Identity/getIdentity/createGetIdentityOptionsValidator.js:43` | CMD-05 | assert |
| E-11 | Network failure: "Network request failed.", `onRequestFailure` callbacks run, error re-thrown | `core/network/injectSendNetworkRequest.js:97`, `core/edgeNetwork/handleRequestFailure.js` | ERR-01 | assert |
| E-12 | Non-success status or malformed body: throws with status and body, `onRequestFailure` runs | `core/edgeNetwork/injectProcessWarningsAndErrors.js:31` | ERR-01 | assert |
| E-13 | Server `warnings`/`errors` arrays in a valid body are logged or thrown | `core/edgeNetwork/injectProcessWarningsAndErrors.js:35+` | ERR-01 | **resolved**: warnings logged, errors logged as non-fatal, never thrown; assert the command still resolves (`core/edgeNetwork/injectProcessWarningsAndErrors.js:35-44`) |
| E-14 | Demdex-blocked failure retried without the third-party domain | `core/edgeNetwork/injectSendEdgeNetworkRequest.js:44,147` | NET-01 | RT |
| E-15 | `onBeforeEventSend` throws: `onRequestFailure` runs, command rejects with the error | `core/createEventManager.js:70-80` | CB-01 | assert |
| E-16 | `onBeforeEventSend` returns `false`: logged, `onRequestFailure` runs, command **resolves `undefined`** (not an error); 071-83: stock resolves `{}` and the chamber handle `{ propositions: [], decisions: [], destinations: [] }` (pinned), and `onRequestFailure` running is not checked (not captured) | `core/createEventManager.js:84-95` | CB-01 | assert |
| E-17 | Consent declined after `setConsent out` rejects "The user declined consent." | `core/consent/createConsentStateMachine.js:74,86` | CMD-08 | **resolved**: line 74 (`discardAll`) rejects events already queued while consent was pending when it becomes `out`; line 86 (`awaitOut`) rejects new events after `out`. Two states, two assertions, counted once as E-17 (multi-assertion unit) |
| E-18 | Consent never set and `defaultConsent out`: "No consent preferences have been set." | `core/consent/createConsentStateMachine.js:82` | CMD-08 | assert |
| E-19 | **Retired into E-19.1 to E-19.4** (pending-consent send versus `appendIdentityToUrl`; see Count review) | `core/createEventManager.js:70`; `components/Identity/createComponent.js:103-133` | CMD-08, CMD-06 | RT |
| E-20 | Identity cookie absent after wait: "Identity cookie not found." (two paths: lines 36, 45) | `components/Identity/injectAwaitIdentityCookie.js:36,45` | CMD-05 | **resolved**: both paths (response without cookie, request failure without cookie) reject only the internal identity wait so the queued events go out one at a time without identity (`components/Identity/injectAwaitIdentityCookie.js:20-47`). One observable assertion with two triggers; the rejection text is trace-only; the warning is logged on the response path only. 071-121: response trigger shown; request-failure trigger not shown (no second recorded entry after a failure) |
| E-21 | Legacy opt-in declined rejects | `components/Identity/visitorService/awaitVisitorOptIn.js:29` | CMD-05 | assert |
| E-22 | `sendMediaEvent` without streaming config rejects "Streaming media is not configured." | `components/StreamingMedia/createStreamingMediaComponent.js:49` | MED-01 | assert |
| E-23 | `createMediaSession` without streaming config rejects the same message | `components/StreamingMedia/createTrackMediaSession.js:22` | MED-01 | assert |
| E-24 | `getMediaAnalyticsTracker` without streaming config rejects the same message | `components/MediaAnalyticsBridge/createMediaAnalyticsBridgeComponent.js:54` | MED-01 | assert |
| E-25 | `sendMediaEvent` for an unknown or missing session rejects | `components/StreamingMedia/createTrackMediaEvent.js:51` | MED-01 | assert |
| E-26 | `sendPushSubscription` unconfigured rejects "Push notifications module is not configured." | `components/PushNotifications/index.js:84` | PUSH-01 | assert |
| E-27 | Push preconditions, one outcome each: no service-worker support; no push support; permission not granted; no registration; no VAPID key | `components/PushNotifications/helpers/getPushSubscriptionDetails.js:42,46,52,62,67` | PUSH-01 | assert x5 |
| E-28 | Retired parent: subscribe failure and recovery are covered by E-28.1 to E-28.5 | `components/PushNotifications/helpers/getPushSubscriptionDetails.js:89-118` | PUSH-01 | not counted |
| E-29 | Push tracking call with missing config field: "Cannot send tracking call. <field> is missing." | `components/PushNotifications/request/makeSendServiceWorkerTrackingData.js:74` | PUSH-01 | assert |
| E-30 | Conversation HTTP failure: "Request failed with status N", logged, with retry delay | `components/BrandConcierge/createSendConversationServiceRequest.js:44-68` | CONV-01 | RT (retry count and delay) |
| E-31 | Retired parent: command rejection and late callback-only failure are covered by E-31.1 and E-31.2 | See child anchors | CONV-01 | not counted |
| E-32 | Stream idle timeout delivers a timeout error event | `components/BrandConcierge/createTimeoutWrapper.js:30-32` | CONV-01 | RT |
| E-33 | Advertising identity failures: RampID timeout; RampID max retries; ID5 partner ID missing; ID5 object absent after load | `components/Advertising/identities/collectRampId.js:72,80`, `collectID5Id.js:34,41` | ADV-01 | **resolved**: non-fatal. `Promise.allSettled` plus an outer catch that logs (`components/Advertising/handlers/onBeforeSendEventHandler.js:70-130`) and `.catch(() => null)` in `identities/collectAllIdentities.js:15-55`; the failed id is omitted and the event is still sent. One observable assertion; rejection messages are trace-only; RampID is skipped on Chrome (separate behavior). Planned gap (OD-C57-6, owner decision 2026-12-17): vendor script/iframe loads are not bridged; follow-up spec 073. |
| E-34 | Advertising ad-conversion and click-through handler errors re-thrown | `components/Advertising/handlers/createAdConversionHandler.js:42`, `clickThroughHandler.js:92` | ADV-01 | **resolved**: component-internal, not command-reachable (Advertising adds no command; triggered from `Advertising/createComponent.js:42`). `sendAdConversion` catches and logs (`handlers/sendAdConversion.js:67`); the handler re-throws are trace-only. Observable only via the network call and log |
| E-35 | Click-collection failure is logged by `handleError`, not surfaced as a command rejection | `components/ActivityCollector/attachClickActivityCollector.js:42` | LIFE-01 | assert 2026-12-16, 071-111: on the recording stock does not log it quietly: the throw of a filter surfaces as an unhandled page rejection (`onClick lifecycle hook ... Caused by: filter boom`), while the chamber sends nothing and reports `click-filter-threw` diagnostics only. Both send no click request and reject no command. E-35 stays open; closing it needs a Tier A change at `adapters/eds/link-click.js:175-191`. |
| E-36 | Audiences destination failure and Identity id-sync failure intentionally do not reject `sendEvent` (two assertions) | `components/Audiences/injectProcessDestinations.js:55`, `components/Identity/injectProcessIdSyncs.js:32` | ERR-01 | assert x2 |
| E-37 | Redirect failure re-thrown from the redirect handler | `components/Personalization/handlers/createProcessRedirect.js:49` | PERS-01 | **resolved**: contained. On collect failure the hiding element is shown again and the error re-thrown to the renderer, which settles it with `allSettled` and returns no display notification (`handlers/createProcessRedirect.js:49`, `handlers/createProcessPropositions.js:43-60,103`). Assert element restored and no notification; the re-throw is trace-only |
| E-38 | `loadScript` failure and `awaitSelector` "Could not find: …" timeouts | `utils/dom/loadScript.js:68,80`, `utils/dom/awaitSelector.js:26,61,93,114` | PERS-01 | trace only unless a command-level path is shown |
| E-39 | ECID decode failures (invalid varint x2, "No ECID found in cookie.") | `utils/createDecodeKndctrCookie.js:104,114,210,218` | CMD-05 | **resolved; accepted by 071-122 (test config: edgeDomain adobedc.demdex.net, OD-13)**: the decoder catches every decode failure, warns and returns `null` (`utils/createDecodeKndctrCookie.js:222-250`); callers are `core/identity/createIdentity.js:67` (identity not marked acquired) and `components/BrandConcierge/createSendConversationEvent.js:70` (sends a null ECID). One observable assertion; the four throw sites are trace-only |

**Side-effect units** (cookies, storage, transport, DOM, timers; reads are not side effects)

| Unit | Observable effect | Anchor | Item | Proof |
|---|---|---|---|---|
| S-01 | Response `state:store` handle writes cookies with server-given attributes | `core/createCookieTransfer.js:89` | STORE-01 | assert |
| S-02 | Audiences destination writes cookies from the response | `components/Audiences/injectProcessDestinations.js:37` | AUD-01 | assert. OD-C57-5 denied 2026-12-17: the cookie grant list stays fixed (ADR-0007). |
| S-03 | Legacy `AMCV` `MCMID|<ecid>` cookie written when ID migration is on | `components/Identity/createLegacyIdentity.js:63` | CMD-05 | assert |
| S-04 | Consent cookie removed and consent-hash storage written or cleared | `components/Consent/createStoredConsent.js:25`, `createConsentHashStore.js:21,48` | CMD-08 | assert x2 (cookie removal; hash store) |
| S-05 | Apex-domain probe sets then removes a cookie (cleanup behavior) | `utils/getApexDomain.js:36,39` | STORE-01 | RT |
| S-06 | `setDebug` persists to session storage | `core/createLogController.js:39` | CMD-02 | assert |
| S-07 | Assurance validation client ID persisted | `utils/request/createGetAssuranceValidationTokenParams.js:23` | DBG-01 | RT |
| S-08 | Rules-engine storage written on decisions and cleared | `components/RulesEngine/utils/storage.js:27,45` | PERS-01 | assert x2 |
| S-09 | Click activity stored, then overwritten with the page name | `components/ActivityCollector/createClickActivityStorage.js:19,30` | LIFE-01 | assert |
| S-10 | Push subscription details cached | `components/PushNotifications/request/makeSendPushSubscriptionRequest.js:80` | PUSH-01 | assert |
| S-11 | Namespaced storage prefix and persistent/session split | `utils/injectStorage.js:50,63` | STORE-01 | trace only (infrastructure; asserted through S-04, S-06, S-08..S-10) |
| S-12 | Transport choice: `sendBeacon` when available, fall back to `fetch` if it returns false; data-collection requests use beacon in the unload case | `core/network/requestMethods/injectSendBeaconRequest.js:16`, `utils/request/createDataCollectionRequest.js:22-51` | NET-01 | assert x2 |
| S-13 | Beacon response edge info is merged (not overwritten) | `components/Identity/createComponent.js:55` | CMD-05 | assert |
| S-14 | Network retry delay timer | `core/network/injectSendNetworkRequest.js:58` | NET-01 | RT |
| S-15 | Redirect via `location.href` vs `location.replace` | `components/Personalization/dom-actions/createRedirect.js:16,18` | PERS-01 | assert x2 |
| S-16 | Custom-code and script actions inject `<script>` into head or a parent | `components/Personalization/dom-actions/scripts.js:32,99` | PERS-01 | assert x2 |
| S-17 | In-app message iframe inserted into the DOM | `components/Personalization/in-app-message-actions/actions/displayIframeContent.js:101-253` | PERS-01 | RT (insertion variants) |
| S-18 | SurferID element appended to body | `components/Advertising/identities/collectSurferId.js:32,37` | ADV-01 | assert. Planned gap (OD-C57-6, owner decision 2026-12-17): vendor script/iframe loads are not bridged; follow-up spec 073. |
| S-19 | RampID and ID5 script loading (two scripts) | `collectRampId.js:139`, `collectID5Id.js:85` | ADV-01 | assert x2 |
| S-20 | Media ping timers (session ping; response-handler ping) | `components/StreamingMedia/createTrackMediaEvent.js:86`, `createMediaResponseHandler.js:32` | MED-01 | RT |
| S-21 | Conversation stream timeout resets on each event | `components/BrandConcierge/createTimeoutWrapper.js:41,54,66` | CONV-01 | RT |
| S-22 | Advertising identity wait timers (RampID, ID5, SurferID) | `collectRampId.js:90,220`, `collectID5Id.js:96`, `collectSurferId.js:67` | ADV-01 | RT. Planned gap (OD-C57-6, owner decision 2026-12-17): vendor script/iframe loads are not bridged; follow-up spec 073. |

> 071-98 note: with `idMigrationEnabled` true the chamber writes the `AMCV_<org>` cookie host-only, where stock sets a Domain (`.host`); with a seeded cookie stock adds a Domain cookie and keeps the seed, the chamber overwrites it in place. S-03 (accepted in 071-61) asserts the cookie's name and value (`MCMID|<ecid>`) on the chamber alone, not its attributes, so its accepted claim is not contradicted; the Domain divergence is an open attribute question, not a granted Tier A change.

> 071-114 note: on s1-base and s2-base both arms settle the probe on the same host and clean it up (S-05 accepted for cleanup only). On s1-base, the identity and cluster cookies differ in Domain: stock writes them with `.host`, the chamber writes them host-only (the write-back attribute form, as in 071-98 and S-01; on s2-base only `cluster` is rewritten). On s2-base the chamber also ends with two `kndctr_<org>_cluster` cookies (the seeded `.host` one plus a new host-only one). This divergence is open, outside S-05, and a Tier A question; the worklist clause "identity cookie lands on the same apex domain" is not claimed. Pinned for s1-base in `test/adobe-071-114-apex-probe.test.js`.

**Lifecycle hooks** stay trace coverage. The assertion is the outcome each hook produces (E-11,
E-12, E-15, E-16, S-01..S-04, S-08, S-13). **Unresolved unit:** the relative ordering of
`onBeforeEvent`, `onBeforeRequest`, `onResponse` and `onRequestFailure` across components is not
derivable by static reading alone and needs controlled runtime proof (RT-ORDER).

**Synthetic proof grouping (authoritative case-to-batch mapping; documented, not executed).** One task
builds a single synthetic harness: a stub transport and fake clock drive the pinned build through
scripted scenarios, recording call order and observable outcomes only. Each case below has exactly one
primary batch. A case that also appears in another fixture reuses that fixture; it is not placed twice.

| Batch | Fixture | Primary cases (exactly once) |
|---|---|---|
| (a) | Configuration and command lifecycle | T-CFG; E-05; E-07 |
| (b) | Transport, consent and hook order | RT-ORDER; E-14; E-19.x (E-19.1 to E-19.4); S-14 |
| (c) | Identity, cookies and storage | S-05; S-07 |
| (d) | DOM | S-17 |
| (e) | Fake-clock component families | E-28.x (E-28.1 to E-28.5); E-30; E-32; S-20; S-21; S-22 |

Check: the 14 original RT groups (E-05, E-07, E-14, E-19.x, E-28.x, E-30, E-32, S-05, S-07, S-14, S-17,
S-20, S-21, S-22) plus RT-ORDER and T-CFG are 16 placements, each in one row. Consent-declined queue
discard (E-17) and the beacon fallback (S-12) are asserted inside batch (b) but are not RT groups.
FT-2 regressions (M1 to M4, P1 to P4, S1 to S5, C1 to C3) are dependencies: M1 to M4 need batch (a);
S1 to S5 and C1 to C3 need batch (e) and the streaming contract; P1 to P4 need batch (a) and the push
capability. Routes to the same assertion are not recounted.

**Counts (provisional, trace-derived, not a denominator).** 39 error units (E-01..E-39) and 22
side-effect units (S-01..S-22). Within them: 4 trace-only (E-08, E-09, E-38, S-11) plus the
internal throw sites folded into resolved units (E-20 text, E-33 messages, E-34, E-39 throws,
E-37 re-throw); **0 unresolved on static reading** (E-13, E-17, E-20, E-33, E-34, E-37, E-39
resolved by caller paths); 14 `RT` (E-05, E-07,
E-14, E-19.x, E-28.x, E-30, E-32, S-05, S-07, S-14, S-17, S-20, S-21, S-22); RT-ORDER remains the one
open runtime-proof unit. E-34 is not command-reachable (internal, observable only as a log and
network call).
Groups that needed several assertions were later split or folded as shown in the current canonical
tally. Outcome owners are their mapped register items.

### Candidate census and bundled-item decomposition

Grain: one unit per independently verifiable behavior. Candidate unit families: commands 17;
config keys (core 7 plus `edgeConfigId` alias, and the per-component keys in facet 3); option keys
per command as listed; callbacks 6; lifecycle hooks 7; consumed handle types 9; DOM actions 16;
media event types 18; error categories per owner. Bundled items map as: CMD-03 (`sendEvent`) to its
option keys; MED-01 to `createMediaSession` (2 forms), `sendMediaEvent` (18 types),
`getMediaAnalyticsTracker` and `streamingMedia` config; CONV-01 to three message forms; WIRE-01 to
handle types; PUSH-01 to `sendPushSubscription` and its five preconditions. Every unit keeps its
parent item's class and owner; none is accepted.

**Historical FT-1 census, superseded by the current canonical tally.** FT-1 identified 14 groups
needing controlled proof plus RT-ORDER. Those checks remain in the proof queue.

### Facet status and what stays open

| Facet | Status |
|---|---|
| 1. Commands (17) | **Closed** at registration and top-level option level |
| 2. Callbacks | **Closed** (6) |
| 3. Config keys | **Closed** |
| 4. Errors | Mapped to 39 observable-outcome units (provisional); 0 unresolved on static reading, 4 trace-only |
| 5. Results and side effects | Mapped to 22 side-effect units (provisional); lifecycle ordering unresolved (RT-ORDER) |
| 6. Nested payloads | **Closed** (dynamic vs enumerated split) |

All evidence is unindexed local source parsing at upstream `a175b806` (tree `4368cfff`); no bundle
behavior was observed at this stage and revision identity is not byte equivalence. The current
canonical tally supersedes this pass; its runtime-proof groups and RT-ORDER stay open.
Media (MED-01), push (PUSH-01), conversation (CONV-01) and streaming (STRM-01) stay visible,
required and open, and no exclusion is accepted. Accepted numerator stays 0.

**Bounded missing path:** the 7 flagged units (E-13, E-17, E-20, E-33, E-34, E-37,
E-39) are resolved by caller paths; remaining is one controlled runtime proof task for the 14 `RT` units and
RT-ORDER (no live access needed). Both fit one timeboxed task; no owner decision is required.

## Historical outcome index and crosswalk (superseded by the current canonical tally)

Rule: a canonical outcome is one behavior that needs its own assertion. Commands, options, hooks,
handles, aliases and callbacks are **routes**; a route folded onto an existing outcome is not counted
again. Primary placement and dependencies are **linked work** on an outcome, never a second outcome.
Static parsing of pinned source only. Placement here is a dispatch proposal, not product approval.
No scope or grant is reduced; no percentage; accepted stays 0.

### Alias and multi-route folds

| Canonical outcome | Routes folded in (not recounted) | Units | Owner item | Proof |
|---|---|---|---|---|
| Datastream id required/accepted | `edgeConfigId` alias of `datastreamId`; renamed-key validator | E-05 | CMD-01 | RT |
| Deprecated input handled | `sendEvent.datasetId` maps to the event dataset override in stock; `onBeforeLinkClickSend` is a separate callback route | SR-04 override route + CB-03 route | CMD-03, CB-03 | RT |
| Streaming media not configured, rejected | `createMediaSession`, `sendMediaEvent`, `getMediaAnalyticsTracker` | E-22, E-23, E-24 fold to one | MED-01 | assert |
| Consent declined (out and pending states) | two states, one multi-assertion unit | E-17 | CMD-08 | assert (multi) |
| Identity cookie not found | two triggers, one observable outcome | E-20 | CMD-05 | assert |
| Beacon versus fetch transport | choice by size/unload; one multi-assertion unit | S-12 | NET-01 | assert (multi) |
| Conversation message delivered | three message forms of `sendConversationEvent`; `onStreamResponse` route | CONV-01 forms | CONV-01 | shape unresolved |
| Streamed chunks reach the caller | `onStreamResponse`, conversation streaming responses | STRM-01 | STRM-01 | shape unresolved |
| Media session details supplied | `getPlayerDetails` callback; tracker result handle | MED-01 | MED-01 | shape unresolved |
| Push subscription recorded | `sendPushSubscription`; five preconditions are separate error outcomes | PUSH-01 | PUSH-01 | shape unresolved |
| Ruleset items subscribed | `subscribeRulesetItems` plus its callback (decisions as data) | CMD-12 | CMD-12 | assert |

Everything else in E-01..E-39 and S-01..S-22 is already one unit per outcome and maps to itself.

### Counts after folding (provisional index, not a denominator)

- Static units 61 (39 E, 22 S); folding E-22..E-24 gives **59** candidate outcomes.
- 4 are trace-only and not observable (E-08, E-09, E-38, S-11): **55** observable candidates.
- Of those, 14 need controlled runtime proof (RT) and RT-ORDER stays open as a cross-cutting proof.
- Four feature families (MED-01, PUSH-01, CONV-01, STRM-01) and the live-only holds (A-11/LAUNCH-01,
  A-13/DBG-01, DS-12/DSM-02) are kept as required and open; their outcomes are not assumed.

### Success-result assertions (static, from facets 1 to 3; added 2026-12-08)

One row per success outcome that needs its own assertion, built only from the enumerated command,
callback and config evidence above. Routes folded onto an existing row are not recounted: the
`debugEnabled` key folds into SR-02; `edgeConfigId` into SR-01; `datasetId` into the SR-04
override route (`DataCollector/index.js:61-71`, not the E-05 renamed validator). A grouped row
lists its sub-assertions. Unexecuted proof is acceptance evidence still to be gathered and does not
exclude or discount a required behavior. "Shape" marks a contract shape not yet supported by the
current airlock (function values, chunking, page capability).

| Outcome | Success assertion | Owner item | Proof / flag |
|---|---|---|---|
| SR-01 | `configure` accepts a valid config and applies it | CMD-01 | assert |
| SR-02 | `setDebug{enabled}` and `debugEnabled` toggle debug state | CMD-02 | assert |
| SR-03 | `sendEvent` resolves the normalized result | CMD-03 | assert |
| SR-04 | `sendEvent` request carries `xdm`, `data`, `type`, `mergeId`, `edgeConfigOverrides` (grouped, 5) | WIRE-01 | assert |
| SR-05 | Decisions and rendering follow `renderDecisions`, `decisionScopes`, `personalization` (routes from `sendEvent`, `applyResponse`) | PERS-01 | assert |
| SR-06 | `applyResponse` processes handles as a received response | CMD-04 | assert |
| SR-07 | `applyPropositions` renders the supplied propositions | CMD-10 | assert |
| SR-08 | `evaluateRulesets` returns evaluated propositions (rig-only) | CMD-11 | assert |
| SR-09 | `subscribeRulesetItems` invokes the callback per emission and returns `unsubscribe` (grouped, 2) | CMD-12 | shape (callback value) |
| SR-10 | `getIdentity` resolves ECID and CORE per `namespaces` | CMD-05 | assert |
| SR-11 | `appendIdentityToUrl` returns the URL with `adobe_mc` | CMD-06 | assert |
| SR-12 | `setConsent` resolves and gates egress; `identityMap`, `edgeConfigOverrides` fold in | CMD-08 | assert |
| SR-13 | `createEventMergeId` returns an id usable as `eventMergeId` | CMD-09 | assert |
| SR-14 | `getLibraryInfo` returns `libraryInfo{version, configs, commands, components}` | CMD-07 | assert |
| SR-15 | `createMediaSession` (2 forms) resolves a session id | MED-01 | shape (callback value) |
| SR-16 | `sendMediaEvent` sends each of the 18 event types (grouped, 18) | MED-01 | assert |
| SR-17 | Retired parent: the tracker result is covered by SR-17.1 to SR-17.28 | MED-01 | not counted |
| SR-18 | `sendPushSubscription` submits the subscription | PUSH-01 | shape (page capability) |
| SR-19 | `sendConversationEvent` resolves for `message`, feedback and `data` forms (grouped, 3) | CONV-01 | shape (streaming) |
| SR-20 | `onStreamResponse` receives stream events and `{error}` | STRM-01 | shape (chunked bridge) |
| SR-21 | `onBeforeEventSend`: replace payload, `false` cancels, throw cancels, empty `xdm` dropped (grouped, 4) | CB-01 | shape (callback value) |
| SR-22 | `clickCollection.filterClickProperties` filters click properties | CB-02 | shape (callback value) |
| SR-23 | `onBeforeLinkClickSend` (deprecated) takes precedence over grouping | CB-03 | shape (callback value) |
| SR-24 | `getPlayerDetails` is called at augmentation and supplies playhead and QoE | MED-01 | shape (callback value) |
| SR-25 | `orgId`, `datastreamId`, `edgeDomain`, `edgeBasePath` shape the request URL | WIRE-01 | assert |
| SR-26 | `clickCollection` keys control link-click capture (grouped, 6) | LIFE-01 | assert |
| SR-27 | `defaultConsent` sets the initial consent state | CMD-08 | assert |
| SR-28 | `thirdPartyCookiesEnabled`, `idMigrationEnabled` change identity cookies | STORE-01 | assert |
| SR-29 | `prehidingStyle`, `targetMigrationEnabled`, `autoCollectPropositionInteractions`, `personalizationStorageEnabled` (grouped, 4) | PERS-01 | assert |
| SR-30 | `context` default and opt-in fields are collected | CTX-01 | assert |
| SR-31 | `advertising` config (`rampIdJSPath`, `dspEnabled`, `advertiserSettings`, `id5PartnerId`) | ADV-01 | assert |
| SR-32 | `streamingMedia` config and ping intervals (10-50, 1-10) | MED-01 | assert |
| SR-33 | `pushNotifications` config (`vapidPublicKey`, `appId`, `trackingDatasetId`) | PUSH-01 | shape (page capability) |
| SR-34 | `conversation` config (`stickyConversationSession`, `streamTimeout`) | CONV-01 | shape (streaming) |

Counts: 34 success candidates; **12** carry a flagged shape (SR-09, SR-15, SR-17 to SR-24, SR-33,
SR-34) and the other 22 are ordinary unexecuted proof. Together with the 55 error and side-effect
candidates the index has **89 provisional entries**, not 89 distinct observable outcomes.

The SR and E/S pairing is below. Before freezing, resolve the contract-shape questions and split
groups wherever individual behaviors can fail independently.
No denominator, percentage or accepted count is stated; accepted stays 0.

#### SR and E/S pairing (static, 2026-12-08)

Rule: a pair is a **duplicate** only if it drives the same condition and has the same observable
assertion; the duplicate sub-assertion is owned by the E/S unit and removed from the SR row.
Different conditions or independently failing outcomes are **distinct** (for example consent state
versus cookie storage, routing URL versus transport choice, success result versus its error).
"Grouped" means one row keeps several independently falsifiable assertions. A row that keeps a
residual stays a candidate; no row is removed whole.

| SR | Paired E/S | Relation | Result |
|---|---|---|---|
| SR-01 | E-01, E-02, E-06, E-07 | distinct (success versus each failure) | none removed |
| SR-02 | S-06 | distinct (debug state versus session-storage persistence) | none removed |
| SR-03 | E-16 | distinct (result shape versus the `false` cancel) | none removed |
| SR-04 | S-12 | distinct (body fields versus transport) | none removed |
| SR-05 | S-08, S-15, S-16, S-17 | distinct (decisions delivered versus storage and per-action DOM effects) | none removed |
| SR-06 | S-01 | distinct (handle processing versus cookie write) | none removed |
| SR-07 | S-15, S-16, S-17 | distinct (command result versus per-action effect; the action effect is owned by S-15..S-17 when driven through any route) | none removed |
| SR-08, SR-11, SR-13, SR-14 | none | standalone | none removed |
| SR-09 | S-08 | distinct; shape | none removed |
| SR-10 | E-10, E-20, E-21, S-03, S-13 | distinct (resolve versus the rejections and effects) | none removed |
| SR-12 | E-17, E-18, E-19, S-04 | distinct (consent state versus cookie and hash storage; each fails independently) | none removed |
| SR-15, SR-16, SR-17 | E-22..E-25, S-20 | distinct (success versus not-configured and unknown-session errors; ping timers separate) | none removed |
| SR-18 | E-26..E-29, S-10 | distinct (submit versus preconditions, retry and cache) | none removed |
| SR-19 | E-30, E-31 | distinct (success forms versus failure) | none removed |
| SR-20 | E-31, E-32 | **duplicate** for the `{error}` and timeout deliveries | keeps stream events only |
| SR-21 | E-15, E-16 | **duplicate** for throw-cancels and `false`-cancels | keeps payload replace and emptied-`xdm` drop (2) |
| SR-22, SR-23 | E-35 | distinct (filter and precedence versus logged failure) | none removed |
| SR-24 | none | standalone; shape | none removed |
| SR-25 | E-11, E-12, S-12 | distinct (routing URL versus failures and transport choice) | none removed |
| SR-26 | S-09 | **duplicate** for `sessionStorageEnabled` on (stored, then overwritten with the page name) | keeps the off path and 5 other keys |
| SR-27 | E-18, E-19 | **duplicate** for `defaultConsent` out and pending | keeps `in` |
| SR-28 | S-03, E-10, E-14 | **duplicate** for `idMigrationEnabled` (same `AMCV` write); distinct for `thirdPartyCookiesEnabled` cookie behavior (E-10 is its own rejection, E-14 the blocked retry) | keeps the third-party cookie effect |
| SR-29 | S-08, E-37 | **duplicate** for `personalizationStorageEnabled` on; distinct for prehiding and migration | keeps 3 of 4 |
| SR-30 | none | standalone | none removed |
| SR-31 | E-33, S-18, S-19, S-22 | **duplicate** for `rampIdJSPath` script load (S-19); `id5PartnerId` missing is E-33 (distinct error) | keeps the remaining keys |
| SR-32 | S-20 | **duplicate** for ping intervals driving timers | keeps `channel`, `playerName`, `appVersion` in the payload |
| SR-33 | E-27, E-29 | **duplicate** for missing VAPID key and missing tracking field | keeps successful config use |
| SR-34 | E-32, S-21 | **duplicate** for `streamTimeout` error delivery and reset | keeps `stickyConversationSession` |

Totals: 10 rows carry a removed duplicate, **15 duplicate sub-assertions** now owned by E/S units
(SR-20 2, SR-21 2, SR-26 1, SR-27 2, SR-28 1, SR-29 1, SR-31 1, SR-32 1, SR-33 2, SR-34 2); 24 rows
are wholly distinct or standalone. Because grouped rows keep their residuals, the candidate count
stays **89 rows**, with 15 duplicate sub-assertions excluded from the SR side.

Classification of E/S units against this pairing:

| Class | Units |
|---|---|
| Internal or trace only | E-08, E-09, E-38, S-11 |
| Logs-only or non-fatal (the non-rejection is the assertion) | E-13, E-16, E-35, E-36, E-39 |
| Grouped independently falsifiable assertions | E-04, E-17, E-27, E-36, S-04, S-08, S-12, S-15, S-16, S-19; SR-04, SR-09, SR-16, SR-19, SR-21, SR-26, SR-29 |
| Unresolved contract shape (SR side) | SR-09, SR-15, SR-17 to SR-24, SR-33, SR-34 (12) |
| Open proof across E/S | 14 RT units and RT-ORDER |

The function-value design covers only part of the 12 flagged shapes; push and streaming have
separate dependencies. The 16 DOM actions and 18 media event types are grouped here, not frozen
counts. Unexecuted runtime proof affects acceptance, not inclusion of known required behavior.

#### Child-ID crosswalk for grouped units (static, 2026-12-08)

Each grouped row above splits into child IDs where the assertions fail independently: one assertion
and one reference per ID, anchors taken from the existing E/S rows and facets 1 to 3 (no new source
sweep). Keep all children in scope pending the baseline review. "Proof" records the evidence or
contract still needed (`unexecuted` = static evidence only, `RT` = needs controlled runtime proof,
`shape` = contract shape unresolved, not a reason to exclude). Child rows replace their parent for
the provisional tally only.

| Child ID | Assertion | Reference | Proof |
|---|---|---|---|
| E-04.1 | `required` validator reports `'path' is a required option` | `utils/validation/*.js`, `core/validateCommandOptions.js:27` | unexecuted |
| E-04.2 | `noUnknownFields` validator reports an unknown field | `utils/validation/*.js` | unexecuted |
| E-04.3 | `objectOf` validator reports `'path': Expected X, but got Y` | `utils/validation/*.js` | unexecuted |
| E-04.4 | `arrayOf` validator reports the same shape for an element | `utils/validation/*.js` | unexecuted |
| E-04.5 | `mapOf` validator reports the same shape for a value | `utils/validation/*.js` | unexecuted |
| E-17.1 | Events queued during pending consent reject when consent becomes `out` | `core/consent/createConsentStateMachine.js:74` | RT |
| E-17.2 | New events after `out` reject "The user declined consent." | `core/consent/createConsentStateMachine.js:86` | unexecuted |
| E-27.1 | No service-worker support rejects | `components/PushNotifications/helpers/getPushSubscriptionDetails.js:42` | unexecuted |
| E-27.2 | No push support rejects | same file, `:46` | unexecuted |
| E-27.3 | Permission not granted rejects | same file, `:52` | unexecuted |
| E-27.4 | No service-worker registration rejects | same file, `:62` | unexecuted |
| E-27.5 | No VAPID key rejects | same file, `:67` | unexecuted |
| E-36.1 | Audiences destination failure does not reject `sendEvent` | `components/Audiences/injectProcessDestinations.js:55` | unexecuted. OD-C57-3 denied 2026-12-17: stays blocked. |
| E-36.2 | Identity id-sync failure does not reject `sendEvent` | `components/Identity/injectProcessIdSyncs.js:32` | accepted (071-123); the failure is BUILT BY THE TEST, not recorded behaviour: a test-sink opt-in aborts the recorded ID-sync image hops (OD-14), and `sendEvent` still resolves on both arms |
| S-04.1 | Consent cookie is removed | `components/Consent/createStoredConsent.js:25` | executed through the sink by 071-74 (accepted; reviewed) |
| S-04.2 | **Retired, not counted**: replaced by S-04.3 (clear) and S-04.4 (write) | `components/Consent/createConsentHashStore.js:21,48` | unexecuted |
| S-08.1 | Rules-engine storage is written on decisions | `components/RulesEngine/utils/storage.js:27` | unexecuted |
| S-08.2 | Rules-engine storage is cleared | `components/RulesEngine/utils/storage.js:45` | unexecuted |
| S-12.1 | `sendBeacon` carries a data-collection request when the document may unload and an identity is established (exact condition, see S-12.3) | `core/network/requestMethods/injectSendBeaconRequest.js:16` | RT |
| S-12.2 | `fetch` is used when `sendBeacon` returns false | `utils/request/createDataCollectionRequest.js:22-51` | RT |
| S-15.1 | Redirect uses `location.href` | `components/Personalization/dom-actions/createRedirect.js:16` | unexecuted |
| S-15.2 | Redirect uses `location.replace` | same file, `:18` | unexecuted |
| S-16.1 | Script action injects `<script>` into head | `components/Personalization/dom-actions/scripts.js:32` | unexecuted |
| S-16.2 | Script action injects `<script>` into a parent | same file, `:99` | unexecuted |
| S-19.1 | RampID script is loaded | `components/Advertising/identities/collectRampId.js:139` | unexecuted. Planned gap (OD-C57-6, owner decision 2026-12-17): vendor script/iframe loads are not bridged; follow-up spec 073. |
| S-19.2 | ID5 script is loaded | `components/Advertising/identities/collectID5Id.js:85` | unexecuted. Planned gap (OD-C57-6, owner decision 2026-12-17): vendor script/iframe loads are not bridged; follow-up spec 073. |
| SR-04.1 | `sendEvent` request carries `xdm` | facet 1 `sendEvent` options | unexecuted |
| SR-04.2 | `sendEvent` request carries `data` | facet 1 `sendEvent` options | unexecuted |
| SR-04.3 | `sendEvent` request carries `type` | facet 1 `sendEvent` options | unexecuted |
| SR-04.4 | `sendEvent` request carries `mergeId` | facet 1 `sendEvent` options | unexecuted |
| SR-04.5 | `sendEvent` request carries `edgeConfigOverrides` | facet 1 `sendEvent` options | unexecuted |
| SR-19.1 | `sendConversationEvent` resolves for the `message` form | `components/BrandConcierge/index.js:81` | shape |
| SR-19.2 | `sendConversationEvent` resolves for the `xdm.conversation.feedback` form | same file, `:81` | shape |
| SR-19.3 | `sendConversationEvent` resolves for the `data{type, payload}` form | same file, `:81` | shape |
| SR-26.1 | `clickCollectionEnabled` turns click capture on or off | facet 3 `ActivityCollector` keys | unexecuted |
| SR-26.2 | `internalLinkEnabled` controls internal-link capture | facet 3 `ActivityCollector` keys | unexecuted |
| SR-26.3 | `externalLinkEnabled` controls external-link capture | facet 3 `ActivityCollector` keys | unexecuted |
| SR-26.4 | `downloadLinkEnabled` controls download-link capture | facet 3 `ActivityCollector` keys | unexecuted |
| SR-26.5 | `eventGroupingEnabled` controls grouping of click events | facet 3 `ActivityCollector` keys | unexecuted |
| SR-26.6 | `sessionStorageEnabled` off does not store click activity | facet 3 `ActivityCollector` keys | unexecuted |
| SR-29.1 | `prehidingStyle` is applied while personalization loads | facet 3 `Personalization` keys | unexecuted |
| SR-29.2 | `targetMigrationEnabled` controls Target migration handling | facet 3 `Personalization` keys | unexecuted |
| SR-29.3 | `autoCollectPropositionInteractions` controls proposition interaction collection | facet 3 `Personalization` keys | unexecuted |

**Left ambiguous and uncounted (explicit, not inferred):** SR-05 per-action rendering (16 DOM actions;
only S-15, S-16, S-17 have an evidenced effect each); SR-16 per-event-type sends (18 media types are
listed, but no per-type assertion is evidenced); E-04 document-URI suffix (one shared assertion or a
sixth child is not shown); S-12 unload-case beacon (same assertion as S-12.1 or distinct is not
shown); S-04.2 write versus clear; SR-26.4 `downloadLinkQualifier` as a separate assertion; SR-29.3 AJO
versus Target split; SR-25 four URL keys (`orgId`, `datastreamId`, `edgeDomain`, `edgeBasePath`);
SR-31 `dspEnabled`, `advertiserSettings` and `id5PartnerId` success effects; SR-17 and SR-24 handle
or callback result details. Each stays a required parent row until a source-anchored split exists.

**Counts (provisional, no denominator).** 14 grouped parents (10 E/S, 4 SR) become **43 child IDs**
(E-04 5, E-17 2, E-27 5, E-36 2, S-04 2, S-08 2, S-12 2, S-15 2, S-16 2, S-19 2, SR-04 5,
SR-19 3, SR-26 6, SR-29 3); SR-09 and SR-21 are split in the callback reconciliation below. The index is 89 - 14 + 43 = **118 rows**, and 10 ambiguous
items above remain uncounted and open. Proof status of the children: 3 RT (E-17.1, S-12.1, S-12.2),
3 shape (SR-19.1 to SR-19.3), the other 37 unexecuted.

**Remaining gaps:** the 10 ambiguous items; the 12 shapes (SR-19 is split above; SR-09 and SR-21 in the callback reconciliation); RT-ORDER and the
RT units; live-only A-11, A-13 and DS-12. No frozen denominator, no accepted count, no percentage.

#### Callback reconciliation for SR-09, SR-21, SR-22, SR-23, SR-24 (static, 2026-12-08)

Inputs: the [pinned-callback note](../specs/071-alloy-full-parity-completion/function-value-contract-options.md) and the register's existing evidence. No mechanism or design is chosen here; a
"difference" is a recorded observation, not an acceptance or exclusion. **Shape** (a function value cannot cross the airlock today) is kept apart from **acceptance** (none; accepted stays 0). The
current build's `unsupported-callback` diagnostic is a build state, not an accepted outcome. These rows replace the SR-09, SR-21, SR-22, SR-23 and SR-24 parent rows.

| Child ID | Stock outcome (pinned source) | Current-build difference known | Status |
|---|---|---|---|
| SR-09.1 | Callback receives the grouped, filtered propositions array per emission plus a collection helper as the second argument | Page subscriber is called with one argument, one proposition per call (as observed 2026-12-08). **2026-12-09 update:** since 071-11 (`64f36ae2`, `7ba6a361`) it is called once per emission with all surviving propositions; still one argument, no helper, and no stock-parity acceptance. **2026-12-09 source-fact update (071-12/13, `6541248c`, no acceptance):** a subscriber is now called once with `{ propositions: [] }` when an emission leaves it no survivor, and a truly empty emission reaches subscribers as `{ propositions: [] }` via an exact `content === null` marker; still one argument, no helper. **2026-12-09 source-fact update (071-15, source `5f3e0196`, no acceptance, no stock comparison):** the callback's second argument is now one per-handle `collectEvent(type, propositions)` on every delivery (live, replay, zero-survivor); it rides the existing `handle.sendEvent` path and `decisioning.propositionSuppressDisplay` is classified as a notification in the adapter and connector | grouping and the helper argument implemented, unverified against stock; retained differences: resolved value, `minimalXdm: true` drops the collect xdm; shape After 071-110: stays open. On recorded s1-base both arms accept two callback arguments and a helper function and call the subscriber on an empty emission; grouping and filtering are not observable with the recorded responses (owner decision OD-3 = (b), sha256 e11d2cdb…). |
| SR-09.2 | Command resolves `{unsubscribe}` | Returns an unsubscribe closure directly. **2026-12-09 source-fact update (071-15, source `5f3e0196`, no acceptance):** now returns `Promise<{ unsubscribe }>`; the replay runs before it resolves, `unsubscribe` is idempotent and returns `undefined`, and an invalid callback rejects instead of throwing | implemented, unverified against stock; retained differences: throwing callbacks are caught and diagnosed, validator parity, async main-thread timing; shape After 071-110: accepted. Both arms resolve exactly `["unsubscribe"]`, unsubscribe is idempotent and stops delivery to that subscriber only, on recorded s1-base through the ADR-0073 sink (owner decision OD-3 = (b), sha256 e11d2cdb…). |
| SR-09.3 | Explicit empty `surfaces` or `schemas` arrays match nothing | Treated as no filter. **2026-12-09 source-fact update (071-14, source `2b4f6b05`, no acceptance, no stock comparison):** an explicit empty `surfaces` or `schemas` array, or both, now matches nothing; the subscriber is still called once per emission (and once on registration replay) with `{ propositions: [] }`. Omitted and non-empty filters are unchanged. Basis was b4 control-edit authority, resolved by owner approval (sha256 `4f3edde7…c14a9`); it is not a no-filter policy | difference closed in source (071-14); unverified against stock After 071-110: stays open. On recorded s1-base every filter variant gives one call with an empty propositions array on both arms, so matching is not observable. |
| SR-09.4 | Registration emits cached propositions (`emitPropositions` at registration) | Chamber registers once; replay on page subscribe unverified. **2026-12-09 source-fact update (071-13, `6541248c`, no acceptance):** the adapter caches the latest emission and replays it to a later subscriber on the same handle, in one microtask with activation; unverified against stock | unresolved (source implemented, unverified) After 071-110: accepted. A late subscriber is replayed the last emission once and an early one is not called, equal on both arms, on recorded s1-base (owner decision OD-3 = (b), sha256 e11d2cdb…). |
| SR-09.5 | Callback runs inside Alloy per emission (timing against the triggering response) | Chamber callback, then `decisions.deliver`, then a later asynchronous main-thread call | difference known; shape After 071-110: stays open. Callback timing against the triggering response is pinned on both arms but not accepted. |
| SR-09.6 | Subscription needs no `decisions` wiring | Without `decisions.deliver` the subscription is a no-op. **2026-12-09 note (071-18):** `caps.decisions` is now wired on every alloy boot (a silent destinations-only sink when personalization is unconfigured), but ruleset items on an unconfigured boot are still ignored by that sink: the precondition is a host wiring choice (`adapters/eds/index.js` arch #3), not a law (ADR-0010:47 and :115 only define `decisions.deliver`) | **Ruleset items closed by 071-19 (published at `669453682a14f655c11df5893b4d34775b9df22c`); real decisions on unconfigured boots reach the `sendEvent` result as data via 071-20 (RED `78931522`, FIX `d95ee736`, `d0ff8cda`; published at `f2fe24c5bcd1d4bf5e1b5f7e17955d15288aca0d`; product change only, no acceptance). An explicit per-call render there is resolved by 071-21 (Open decision 7); the boot option stays non-rendering; `onDecisions` supplied configures the boot, so it is vacuous on an unconfigured one (033-03 slice choice, slice-03:157, not a law).** 2026-12-10 note (071-19, RED `119518dc`, FIX `d458205b`, no acceptance): the host now routes `ruleset-items` entries to the subscriber fan-out on every boot; the d4 residual above is the only open part. No new gap ID After 071-110: accepted. With the default boot a subscriber is called with an empty propositions array on a page-view send, on both arms (owner decision OD-3 = (b), sha256 e11d2cdb…). |
| SR-21.1 | `onBeforeEventSend`: mutation or reassignment of `xdm` on the argument is read back | Not available; function rejected with `unsupported-callback` | shape |
| SR-21.2 | An emptied `xdm` property is removed from the finalized content | Not available | shape; removing `xdm` alone does not establish that the whole event is dropped |
| SR-21.3 | Mutation or reassignment of `data` on the argument is read back | Not available | shape |
| SR-21.4 | Any return other than the literal `false` (for example `true` or `undefined`) does not cancel the event | Not available | shape; the `false` cancel itself is E-16 (duplicate, not counted here); only the negative assertion is kept |
| SR-22.1 | `filterClickDetails` is called synchronously; `false` suppresses the click | Not available; clicks are a main-thread concern here | shape |
| SR-22.2 | `filterClickDetails` mutations to the click properties are kept | Not available | shape |
| SR-22.3 | `filterClickProperties` is accepted by the config validator | Chamber disables click collection | resolved: validator-only in the pinned source (see FT-3 closure); counted as an accepted-config obligation |
| SR-23.1 | `onBeforeLinkClickSend` (deprecated) is called synchronously as the fallback when the modern filter is absent | Not available | shape |
| SR-23.2 | `false` suppresses the click | Not available | shape |
| SR-23.3 | Mutations to the click `xdm` and `data` are kept | Not available | shape |
| SR-23.4 | The deprecated hook takes precedence over event grouping rules (facet 2 evidence) | Not available | shape; how it relates to SR-23.1 fallback is unresolved |
| SR-24.1 | `getPlayerDetails` return is destructured for `playhead` without await | Not available | shape |
| SR-24.2 | `getPlayerDetails` return is destructured for `qoeDataDetails` without await | Not available | shape |

**Unresolved and uncounted:** stock behavior when a `subscribeRulesetItems` callback throws (stock
unknown); whether `filterClickProperties` has any observable configured behavior; the order of
SR-23.1 and SR-23.4 on one click; per-helper timing for the SR-17 tracker result; whether the SR-21
mutation readback and SR-21.2 are one assertion. Each stays a required open row, not an exclusion.

**Counts (provisional, no denominator).** SR-09 6 children, SR-21 4, SR-22 3, SR-23 4 and SR-24 2
make **19 children**. They replace 5 parent rows (SR-09, SR-21, SR-22, SR-23, SR-24), so
the index is 118 - 5 + 19 = **132** provisional rows, not a unique outcome count. None are accepted. Remaining
gaps: the unresolved items above, the 12 flagged shapes (SR-09, 15, 17 to 24, 33, 34), RT-ORDER and
the RT units, and the live-only A-11, A-13 and DS-12.

#### DOM actions and media event types: counting-grain resolution (static, 2026-12-08)

Inputs: the retained pinned Alloy 2.31.1 source, read statically (`Personalization/dom-actions/initDomActionsModules.js`, `action.js`
and the per-action modules; `StreamingMedia/constants/eventTypes.js`, `createTrackMediaEvent.js`, `createMediaEventManager.js`,
`createMediaResponseHandler.js`, `validateMediaEventOptions.js`), unindexed third-party input. Nothing was run. This
resolves the first two items of the earlier "ambiguous and uncounted" list (16 DOM actions, 18 media event types); the
other eight stay open. Required inclusion and proof status stay separate: all rows are required, status `unexecuted`, accepted 0.
Route, design and runtime proof are not decided here. SR-05 and SR-16 are rows of the success-result table above.

**DOM actions (SR-05.1 to SR-05.16).** The 16 registered action keys each have a distinct container effect, so each is one
independently falsifiable outcome. No two are aliases. `customCode` reuses the prepend routine but has its own key, its own
re-render rule and its own selector remap (SR-05.2, SR-05.21), so it is not folded into `prependHtml`. The 17th declared
constant, `click`, has no handler in this map (clicks live under `dom-actions/clicks/`); it is not one of the 16 and stays unresolved below.

| Child ID | Outcome (stock, pinned source) | Reference | Status |
|---|---|---|---|
| SR-05.1 | `setHtml` empties the container (all nodes) and appends the new content | `setHtml.js` | unexecuted |
| SR-05.2 | `customCode` inserts the content before the container's first child | `prependHtml.js` via the `customCode` key | unexecuted |
| SR-05.3 | `setText` sets the container `textContent` | `setText.js` | unexecuted |
| SR-05.4 | `setAttribute` sets each given attribute on the container | `setAttributes.js` | unexecuted |
| SR-05.5 | `setImageSource` replaces `src` on an image container; a non-image container is left unchanged | `swapImage.js` | unexecuted |
| SR-05.6 | `setStyle` sets each style property, honoring `priority` | `setStyles.js` | unexecuted |
| SR-05.7 | `move` sets style properties, adding `px` to a bare `left` or `top` | `move.js` | unexecuted |
| SR-05.8 | `resize` sets style properties, adding `px` to a bare `width` or `height` | `resize.js` | unexecuted |
| SR-05.9 | `rearrange` moves the child at `from` to the position of the child at `to` (after when `from` is lower, else before); a missing child leaves the DOM unchanged | `rearrangeChildren.js` | unexecuted |
| SR-05.10 | `remove` removes the container from its parent | `removeNode` | unexecuted |
| SR-05.11 | `insertAfter` inserts the content after the container | `insertHtmlAfter.js` | unexecuted |
| SR-05.12 | `insertBefore` inserts the content before the container | `insertHtmlBefore.js` | unexecuted |
| SR-05.13 | `replaceHtml` inserts the content before the container, then removes the container | `replaceHtml.js` | unexecuted |
| SR-05.14 | `prependHtml` inserts the content before the container's first child (appends when empty) | `prependHtml.js` | unexecuted |
| SR-05.15 | `appendHtml` appends the content to the container | `appendHtml.js` | unexecuted |
| SR-05.16 | `collectInteractions` changes no DOM content; it only marks the container for interaction tracking | `collectInteractions.js` | unexecuted |

Shared behavior, counted once each rather than once per action. A row is a separate assertion only when it can fail without the 16 above failing.

| Child ID | Shared outcome | Actions it spans | Status |
|---|---|---|---|
| SR-05.17 | Re-applying the same decision to an already rendered container renders again | the 11 with the always-render flag: `setHtml`, `customCode`, `setText`, `setAttribute`, `setImageSource`, `setStyle`, `move`, `resize`, `remove`, `replaceHtml`, `collectInteractions` | unexecuted |
| SR-05.18 | Re-applying the same decision to an already rendered container is skipped | the 5 without it: `rearrange`, `insertAfter`, `insertBefore`, `prependHtml`, `appendHtml` | unexecuted |
| SR-05.19 | Images in inserted or swapped content are preloaded before insertion | the HTML-inserting actions and `setImageSource` | unexecuted |
| SR-05.20 | Inline `<style>` elements in inserted content receive the page nonce | the HTML-inserting actions | unexecuted |
| SR-05.21 | A `customCode` item whose selector is `BODY > *:eq(0)` is retargeted to `BODY`; other types and selectors are unchanged | `remapCustomCodeOffers.js` | unexecuted |
| SR-05.22 | Rendered nodes are decorated for proposition and interaction tracking | all 16 | unexecuted; exact attribute set not read here |

Folded, not counted: inline and remote script execution inside inserted HTML is S-16 (head versus parent injection); whether
S-16.1 and S-16.2 map to inline versus remote scripts is unconfirmed (see the exception list). Selector waiting and
prehiding hide/show around each action are shared pre-steps with no separate unit yet (exception list).

**Media event types (SR-16.1 to SR-16.24).** Every `sendMediaEvent` type is accepted by one enum validator and is sent to `/va`
with the type suffix as the request action, so each type is its own falsifiable send assertion. No two types are aliases: the
actions differ even where they share playback state. State handling after a send is a separate set of outcomes.
`sessionStart` here is the `sendMediaEvent` route only; the `createMediaSession` route goes through the normal send path and
stays with SR-15.

| Child ID | Outcome (stock, pinned source) | Status |
|---|---|---|
| SR-16.1 | `media.pauseStart` is accepted and sent to `/va` with action `pauseStart` | unexecuted |
| SR-16.2 | `media.play` is sent with action `play` | unexecuted |
| SR-16.3 | `media.bufferStart` is sent with action `bufferStart` | unexecuted |
| SR-16.4 | `media.adStart` is sent with action `adStart` | unexecuted |
| SR-16.5 | `media.adBreakStart` is sent with action `adBreakStart` | unexecuted |
| SR-16.6 | `media.sessionEnd` is sent with action `sessionEnd` | unexecuted |
| SR-16.7 | `media.sessionStart` is sent with action `sessionStart` | unexecuted |
| SR-16.8 | `media.sessionComplete` is sent with action `sessionComplete` | unexecuted |
| SR-16.9 | `media.ping` is sent with action `ping` | unexecuted |
| SR-16.10 | `media.adBreakComplete` is sent with action `adBreakComplete` | unexecuted |
| SR-16.11 | `media.adComplete` is sent with action `adComplete` | unexecuted |
| SR-16.12 | `media.adSkip` is sent with action `adSkip` | unexecuted |
| SR-16.13 | `media.bitrateChange` is sent with action `bitrateChange` | unexecuted |
| SR-16.14 | `media.chapterComplete` is sent with action `chapterComplete` | unexecuted |
| SR-16.15 | `media.chapterSkip` is sent with action `chapterSkip` | unexecuted |
| SR-16.16 | `media.chapterStart` is sent with action `chapterStart` | unexecuted |
| SR-16.17 | `media.error` is sent with action `error` | unexecuted |
| SR-16.18 | `media.statesUpdate` is sent with action `statesUpdate` | unexecuted |
| SR-16.19 | After an ad-state event (`adStart`, `adBreakStart`, `adSkip`, `adComplete`) the next ping is scheduled at `adPingInterval` | unexecuted; selection only, the timer itself is S-20 |
| SR-16.20 | After a main-state event (`adBreakComplete`, `chapterStart`, `chapterComplete`, `chapterSkip`, `sessionStart`) the next ping is scheduled at `mainPingInterval` | unexecuted; selection only |
| SR-16.21 | `sessionEnd` or `sessionComplete` cancels the pending ping and schedules none | unexecuted |
| SR-16.22 | The other types (`pauseStart`, `play`, `bufferStart`, `bitrateChange`, `ping`, `error`, `statesUpdate`) keep the session's current state, so the ping interval follows that state | unexecuted |
| SR-16.23 | `adStart` fills `advertisingDetails.playerName` from config `playerName` when the event omits it | unexecuted |
| SR-16.24 | Without `playerId` or `getPlayerDetails`, no playhead, QoE or session ID is merged into the event | unexecuted; the merge with them present is the SR-24.1 and SR-24.2 observable, not recounted |

**Media session response (SR-15.1, SR-15.2; additive, SR-15 parent stays for the success path).**

| Child ID | Outcome | Status |
|---|---|---|
| SR-15.1 | A blank `sessionId` in the `media-analytics:new-session` payload resolves `{}` | unexecuted |
| SR-15.2 | Without `playerId` or `getPlayerDetails` the response resolves `{sessionId}` and starts no ping | unexecuted |

The with-both case (main-interval ping started on session start) is the S-20 response-handler site, a duplicate route there, not counted again.

**Counts (provisional, no denominator).** SR-05 gains 22 children (16 actions plus 6 shared) and keeps its parent for
decision routing only. SR-16 becomes 24 children and the parent row is replaced (net +23). SR-15 gains 2 (parent stays). The
index is 132 + 22 + 23 + 2 = **179** provisional rows, not a unique outcome count, and none are accepted. All 48 new children are `unexecuted`.

**Finite exception list (still open; each stays required and uncounted until closed).**

| Exception | Evidence or decision needed to close |
|---|---|
| `sendMediaEvent` second validator form (`playhead` and `sessionID`, no `playerId`) | The tracker looks the session up by `playerId` only; show what the stock code does for this form (one source read of the cache manager and the legacy path, or one synthetic run) |
| Declared `click` action constant, no handler in the 16-action map | Source read of `dom-actions/clicks/` and its caller to say whether it is a command route or an extra unit |
| Prehiding hide/show and selector waiting around each action | Confirm whether an existing PERS unit already holds them; else add as shared units |
| SR-05.22 decoration attribute set | One read of `createDecorateProposition` to enumerate the attributes |
| S-16.1/.2 versus inline and remote script execution | Read `scripts.js` to map the two sites to the two script kinds |
| Order of the SR-05.17 and SR-05.18 flag per action as a per-action property | Owner-free: static read is done; a synthetic double-render run would show it |
| SR-25 URL keys, SR-31 keys, SR-26.4 qualifier, SR-29.3 AJO/Target, E-04 doc-URI, S-12 unload, S-04.2 write/clear, SR-17 result details | Unchanged from the earlier list; each needs its own source-anchored read, none attempted here |

#### Exception-list closure: duplicate-versus-distinct checks (static, 2026-12-08)

Inputs: the same retained, unindexed pinned source, read statically; nothing run. Each exception from the previous
section is closed, split or left with an exact need. A pair is a duplicate only when it drives the same condition and the same
observable assertion. Proof-only rows are labeled and still counted; proof status does not gate membership.

**Duplicate-versus-distinct results.**

| Pair | Result | Reason |
|---|---|---|
| S-16.1 / S-16.2 versus SR-05 HTML actions | S-16.1 is a remote (`src`) script appended to `document.head`; S-16.2 is an inline script appended to the container, then removed. Both **distinct** from SR-05.1 to SR-05.15 | The condition is "content has a script", not an action type |
| S-15.1 versus S-15.2 | **Distinct by route**: `location.href` is the in-app-message link navigation (preserve history); `location.replace` is the redirect action. Neither is one of the 16 container actions | Different callers, different observable history entry |
| S-04.1 versus consent-hash clear | **Distinct** | The cookie is removed only when the identity cookie is missing; the hash store is cleared when the identity **or** the consent cookie is missing |
| Consent-hash write versus clear | **Distinct** | Clear runs at component start; write runs per `standard.version` key after the `setConsent` task resolves and never on failure |
| Consent-hash write versus S-04.1 cookie | **Distinct** | Storage versus cookie, different conditions; they can fail independently |
| SR-25 URL keys versus E-11, E-12, S-12 | **Distinct** | URL result versus failure outcomes versus transport choice |
| SR-25.7 (`datastreamId` override) versus SR-04.5 (`edgeConfigOverrides` carried) | **Distinct** | The override key is removed from the payload and changes the `configId` query; the rest of the overrides ride in the payload |
| SR-25.5 versus E-14 | **Distinct** | Success-path host (third-party ID domain) versus the retry on the edge domain after a network failure |
| SR-29.4 to SR-29.6 versus SR-05.22 | **Distinct** | Which clicks are collected versus which DOM attributes are set |
| SR-31.2 versus S-19 | Script load of `rampIdJSPath` is the S-19 **duplicate**; only the gate (needs `dspEnabled`) is new | Same observable for the load |
| E-04.1 to E-04.5 versus E-04.6 to E-04.8 | **Distinct** | Validator message text versus the documentation link appended to it |

**New and split children.** All are required, status `unexecuted` unless marked, accepted 0.

| Child ID | Outcome (stock, pinned source) | Label |
|---|---|---|
| SR-05.23 | Inline scripts re-created for execution carry the page nonce when one exists | |
| SR-05.24 | A remote script that fails to load rejects with `Failed to load script: <url>` | error outcome |
| SR-05.25 | An item of type `click` registers click tracking for the selector instead of rendering content (`createProcessDomAction.js`) | detail of `dom-actions/clicks/` not read |
| SR-05.26 | An item's `prehidingSelector` elements are hidden before the action and shown again afterward, including when the action fails | |
| SR-05.27 | The action waits for its selector to match before rendering | timeout value not read |
| S-15.3 | The redirect callback returns a promise that never resolves | proof-only (no DOM effect) |
| S-04.3 | The consent-hash store is cleared at component start when the identity or the consent cookie is missing | replaces S-04.2 clear half |
| S-04.4 | The consent-hash store is written for each `standard.version` key after a successful `setConsent` request | replaces S-04.2 write half |
| S-04.5 | A `setConsent` call whose consent objects match the stored hashes sends no request | |
| S-12.3 | When the document may unload but no identity is established, the request goes to the interact endpoint with `fetch` instead of `sendBeacon` | distinct from S-12.1 (other branch of the same condition); S-12.1 holds the exact beacon condition |
| S-12.4 | A beacon send resolves immediately with an empty 204 result, so no response is processed for it | |
| E-04.6 | Option errors end with `For command documentation see: https://adobe.ly/3sHgQHb` by default | |
| E-04.7 | `sendEvent` option errors link `https://adobe.ly/3GQ3Q7t` instead | |
| E-04.8 | `applyResponse` option errors end with an empty documentation link | |
| SR-25.1 | `edgeDomain` is the request host | replaces SR-25 |
| SR-25.2 | `edgeBasePath` is the first path segment | |
| SR-25.3 | `datastreamId` is the `configId` query value | |
| SR-25.4 | `orgId` is **not** in the URL; it namespaces cookie names (identity, consent, location hint) | corrects SR-25's wording |
| SR-25.5 | Requests flagged for the third-party ID domain go to it unless demdex has failed, then to `edgeDomain` | route list not read |
| SR-25.6 | A stored location hint adds a path segment after `edgeBasePath` | |
| SR-25.7 | A `datastreamId` in the local edge config overrides changes `configId` for that request only | |
| SR-26.7 | A link whose lowercased, query-trimmed URL matches `downloadLinkQualifier` is classified a download | default pattern not enumerated |
| SR-26.8 | A link with a `download` attribute is classified a download regardless of the qualifier | |
| SR-29.4 | `autoCollectPropositionInteractions[provider] = always` collects interactions for every proposition click of that provider | replaces SR-29.3 |
| SR-29.5 | `decoratedElementsOnly` collects only when the click has a label or token | |
| SR-29.6 | `never` or an absent provider collects none | |
| SR-29.7 | The setting is keyed per decision provider; one provider's value does not change another's | |
| SR-31.1 | The ID5 identity is collected only when `id5PartnerId` and `dspEnabled` are both set | replaces SR-31. Planned gap (OD-C57-6, owner decision 2026-12-17): vendor script/iframe loads are not bridged; follow-up spec 073. |
| SR-31.2 | The RAMP identity is collected only when `rampIdJSPath` and `dspEnabled` are both set | script load is S-19. Planned gap (OD-C57-6, owner decision 2026-12-17): vendor script/iframe loads are not bridged; follow-up spec 073. |
| SR-31.3 | `advertiserSettings` is normalized into the request's advertiser ID list | normalized shape not read. Joins the OD-C57-6 planned gap (coordinator analysis, 071-131; the owner listed 7 rows): follow-up spec 073. |
| SR-16.25 | A `sendMediaEvent` call with `playhead` and `sessionID` and no `playerId` passes validation | |
| SR-16.26 | The same call then fails in the tracker: no session is found for it, so `sessionPromise.then` throws a TypeError | **scope choice**; see below. Stock evidence (pinned `a175b80`, `packages/core/src`): the second `anyOf` arm of `components/StreamingMedia/validateMediaEventOptions.js:33-41` accepts `playhead` + `sessionID` with no `playerId`; `createTrackMediaEvent.js:47-49` calls `getSession(playerId)` (undefined) then `sessionPromise.then`; `createMediaSessionCacheManager.js:16-19` leaves `mediaSessionCache` undefined until `storeSession` (`:46-51`), so `getSession` throws a TypeError when no session is stored (path 1), and when another player's session is stored `getSession` returns `{}` and `sessionPromise.then` throws at `createTrackMediaEvent.js:49` (path 2); `core/injectExecuteCommand.js:100-107` runs the executor inside a Promise, so the command rejects. Airlock media stays unconfigured/held (`rig/adobe-compat-rows.mjs:68,71,74`, C-13..C-15); docs only, no product change, no acceptance |

S-16.1 and S-16.2 keep their rows and gain the mapping above. S-12.1 keeps its row; S-12.3 states the exact condition. SR-05.22 is resolved as: the interact ID attribute is set only when the provider setting is `always` or `decoratedElementsOnly` and the item is not `click`; the label and token attributes are the other two (`data-aep-click-label`, `data-aep-click-token`), their exact conditions not read.

**Counts (provisional, no denominator).** Added: SR-05 +5, S-15 +1, S-04 +3 (S-04.2 retired, net +2), S-12 +2, E-04 +3,
SR-25 +7 (parent replaced, net +6), SR-26 +2, SR-29 +4 (SR-29.3 replaced, net +3), SR-31 +3 (parent replaced, net +2), SR-16 +2.
Net change +28, so the index is 179 + 28 = **207** provisional rows, not a unique outcome count. None accepted. Of the eight ambiguous items, SR-25,
SR-31, SR-26.4, SR-29.3, E-04 doc URI, S-12 unload and S-04.2 write versus clear are closed here; SR-17 result details remain.

**Disposition of the remaining count and placement questions.**

| Choice | Effect on membership |
|---|---|
| SR-16.26: possible stock TypeError for the second `sendMediaEvent` form | Stock evidence now read (see the SR-16.26 row above: `validateMediaEventOptions.js:33-41`, `createTrackMediaEvent.js:47-49`, `createMediaSessionCacheManager.js:16-19,46-51`, `core/injectExecuteCommand.js:100-107`): the call rejects with a TypeError; media stays unconfigured/held, no product change. Earlier text: keep the case open pending evidence. A source-inferred exception does not establish an intentional public contract; a different supported outcome would need review after verification. SR-16.25 stays either way. |
| SR-05.25: the `click` item type | Place with interaction collection, where the registered click has its effect. Cross-link the DOM action route; count the behavior once. |

**Still open, no membership change.** SR-17 result details are a function-value shape question, not a count. Read but not enumerated:
`dom-actions/clicks/` internals, the third-party-domain request list, `normalizeAdvertiser` output, the label and token attribute conditions,
the selector-wait timeout, and the default download qualifier. Each is a detail of an already counted row, not a new row.

#### Canonical tally view by ID (static, 2026-12-08, from fd65b114)

This view replaces every running arithmetic total above ("89 - 14 + 43", 118, 132, 179, 207). Those totals were
additive and are **withdrawn**; the only count of record is the ID set below, reproducible by the stated rule. It is a candidate
count of required behaviors, not a frozen denominator, not accepted and not a percentage.

**Rule.** Count each distinct ID defined in the E, S and SR tables, except: (a) parents replaced by children, (b) S-04.2,
(c) folded aliases, (d) trace-only units. SR rows keep only the residual left after a duplicate sub-assertion moved to its E/S owner
(see the pairing table), so a duplicate is counted once, on the E/S side. Required behavior stays counted whatever its design route
or proof state. Reproduce: list the first-column IDs matching `(SR|E|S)-N` or `(SR|E|S)-N.M` in this file, subtract the sets below.

**Historical (superseded by the current tally header): defined 237 IDs, retired or folded 29, active counted 208** (SR 129, E 47, S 32), as of c853e7e9. The section "Missing-ID sets 3 and 4" below adds 27 IDs and retires SR-30, SR-34 and E-06: **defined 264, retired or folded 32, active counted 232** (SR 141, E 59, S 32). 232 is a candidate, not a denominator. The section "Final contract-residual disposition" supersedes it: defined 275, retired or folded 36, active counted 239 (SR 149, E 58, S 32).

| Set | Active counted IDs |
|---|---|
| SR (129) | SR-01 to SR-03; SR-04.1–.5; SR-05 (decision routing) and SR-05.1–.27; SR-06 to SR-08; SR-09.1–.6; SR-10 to SR-14; SR-15 and SR-15.1–.2; SR-16.1–.26; SR-17; SR-18; SR-19.1–.3; SR-20; SR-21.1–.4; SR-22.1–.3; SR-23.1–.4; SR-24.1–.2; SR-25.1–.7; SR-26.1–.8; SR-27; SR-28; SR-29.1–.7; SR-30; SR-31.1–.3; SR-32 to SR-34 |
| E (47) | E-01 to E-03; E-04.1–.8; E-05 to E-07; E-10 to E-16; E-17.1–.2; E-18 to E-22; E-25, E-26; E-27.1–.5; E-28 to E-35; E-36.1–.2; E-37; E-39 |
| S (32) | S-01 to S-03; S-04.1, .3, .4, .5; S-05 to S-07; S-08.1–.2; S-09, S-10; S-12.1–.4; S-13, S-14; S-15.1–.3; S-16.1–.2; S-17, S-18; S-19.1–.2; S-20 to S-22 |

**Retired parents (22, replaced by their children, listed by the child range above):** SR-04, SR-09, SR-16, SR-19, SR-21, SR-22, SR-23,
SR-24, SR-25, SR-26, SR-29, SR-31; E-04, E-17, E-27, E-36; S-04, S-08, S-12, S-15, S-16, S-19. SR-05 and SR-15 keep their
parent row for the residual (decision routing; session success path). **Retired child:** S-04.2.
**Folded aliases (2):** E-23 and E-24 fold into E-22 (streaming media not configured). **Trace-only, evidence only, not counted (4):**
E-08, E-09, E-38, S-11; they stay as coverage for their callers.

**Duplicate links (counted once, on the owner).** The 15 sub-assertions in the pairing table stay with their E/S owner. Cases checked here:

| Pair | Result |
|---|---|
| S-12.1 versus S-12.3 | **Distinct**: S-12.1 holds the beacon branch (unload and identity), S-12.3 the other branch (unload, no identity, `fetch`). S-12.2 (beacon returned false) is a third condition. The earlier wording of S-12.3 overlapped S-12.1 and is corrected |
| SR-21.4 versus E-16 | The `false` cancel is E-16 (duplicate, removed from SR-21.4). SR-21.4 keeps only the negative assertion that other returns do not cancel, which fails independently |
| S-15.1, S-15.2 versus SR-05.1–.16 | **Distinct** (different routes; redirect is not one of the 16 actions). S-15.3 (never-resolving promise) is **counted, proof-only**: no observable DOM effect, so it needs a synthetic assertion and no stock comparison |
| SR-16.19 and SR-16.20 versus S-20 | Selection of the interval is SR-16; the timer is S-20 (distinct) |
| RAMP gate (SR-31.2) versus script load (S-19) | The script load is S-19; only the `dspEnabled` gate is SR-31.2 |
| SR-05.25 (`click` item type) | Homed with interaction collection (SR-29 group), ID kept as one unit; no owner gate, not a second outcome |

**Pending membership or evidence-only rows (all stay counted, none accepted).**

| Rows | Pending item | Kind |
|---|---|---|
| SR-16.25, SR-16.26 | Second `sendMediaEvent` form: validator accepts it; stock rejects it with a TypeError (`createMediaSessionCacheManager.js:16-19`, `createTrackMediaEvent.js:47-49`, `core/injectExecuteCommand.js:100-107`); media stays unconfigured/held, docs-only evidence, no acceptance | evidence read, membership kept |
| SR-09.4, SR-22.3, SR-23.4 | Registration replay, whether `filterClickProperties` has an observable effect, order of SR-23.1 and SR-23.4 | unresolved shape or evidence; counted |
| SR-17, SR-24.x | Tracker result and per-helper timing | shape (function-value design) |
| SR-05.17–.22, SR-05.25–.27 | Per-action render flag, prehiding, selector wait, click route detail | proof or detail of a counted row |
| SR-21.2 versus SR-21.1 | One assertion or two | may merge two rows; counted as two until shown equal |
| S-15.3, S-12.4 | Proof-only or synthetic-result rows | counted, label only |

**Sets without authoritative IDs (why 208 is not a defensible denominator).**

1. The 123 inventory rows have no row-to-outcome-ID crosswalk. The 123-row map assigns each to one of the 54 items, not to an E, S or SR ID, so
   inventory coverage by ID cannot be shown.
2. The live-only holds (A-11/LAUNCH-01, A-13/DBG-01, DS-12/DSM-02) are items, with no outcome IDs. They stay required and open but are absent from the 208.
3. Facets 3 (configuration) and 4 (errors): closed for key families in "Missing-ID sets 3 and 4"; SR-28, SR-32, SR-33 splits and message text remain named gaps.
4. Facet 6 nested payloads: SDK-validated shape mapped to existing IDs; arbitrary payload content is pass-through (SR-35.3), not enumerated, by design.
5. The 10 SR rows that keep a residual after a moved duplicate (SR-20, SR-21, SR-26 to SR-29, SR-31 to SR-34) name their removed duplicates in prose, not as IDs, so
   the dedup is checkable only through the pairing table.
6. Retained acceptance records are mapped to items, not to IDs.

Closure check: link inventory and live holds to existing outcome IDs first, adding IDs only for distinct
missing behavior; reconcile remaining contract coverage and duplicate links; map retained evidence to
the same IDs separately. This tally does not by itself establish completeness or acceptance.

### Missing-ID sets 3 and 4: configuration, errors and nested contracts (static, 2026-12-08, from c853e7e9)

Source: retained pinned Alloy 2.31.1 source, read statically, unindexed third-party input (anchors below are relative to `core/` unless marked). Nothing executed.
Grain: one assertion per ID; a constraint kind that fails independently is its own ID; a throw site or validator call is trace coverage only.
Parents SR-30, SR-34 and E-06 are retired into the children below; no required behavior is dropped.

**Config validation outcomes (E-06 children).** All share one observable path: `configure` rejects with a message listing the problems.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| E-06.1 | A missing required key (`datastreamId`/`edgeConfigId`, `orgId`) rejects `configure` | `config/createCoreConfigs.js` required | unexecuted |
| E-06.2 | A `datastreamId` or `orgId` already used by another instance rejects ("unique value across instances") | `config/createCoreConfigs.js` unique | unexecuted |
| E-06.3 | A wrong-typed value (string, boolean, callback, regexp, array, integer, number) rejects | `utils/validation/` type validators | open, partial: 071-63 replayed the string type only (partial evidence); boolean, callback, regexp, array, integer and number are not exercised |
| E-06.4 | An `edgeDomain` failing `/^[a-z0-9.-]{1,}$/i` rejects | `config/createCoreConfigs.js` | unexecuted |
| E-06.5 | An empty `edgeBasePath`, `prehidingStyle`, `streamingMedia.channel` or `playerName` rejects (nonEmpty) | `config/createCoreConfigs.js`; component `configValidators.js` | unexecuted |
| E-06.6 | A value outside an enum (`defaultConsent`, `autoCollectPropositionInteractions.*`) rejects | Consent and Personalization `configValidators.js` | unexecuted; the `anyOf` message text is unread |
| E-06.7 | A number outside its range rejects (`mainPingInterval` 10 to 50, `adPingInterval` 1 to 10, `streamTimeout` minimum) | StreamingMedia and BrandConcierge `configValidators.js` | unexecuted |
| E-06.8 | An unknown key rejects, at top level and inside the validated sub-objects (`clickCollection`, `advertising`, `streamingMedia`, `pushNotifications`, `autoCollectPropositionInteractions`) | `buildAndValidateConfig.js` `.noUnknownFields()` | unexecuted |
| E-06.9 | All problems are listed in one message that ends with the configuration documentation URL | `buildAndValidateConfig.js:20` | unexecuted; the URL is a text assertion |
| E-06.10 | A missing required nested key rejects (`streamingMedia.channel`/`playerName`, `pushNotifications.vapidPublicKey`/`appId`/`trackingDatasetId`, `advertiserSettings[].advertiserId`/`enabled`) | component `configValidators.js` | unexecuted |

**Context, conversation and overrides (children that did not exist).**

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| SR-30.1 | Default context collects `web` | `components/Context/createComponent.js`; `index.js` | unexecuted |
| SR-30.2 | Default context collects `device` | same | unexecuted |
| SR-30.3 | Default context collects `environment` | same | unexecuted |
| SR-30.4 | Default context collects `placeContext` | same | unexecuted |
| SR-30.5 | Opt-in `highEntropyUserAgentHints` is collected only when listed | same | unexecuted |
| SR-30.6 | Opt-in `oneTimeAnalyticsReferrer` is collected only when listed | same | unexecuted |
| SR-30.7 | `timestamp` and `implementationDetails` are always collected, whatever is listed | same (required contexts) | unexecuted |
| SR-30.8 | A default context left out of an explicit `context` list is not collected | same | unexecuted |
| SR-34.1 | `stickyConversationSession` false (default) removes the session cookie at init | `components/BrandConcierge/index.js:36` | unexecuted |
| SR-34.2 | `stickyConversationSession` true leaves the session cookie | same | unexecuted |
| SR-34.3 | `streamTimeout` defaults to the stream-start timeout when omitted | `components/BrandConcierge/configValidators.js` | unexecuted; reset behavior stays S-21 |
| SR-35.1 | Global `edgeConfigOverrides` are merged into the request meta for events, `getIdentity` and `setConsent` | `utils/request/createRequestParams.js`; callers `createEventManager.js:52`, `Identity/getIdentity/createGetIdentity.js:22`, `Consent/injectSendSetConsentRequest.js:27` | unexecuted; SR-04.5 and SR-25.7 cover only the local option |
| SR-35.2 | A local override takes precedence over the global one, per top-level key (shallow replace, no deep merge) | `utils/request/createRequestParams.js`; `createRequestPayload.js:58-66` | unexecuted; resolved in the final disposition |
| SR-35.3 | `edgeConfigOverrides` content is accepted unvalidated (`objectOf({})` without `noUnknownFields`) | `config/createCoreConfigs.js` | unexecuted; pass-through, not enumerated |

**Command error delivery (E children that did not exist).**

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| E-40 | A command that hits the declined-consent code resolves `{}` instead of rejecting, and warns | `core/injectHandleError.js:23` | unexecuted; reconcile with E-17.1/.2, which describe the state machine rejection |
| E-41 | Any other command error is rethrown with its message prefixed `[instanceName]` | `core/injectHandleError.js:28`; `core/index.js:202` | unexecuted |
| E-42 | An error from a component's own handler is rethrown prefixed `[instanceName] [componentName]` | `core/index.js:188` | unexecuted |

**SDK-validated shape versus intentionally arbitrary payload.**

- SDK-validated, covered by IDs: config keys, types, defaults, required, enums, ranges and unknown fields (E-06.x, SR-25 to SR-34); command option keys (E-04.x); 16 DOM actions; 18 media event types; handle types; `identityMap` entry fields.
- Intentionally arbitrary, pass-through only, never enumerated key by key: `xdm`, `data`, `payload`, `sessionDetails`, `mediaCollection` content, `edgeConfigOverrides` content (SR-35.3), server response schemas. Their observable assertions are the existing request-carries (SR-04.x) and response-handling IDs, not new units.
- Logs-only, evidence only, not counted: the `onBeforeLinkClickSend` deprecation warning; the warnings for click-collection options set while `clickCollectionEnabled` is false; the `Invalid context[i]` warning for an unknown context name (the observable result, not collected, is SR-30.8's complement and needs no extra ID); `setDebugEnabled`/`logOnInstanceConfigured` traces.
- Trace-only, not counted: `Personalization/createViewCacheManager.js` `cancel()` deferred rejection, `utils/deepAssign.js` null-target TypeError (internal), `utils/indexedDb.js` request-error rejections (no command route read).

**Result.** Sets 3 and 4 are closed for the key families above. Mapping to existing IDs is unchanged for SR-02, SR-25.x, SR-26.x, SR-27, SR-29.x, SR-31.x, SR-32 and SR-33.

**Remaining source gaps, named.**

1. SR-28 (`thirdPartyCookiesEnabled`, `idMigrationEnabled` defaults and effects), SR-32 (`mainPingInterval`/`adPingInterval` default effects, `appVersion`) and SR-33 stay grouped parents; splitting needs the component traversal for each effect.
2. The exact `enumOf`/`anyOf`/range message text per constraint (E-06.6, E-06.7).
3. Local-versus-global override merge order (SR-35.2).
4. Per-command option validation text beyond E-04.x categories.
5. Whether `onBeforeEventSend` receives the global override state (not read).

Proof status is separate from membership: all rows above are counted as required whatever their proof state.

### Final contract-residual disposition (static, 2026-12-08, from c3b85f50)

Source: retained pinned Alloy 2.31.1 source, read statically, only the paths named; nothing executed. Anchors relative to `core/` or `components/`.

**E-40 versus E-17 at the public command boundary.** The public boundary is `core/injectExecuteCommand.js:109` into `core/injectHandleError.js:23`.
A rejection carrying the declined-consent code never reaches the caller: the command resolves `{}` and logs a warning. So the state-machine rejections
in `core/consent/createConsentStateMachine.js` (lines 74, 82, 86) are internal; their public outcome is the empty resolved result.
Disposition:

- E-17.1 (queued events discarded when consent becomes `out`), E-17.2 (new events after `out`) and E-18 (default consent `out`, "No consent preferences have been set.") **stay counted as three trigger conditions**, because each fails independently. Their asserted outcome is corrected from "rejects with the message" to "the command resolves `{}` and warns". The message text is trace-only (logs-only).
- **E-40 is folded into those three** (retired, not counted): it was the same observable outcome, so keeping it would count it twice. Any other component error carrying the declined code takes the same path; that is a route, not a new unit.
- E-19 "Consent is pending.": the wait branch is internal. The immediate-reject branch (`withConsent`, line 146) has no other code, so it rejects through E-41's prefix path. Its caller was not traced: **remaining ambiguity**, E-19 stays one RT row.

**SR-28 (identity config).** Retired into four children. Dedup: the legacy `AMCV` cookie write stays S-03, the blocked core namespace rejection stays E-10, the third-party domain routing stays SR-25.5; none is re-counted.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| SR-28.1 | `idMigrationEnabled` false: no legacy cookie is read for the ECID and none is written | `Identity/createLegacyIdentity.js:48,58` | unexecuted |
| SR-28.2 | `idMigrationEnabled` true: an existing legacy ECID cookie is used as the identity | `Identity/createLegacyIdentity.js:48` | unexecuted |
| SR-28.3 | `thirdPartyCookiesEnabled` true and supported by the browser: the identity query also fetches the core namespace | `Identity/injectAddEcidQueryToPayload.js:25` | unexecuted |
| SR-28.4 | `thirdPartyCookiesEnabled` false: the identity query fetches the ECID namespace only | `Identity/injectAddEcidQueryToPayload.js:25` | unexecuted |

**SR-32 (streaming media config).** Retired into four children. Ping interval effects stay S-20 (duplicate, not re-counted); range rejection stays E-06.7.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| SR-32.1 | Configured `channel` fills the session start details when the call gives none | `StreamingMedia/createMediaEventManager.js:47,57` | unexecuted |
| SR-32.2 | Configured `playerName` fills the session start details when the call gives none | same | unexecuted |
| SR-32.3 | Configured `appVersion` fills the session start details when the call gives none | same | unexecuted |
| SR-32.4 | A value in the call's `sessionDetails` wins over the configured value (`||` precedence) | same | unexecuted; the three keys fail independently but share this one precedence rule, counted once |

**SR-33 (push config).** Retired into three children; the missing-key and unconfigured rejections stay E-27 and E-29.
The module is active only when `orgId`, `vapidPublicKey`, `appId` and `trackingDatasetId` are all present (`PushNotifications/index.js:31`); that gate is E-27's trigger, not a new unit.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| SR-33.1 | `vapidPublicKey` is the subscription's application server key | `PushNotifications/helpers/getPushSubscriptionDetails.js:72` | shape (page capability), unexecuted |
| SR-33.2 | `appId` is carried in the subscription request | `PushNotifications/request/makeSendPushSubscriptionRequest.js:86` | shape, unexecuted |
| SR-33.3 | `trackingDatasetId` is the dataset of the push interaction event | `PushNotifications/index.js:72` | shape, unexecuted |

**Merge precedence (SR-35.2), resolved.** `utils/request/createRequestParams.js` merges the global overrides first, then the local ones, each with a shallow
`Object.assign` per top-level key (`utils/request/createRequestPayload.js:58-66`). So a local override wins per top-level key, and a local nested object **replaces**
the global one for that key rather than deep-merging. The local `datastreamId` is split out first (SR-25.7). SR-35.2 is corrected to that rule, counted once.

**Final disposition of the residuals named in c3b85f50.**

| Residual | Disposition |
|---|---|
| SR-28, SR-32, SR-33 splits | **ID**: SR-28.1 to .4, SR-32.1 to .4, SR-33.1 to .3 |
| Override merge order | **ID** SR-35.2, corrected (top-level shallow, local wins) |
| E-40 versus E-17 | **ID** folded into E-17.1/.2 and E-18; boundary outcome stated |
| Enum, range and `anyOf` message wording | **Not counted**: wording is logs-or-message text, no separate contract evidence; assertion is the rejection (E-06.6, E-06.7) |
| Per-command option error text | **Not counted** for the same reason; categories stay E-04.x |
| `onBeforeEventSend` versus global overrides | **Exact remaining ambiguity**: not read; the callback receives the event, and whether it sees request-level overrides needs `core/createEventManager.js` callback site traced |
| E-19 immediate-reject caller | **Exact remaining ambiguity**: `withConsent` caller not traced |
| Dynamic keys (`xdm`, `data`, `payload`, `sessionDetails`, `mediaCollection`, override content) | **Pass-through**, not enumerated (SR-35.3) |

Historical tally effect (before the count review; superseded): defined 275, retired or folded 36, **active counted 239** (SR 149, E 58, S 32). A candidate, not a denominator; accepted 0, no percentage.

### What blocks freezing versus ordinary proof

#### Historical outcome reconciliation

The [inventory crosswalk](../specs/071-alloy-full-parity-completion/inventory-outcome-crosswalk.md)
identifies these independently checkable behaviors not represented by the preceding 239-ID
candidate. They are open; none is accepted.

| ID | Required outcome | Owner item | Evidence gate |
|---|---|---|---|
| SR-36 | `getIdentity().edge` exposes the region extracted from `x-adobe-edge` | CMD-05, inventory R-27 | Pinned source; compare returned region with supplied header |
| SR-37 | The Assurance validation query field is derived from the page's session identifier and stored client ID | DBG-01, R-22/A-13 | Pinned source; verify serialized request with synthetic inputs, separate from S-07 persistence |
| SR-38 | An approved Assurance session observes the expected Airlock-backed validation traffic | DBG-01, A-13 | Live-only, blocked on authority |
| SR-39 | The Launch extension bridges the relevant commands into the Airlock-backed journey | LAUNCH-01, A-11 | Live-only, blocked on authority |
| SR-40 | A URL destination causes a governed image request distinct from a cookie destination | DSM-02, DS-12 | Source confirms the image path; synthetic governed-bridge proof landed (DS-12, 2026-12-08: chamber IMG loads cross the existing seam gate, off-ceiling addresses held with `endpoint-ceiling`); a recorded URL-destination address (missing S9-04 input) and required live confirmation remain open; DS-30 (2026-12-09): the recorded `cm.everesttech.net/cm/dd` ID sync is in the stock set (ADR-0062 point 7) and matched stock in the contained C157 S9-05 check; the dpm `/ibs:` ID sync is admitted via the ADR-0068 typed `{id}` stock entry (accepted 2026-12-09; unit/seam proof only, the S9-05 replay emits no dpm) |

R-17 maps to existing SR-30.5; it adds no ID. The five additions bring the mechanical tally to
244 candidate IDs, not a frozen denominator or accepted count.

The two residual source checks also have specific dispositions. In
`core/createEventManager.js:49-75`, `sendEvent` constructs request-level overrides separately
before it calls the event finalizer; `core/createEvent.js:137-149` passes only event `xdm` and
`data` to the hook. This is separate from the override merge proof. In
`components/Identity/createComponent.js:103-133`, `appendIdentityToUrl` catches the immediate
pending-consent rejection, warns and returns its options unchanged (E-19); the internal rejection
is not the public result.

| Kind | Items |
|---|---|
| **Unresolved contract shape (blocks implementation or proof, not count)** | Function values across the airlock, chunked response bridge, Push page capability, and governance or ordering on chunk delivery |
| **Ordinary unexecuted proof** | 14 RT units; RT-ORDER; T-CFG config forwarding check; synthetic regressions M1-M4, P1-P4, S1-S5, C1-C3; live-only A-11, A-13, DS-12 |

#### Count review (static, 2026-12-08, from 64fcf50c)

Read only the register, the inventory crosswalk rows for R-17, R-22 and R-27, and `components/Identity/createComponent.js:103-133` (retained pinned source, nothing executed).

**SR-36 to SR-40 owner links, confirmed.** Every owner item exists in the item table and the inventory ID exists in the 123-row map. One link is added for each,
because the inventory homes the evidence in a different item from the behavior owner. Nothing is removed.

| ID | Behavior owner (primary) | Linked inventory home | Note |
|---|---|---|---|
| SR-36 | CMD-05 (alloy, public result of `getIdentity`) | WIRE-05 (core, R-27 recorded header) | Two items, one outcome; counted once on SR-36 |
| SR-37 | DBG-01 (alloy) | ID-03 (alloy, R-22 token), A-13 | The request-side field is separate from S-07 persistence and from SR-38 |
| SR-38 | DBG-01 | A-13 | Live-only, required, open |
| SR-39 | LAUNCH-01 (eds) | A-11 | Live-only, required, open |
| SR-40 | DSM-02 (tools) | DS-12 | Source path and synthetic proof first; live confirmation stays open |

R-17 stays on existing SR-30.5; WIRE-03 (class MI) is the missing-capability item behind that ID and adds no new outcome.

**E-19 split, no hidden removal.** The old row joined two public behaviors. `appendIdentityToUrl` calls `withConsent()` (the only caller, `Identity/createComponent.js:107`),
so the immediate-reject branch of the consent state machine is reachable only there. Its single catch warns "Unable to append identity to url." and returns the **options unchanged**;
it does not use the `{}` path of E-40. This resolves the E-19 caller ambiguity.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| E-19.1 | A send issued while consent is pending waits and proceeds when consent becomes `in` | `core/createEventManager.js:70`; `core/consent/createConsentStateMachine.js:91` | RT |
| E-19.2 | `appendIdentityToUrl` with consent pending warns and returns its options unchanged | `Identity/createComponent.js:107,125` | unexecuted |
| E-19.3 | `appendIdentityToUrl` after consent is declined (or default `out`) also returns its options unchanged, not `{}` | same | unexecuted |
| E-19.4 | `appendIdentityToUrl` when the identity fetch fails returns its options unchanged | same | unexecuted |

E-19.1 differs from E-17.1: that discards queued sends on `out`, this releases them on `in`. E-19.2 to E-19.4 are distinct conditions of one catch; they are kept because each can fail independently. Discard of queued sends stays E-17.1.

**ID arithmetic (historical, superseded).** 280 defined (275 + SR-36 to SR-40); E-19 retired and E-19.1 to E-19.4 added, so 284 defined, 37 retired or folded, **247 active counted** (SR 154, E 61, S 32). A candidate, not a denominator; accepted 0.

**Count-affecting families still unresolved.**

1. Function-value shapes across the airlock: SR-15/SR-17 (tracker and `getPlayerDetails` results), SR-20 stream callback, CB-01 to CB-03. Decides which result and callback units exist.
2. Chunked response bridge (STRM-01) and whether chunk governance applies: decides the stream and conversation delivery units (SR-20, S-21, CONV-01).
3. Push page-subscription capability (PUSH-01): decides whether SR-33.1 to SR-33.3 and the E-27/E-29 units stay one set or split by capability.
4. Grouped active parents not yet split to assertion grain: SR-05, SR-10, SR-12, SR-27 (and SR-01 to SR-03, SR-06 to SR-08, SR-11, SR-13, SR-14, SR-18, SR-15, SR-17, SR-20). Each may hide independently failing assertions.
5. Inventory and retained-acceptance linkage by ID (sets 1, 2 and 6): separate worker; not claimed here.

**First independent closure item.** Split SR-12 (`setConsent`: resolves, gates egress, folds `identityMap`, folds local `edgeConfigOverrides`) to assertion grain. It needs only the Consent
and Identity sources already retained and depends on none of families 1 to 3.

#### Grouped-parent sweep (static, 2026-12-08, from 7a35d6b9)

Read only the Consent, Identity, LibraryInfo and `core/createEventManager.js` sources named below (retained pinned source, nothing executed). Rule: split only assertions that fail
independently; a duplicate stays on its existing owner; defined stock public behavior counts whatever the Airlock mechanism.
Parents SR-02, SR-05, SR-10, SR-11, SR-12, SR-14 and SR-27 are retired into the children below. SR-05 keeps its existing DOM-action children (SR-05.1 to SR-05.27) and gains the request-side children SR-41.1 to SR-41.3.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| SR-02.1 | The `setDebug{enabled}` command switches debug logging on or off | `core/createLogController.js`; persistence stays S-06 | unexecuted |
| SR-02.2 | `debugEnabled: true` in the config starts debug logging at `configure`, and queued logs are flushed | `core/buildAndValidateConfig.js` | unexecuted |
| SR-41.1 | `renderDecisions` true renders the returned propositions (the false branch is SR-41.4); the per-action DOM effect stays S-15 to S-17 | `core/createEventManager.js` (`sendEvent`, `applyResponse` option defaults) | unexecuted; effect read in Personalization pending |
| SR-41.2 | `decisionScopes` are carried in the request | same | unexecuted; Personalization source not read |
| SR-41.3 | The `personalization` option (surfaces and related fields) is carried in the request and honored on `applyResponse` | same | unexecuted; Personalization source not read |
| SR-10.1 | `getIdentity` resolves `{identity}` keyed by each requested namespace, with `null` for one that is not available | `Identity/createComponent.js` (`getIdentity.run`) | unexecuted |
| SR-10.2 | With only ECID requested and an identity cookie present, `getIdentity` resolves without a network request | same | unexecuted |
| SR-10.3 | `namespaces` defaults to the ECID namespace when omitted | `Identity/getIdentity/createGetIdentityOptionsValidator.js` | unexecuted |
| SR-11.1 | `appendIdentityToUrl` appends `adobe_mc` carrying `TS`, `MCMID` and the org ID, URL-encoded | `Identity/appendIdentityToUrl/injectAppendIdentityToUrl.js` | unexecuted |
| SR-11.2 | The separator is `?`, `&` or none (bare `?`), and the URL fragment is preserved after the parameter | same | unexecuted |
| SR-11.3 | An existing identity cookie supplies the ECID without a network request | `Identity/createComponent.js:103-133` | unexecuted |
| SR-12.1 | `setConsent` resolves with no value; the response data is not exposed | `Consent/injectSendSetConsentRequest.js`; `Consent/createComponent.js` | unexecuted |
| SR-12.2 | The consent object is carried in the consent request | `Consent/injectSendSetConsentRequest.js` | unexecuted |
| SR-12.3 | Each `identityMap` entry is added to the consent request as an identity | same | unexecuted |
| SR-12.4 | A local `edgeConfigOverrides` is applied to the consent request, with the same precedence as SR-35.2; the global merge stays SR-35.1 | same | unexecuted |
| SR-12.5 | Other egress is held (consent state goes pending) while `setConsent` is in flight | `Consent/createComponent.js` (`consent.suspend`) | accepted by 071-95 (offline replay of the live pending-boot capture; both arms booted pending; suspend mutant flagged) |
| SR-12.6 | When the task queue is empty, consent state is re-read from the stored consent cookie, which opens or closes the gate | `Consent/createComponent.js` (`readCookieIfQueueEmpty`) | unexecuted |
| SR-14.1 | `getLibraryInfo` returns the library `version` | `LibraryInfo/index.js` | unexecuted |
| SR-14.2 | `configs` is the effective config, with function-valued entries serialized as source text | same | unexecuted; the function-to-text step touches the function-value family |
| SR-14.3 | `commands` lists the registered command names plus `configure` and `setDebug`, sorted | same | unexecuted |
| SR-14.4 | `components` lists the registered component names | same | unexecuted |
| SR-27.1 | With no stored consent and `defaultConsent: "in"`, events are released; `out` stays E-18 and `pending` stays E-19.1 | `core/consent/createConsent.js:50-56` | unexecuted |
| SR-27.2 | A stored consent cookie takes precedence over `defaultConsent` | same | unexecuted |

**Duplicates folded to existing owners, not added.** `setConsent` repeat with matching hashes sends no request: S-04.5. Hash write and clear: S-04.3, S-04.4. Consent request failure: E-11, E-12. Declined state and `{}` result: E-17.1/.2, E-18. Core namespace retrieved when third-party cookies are on: SR-28.3. `edge` in `getIdentity`: SR-36. Header-region value: SR-36 only.

**Parents kept as one unit after the sweep, with reasons.**

| Parent | Disposition |
|---|---|
| SR-01 | One assertion (valid config applied); failures are E-01, E-02, E-06.x |
| SR-03 | One assertion; **missing evidence**: the fields of the normalized `sendEvent` result are assembled by component response callbacks (Personalization, Activity, Audiences) not traced in this sweep. If they are independent public fields, SR-03 splits once that trace exists |
| SR-06 | One assertion; handle effects stay S-01 and downstream owners |
| SR-07 | One assertion; per-action effect stays S-15 to S-17 |
| SR-08 | One assertion; **missing evidence**: whether stock exposes `evaluateRulesets` publicly (the register marks it rig-only) |
| SR-13 | One assertion |
| SR-15, SR-17 | Function-value family; not split (family 1) |
| SR-18 | Push capability family (family 3); not split |
| SR-20 | Chunked-bridge family (family 2); not split |

**E-19 catch triggers against proof-grain precedent.** E-19.2 to E-19.4 share one catch and one public result (warn, options unchanged) but start from different internal conditions
(consent pending, consent declined or default `out`, identity fetch failure), each separately falsifiable. This follows the E-17.1/.2/E-18 ruling in this register (distinct conditions kept, one outcome text).
E-20's two paths are folded because both are one function returning one rejection from a single origin. None double counts: E-17.2 and E-18 describe the `sendEvent` boundary (resolves `{}`), E-19.3 the
`appendIdentityToUrl` boundary (returns options), and E-19.4 differs from E-20 (the `getIdentity` rejection) by command and result. All four stay.

**Tally after the sweep (historical, superseded).** Previous 284 defined, 37 retired or folded, 247 active. Added 23 IDs (20 under SR-02/10/11/12/14/27, 3 as SR-41.x), retired 7 parents including SR-05: **307 defined, 44 retired or folded, 263 active counted** (SR 170, E 61, S 32). Candidate only; accepted 0; no denominator or percentage.

**Still count-affecting (finite).**

1. Function-value shapes: SR-15, SR-17, SR-20, SR-14.2's function serialization, CB-01 to CB-03.
2. Chunked bridge and its governance: SR-20, S-21, CONV-01.
3. Push page capability: SR-18, SR-33.x, E-27, E-29.
4. SR-03 result fields (component callbacks not traced); SR-41.1 to SR-41.3 effects (Personalization source not read); SR-08 public status.
5. Inventory, live-hold and retained-acceptance linkage by ID (separate worker).

#### Unread-source closure (static, 2026-12-08, from 641db894)

Read: `core/createEventManager.js`, `core/edgeNetwork/mergeLifecycleResponses.js`, `injectApplyResponse.js`, `components/Personalization/createComponent.js`, `createFetchDataHandler.js`, `components/RulesEngine/index.js`, `createEvaluateRulesetsCommand.js`. Nothing executed.

**SR-03 `sendEvent` result (retired into three).** The result is the merge of every component's `onResponse` return value; no single component owns it.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| SR-03.1 | The result always carries a `propositions` array, `[]` when nothing was returned | `Personalization/createComponent.js` (`onResponse(() => ({propositions: []}))`) | executed by 069-01 (`test/adobe-069-01-handle-results.test.js:107`; source fact; no acceptance) |
| SR-03.2 | Visible proposition items for which rendering was not attempted also appear in `decisions`; render-attempted items do not | `Personalization/handlers/injectCreateProposition.js:99-117` | executed by 069-01 (`test/adobe-069-01-handle-results.test.js:69`; source fact; no acceptance). 2026-12-10 note: 071-19 does not change SR-03.2; on unconfigured boots 071-20 now delivers the answer's real propositions and decisions as data (`renderAttempted: false` unless rendered; 071-20 published at `f2fe24c5bcd1d4bf5e1b5f7e17955d15288aca0d`; R2 warm-view-cache data not guaranteed; R3 no live claim); product change only, no acceptance. **2026-12-10 note (071-21, RED `1e874400`, FIX `69a7da06`, RED10 `2272c2d4`, FIX2 `1f5d640e`; published at `60448f931e2154648c45936a37d22a89d59d8878`; slice DONE):** on an unconfigured boot an explicit per-call `renderDecisions: true` renders page-wide and current-view propositions and returns `renderAttempted: true` (absent from `decisions`); omitted, false, push without the flag and the boot option stay data; named scopes and `web://…#frag` scopes stay data (no placements). Open residuals: R2 cached-view data on a later omitted/false view event; R3 no live claim; `sendDisplayEvent:false` still sends the display (inherited divergence from stock `createNotificationHandler.js:23-27`, pinned by RED8/C1); the configured-boot redirect pick (`adapters/eds/index.js:1563-1565`) admits a redirect from any scope or view while stock considers page + current view only (pre-existing; addressed by 071-23, FIX `d65ae4df`; see final review `c10-final-071-21-review-opus.md`); bare `applyPropositions({viewName})` now reaches fetched views on unconfigured boots (widening of the 069-01 recorded difference, not parity) |
| SR-03.3 | Return values merge across components: array values concatenate, other keys are assigned in order (lifecycle, then caller, then pre-request) | `mergeLifecycleResponses.js` | key set guarded by 071-18 (`propositions`, `decisions`, `destinations`); merge order not executed in committed tests (source fact; no acceptance) |

**SR-08 `evaluateRulesets` (retired into three).** Stock registers it as a public command of the RulesEngine component. "Rig-only" describes the Airlock host (ADR-0063), a mechanism, and does not change whether the stock obligation counts; CMD-11 keeps the placement.

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| SR-08.1 | It resolves with the result of applying the locally evaluated propositions (the `applyResponse` merge), with no network request | `createEvaluateRulesetsCommand.js` | unexecuted |
| SR-08.2 | `renderDecisions: true` renders the evaluated propositions; otherwise they are returned unrendered | same | unexecuted |
| SR-08.3 | `personalization.decisionContext` keys are merged over the default rules-engine context (type, source), so caller keys win | `RulesEngine/index.js` | unexecuted |

Unknown option fields reject with the standard shape error; folded to the E-04 family, not a new ID.

**SR-41 effects (SR-41.1 narrowed to the true branch in its existing row; SR-41.4 to .7 added).**

| ID | Assertion | Anchor | Proof |
|---|---|---|---|
| SR-41.4 | `renderDecisions` false (default) returns the propositions unrendered | same | unexecuted |
| SR-41.5 | `personalization.decisionContext` is merged over the default edge context for client-side rule evaluation, caller keys win | `RulesEngine/index.js:98-113`; `RulesEngine/createOnResponseHandler.js:24-27` (not in the Edge request); airlock forwards the option to the chamber's Alloy (071-24, claim stops at the `sendEvent` options; real-SDK evaluation unexecuted) | unexecuted |
| SR-41.6 | In authoring mode, a warning is logged, personalization is disabled in the request (`query.enabled: false`) and no personalization work runs | `Personalization/createComponent.js` | unexecuted |
| SR-41.7 | When the request fails, the pre-hidden containers are shown again and the pending view cache update is cancelled | same (`onRequestFailure`) | unexecuted; counts with E-11/E-12 as the failure family, one outcome per effect; the pending view-cache flag after a failed first query is addressed by 071-25 (cold hint only; chamber-boundary claim, DONE) |

SR-41.2 (`decisionScopes` in the request) and SR-41.3 (`personalization` fields such as surfaces in the request) stay as written; their request-side field names are carried by the wire contract, not read again here.

**Tally (historical, superseded).** Added 10 IDs (SR-03.1–.3, SR-08.1–.3, SR-41.4–.7), retired 2 parents (SR-03, SR-08): **317 defined, 46 retired or folded, 271 active counted** (SR 178, E 61, S 32). Candidate only; accepted 0; no denominator or percentage.

**Stock response and recovery follow-up.** SR-03.2 is now grounded without a new ID.
Audiences maps `activation:pull` handles to public `destinations`, independent of merge mechanics
and push-destination effects. Streaming errors must distinguish command settlement from callbacks.

| ID | Required outcome | Pinned anchor | Owner / proof |
|---|---|---|---|
| SR-03.4 | `sendEvent` returns the `activation:pull` payloads as `destinations` | `components/Audiences/injectProcessResponse.js:19-28` | executed by 071-18 (RED `0885031a`, FIX `ccacc8a5`; source fact; no acceptance); the synthetic recorded-shape fixture comparison stays CMD-03 |
| E-31.1 | Event finalization failure invokes `onStreamResponse` with `{error}` and rejects the command | `components/BrandConcierge/createSendConversationEvent.js:96-104` | CONV-01; separate from E-30 transport retry |
| E-31.2 | A parser-reported error after response head invokes `onStreamResponse` with `{error}` without rejecting the already settled command | `components/BrandConcierge/createSendConversationEvent.js:115-149` | CONV-01, depends on STRM-01 for proof; distinct from E-32 idle timeout |

**Historical tally (coordinator edit at f2ec50f5, superseded by the current tally header):** 320 defined, 47 retired or folded, **273 active candidates**
(SR 179, E 62, S 32). FT-3 superseded this pass for tracker effects and E-28 recovery. Push and
stream obligations stay in scope irrespective of the approved delivery mechanism.

Mechanism, live authority and stock proof on the current build do not change whether these obligations count.

### Linked work (not outcomes)

| Work | Placement | Depends on |
|---|---|---|
| MED-01 | shared wrapped host plus Alloy | function-value decision |
| PUSH-01 | [candidate page-subscription capability](../specs/071-alloy-full-parity-completion/push-subscription-contract-options.md); service-worker listeners out of runtime | Stock routing and recovery authority are unverified; no design accepted |
| STRM-01 | shared chunked bridge | Product transport design and ADR-0066 ordering |
| CONV-01 | Alloy connector | STRM-01 before delivery assertions |

### Remaining boundary and finite closure check

The current canonical tally incorporates the error, side-effect and success-result definitions,
including children and aliases. T-CFG and runtime proof stay in the acceptance queue and cannot
remove known required outcomes from the denominator.

## FT-2 feasibility addendum: Media, Push, streaming, conversation (read-only, provisional)

All four families stay **required and in scope**; nothing here is an exclusion or a scope
reduction. This is a placement and proof map, not a denominator. FT-1 units for these families
(E-/S- rows, CMD and callback facets) are **not re-enumerated**; internal traces are not counted.
Evidence: current Airlock source at the parent commit (read through Scout) plus the pinned Alloy
2.31.1 source (unindexed third-party static parsing, nothing executed; revision identity is not byte
equivalence). Items stay as MED-01, PUSH-01, CONV-01, STRM-01 (class IN, shared-gap-4).

### What the current runtime does (verified in source)

- **Egress path.** The chamber replaces Alloy's `fetch` with a shim that posts the request to the
  main thread and builds a `Response` from the one whole body string it gets back
  (`connectors/alloy/alloy-chamber.worker.js:367-420`, `core/wrapped-sdk-host.js:630-636`). No chunk,
  no `ReadableStream` bridge exists.
- **Per-request bound.** The main-thread dispatch races a `timeoutMs` (default 5000 ms) and answers
  status 0 on expiry (`core/wrapped-sdk-host.js:219,637-650`). A long-lived stream would hit it.
- **Seal.** A request outside the declared endpoint ceiling is held and answered with status 0
  (`core/wrapped-sdk-host.js:421-431`). This is why `sendConversationEvent` is held today
  (`test/adobe-b6-surface.test.js`, AC3) and `/va` is not reachable.
- **Config pass-through.** The connector forwards unknown host config keys into Alloy `configure`
  (`connectors/alloy/connector.js:268`). Whether the host entry and the EDS adapter accept
  `streamingMedia`, `pushNotifications` and `conversation` keys is **not shown**; it is one config
  proof (T-CFG below), not an assumption.
- **Current proven state.** Only the "not configured" rejections and the seal hold are proven
  (B6 test, source-derived/synthetic, not capture-verified). No configured path is proven.

### Candidate placement per family

| Family | Strongest candidate placement | Real dependency constraints (source-anchored) | Needs |
|---|---|---|---|
| Media (MED-01) | **Alloy connector** config pass-through plus a host-declared ceiling entry for the media endpoint; core unchanged. Pings run on worker timers (`StreamingMedia/createMediaResponseHandler.js:32`, `createTrackMediaEvent.js:86`), which the chamber has. | Config keys `streamingMedia.{channel, playerName, appVersion, mainPingInterval 10-50, adPingInterval 1-10}`. `getMediaAnalyticsTracker` resolves an object of functions (`getInstance`, helpers; `MediaAnalyticsBridge/createMediaAnalyticsBridgeComponent.js`) and `getPlayerDetails` is a function option, so both cross the airlock only through the function-value boundary of CB-01..CB-03. `media-analytics:new-session` is a host-visible event. | Owner decision on the function-value design (open decision 3, shared). No ADR for the data path. Live proof for the real media service response shape. |
| Push (PUSH-01) | **Shared wrapped host capability** (neutral "page subscription" grant on the bridge) with the Alloy chamber consuming it; the service-worker listeners stay an **out-of-runtime** artifact. | `getPushSubscriptionDetails` needs `window.navigator.serviceWorker`, `PushManager` and `Notification` (`PushNotifications/helpers/getPushSubscriptionDetails.js:41-45`), page-only APIs absent in the worker; subscription state goes to IndexedDB (`saveToIndexedDb.js`); config keys `pushNotifications.{vapidPublicKey, appId, trackingDatasetId}`; the click and push listeners (`serviceWorkerPushListener.js`, `serviceWorkerNotificationClickListener.js`) run in the site's service worker, outside any chamber. | **ADR required:** a new main-thread capability (permission prompt, subscription, storage) is a shared-contract change through the coordinator. Live proof for real permission and push-service delivery. |
| Conversation (CONV-01) | **Alloy connector** for config and ceiling; **depends on STRM-01** for incremental delivery. | Plain `fetch` POST with `Accept: text/event-stream`, 4 attempts with 2000/3000/5000 ms delays, SSE parse over `response.body.getReader()`, per-event `onStreamResponse` callbacks and an idle-stream timeout (`BrandConcierge/createSendConversationServiceRequest.js:20-70`, `createStreamParser.js:85-130`, `createTimeoutWrapper.js`). Config `conversation.{stickyConversationSession, streamTimeout}`. With the whole-body shim the events arrive together after the stream ends and `onStreamResponse` is a function option. | Function-value decision (shared with MED-01). Depends on the STRM-01 contract. Live proof for the real endpoint. |
| Streaming (STRM-01) | **Core / shared wrapped host** (vendor-neutral): a chunked response bridge (new message type, `ReadableStream` in the chamber shim, stream-aware timeout and teardown). | Today's whole-body shim, the 5000 ms bound, and the seal's whole-response model. Whether response governance, consent changes and `dispose` apply mid-stream is not defined. Order with ADR-0066 result bridge needs a statement. | **ADR required:** a new bridge contract (shared, through the coordinator). Live proof of real chunk timing. |

### Synthetic end-to-end regressions (one per distinct path or failure; documented, not executed)

All run in the real-Chromium replay rig on a fake edge and fake clock, no live service. IDs are
proposals; the existing B6 test already covers the "not configured" and seal-hold failures, so those
are reused, not duplicated.

- **T-CFG (shared precondition):** each of the three config blocks reaches Alloy `configure` from the
  host entry and the EDS adapter.
- **Media:** M1 session start returns a session id and the ping fires on the fake clock at the
  configured interval; M2 media endpoint outside the ceiling is held and the command rejects (extends
  the existing seal hold); M3 consent denied or pending parks or drops the media request; M4
  function-valued tracker/option crosses (or is rejected visibly) per the decision. Reused: "not
  configured".
- **Push:** P1 configured plus a faked subscription yields the expected request shape with fake
  keys; P2 unsupported browser or permission denied rejects; P3 consent out rejects; P4 the
  service-worker tracking path as an out-of-runtime rig test. Reused: "not configured".
- **Streaming:** S1 a fake SSE source with three delayed chunks is seen in order and before the stream
  ends; S2 a mid-stream failure reaches the callback as an error; S3 no data within the timeout
  yields the timeout error; S4 ping comments reset the timeout without a callback; S5 consent change
  or `dispose` mid-stream stops delivery and releases the reader.
- **Conversation:** C1 a configured stream delivers events through `onStreamResponse` in order
  (needs S1); C2 non-2xx retries on the 2000/3000/5000 ms schedule, then rejects "Network request
  failed after all retries"; C3 the endpoint outside the ceiling stays held (reused B6).

### What stays beyond this pass

- **ADR or owner decision:** (1) the chunked bridge contract (STRM-01); (2) the page-subscription
  capability (PUSH-01); (3) function-valued options and results across the airlock (MED-01, CONV-01;
  the existing open decision 3). Each is a shared contract, so it routes through the coordinator.
- **Live proof only:** real media, push-service and conversation endpoint behavior (A-12 and the
  per-family service responses); A-11, A-13 and DS-12 stay required and open. Synthetic fixtures are
  source-derived and prove the Airlock side, not the vendor's.
- **Unresolved here:** whether response governance and ADR-0066 ordering apply to chunks; whether
  host and adapter forward the three config blocks (T-CFG settles it); the media service response
  shape the response handler expects.
- **Dependencies:** STRM-01 before the CONV-01 delivery assertions; MED-01 and PUSH-01 independent of
  each other. Placement is not a second batching: the proof batches are only those in "Synthetic proof grouping".
  These are FT-2 dependencies of them: M1 to M4 after batch (a); S1 to S5 and C1 to C3 after the
  streaming contract and batch (e); P1 to P4 after the push capability and batch (a); the tracker and
  callbacks (M4, SR-17.x, SR-24.x) after the function-value decision.
- **Counting:** these regressions and design decisions are not additional outcomes. Membership
  follows the current canonical tally.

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
| PUSH-01 | `sendPushSubscription` and push component | IN | alloy (provisional) | C-16, A-12. Config forwarding and a safe SDK route remain open. A host capability and out-of-runtime service-worker participation are candidates, not approved placement. | `test/adobe-b6-surface.test.js` | shared-gap-4 |
| CONV-01 | `sendConversationEvent`, BrandConcierge, `brand-concierge:conversation` | IN | alloy | C-17, H-08, A-12. `/brand-concierge/conversations` is not allowlisted; held at the seal (B6). | `test/adobe-b6-surface.test.js` | shared-gap-4 |
| STRM-01 | Streaming responses (`onStreamResponse`, incremental chunks) | IN | core | F-06. The seal bridges whole responses, not chunks; needs an egress design, not an allowlist entry. | `test/adobe-b6-surface.test.js` | shared-gap-4 |
| CB-01 | `onBeforeEventSend` function option | IN | host | F-01. A function cannot cross the airlock; source-derived only. | `test/adobe-b5-martech.test.js` | shared-gap-3 |
| CB-02 | `clickCollection.filterClickDetails` and `filterClickProperties` validation | IN | host | F-02. `filterClickDetails` runs synchronously; `filterClickProperties` is validator-only. | `test/adobe-b5-martech.test.js` | shared-gap-3 |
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
| EVID-01 | Drift and reference evidence (second-day, normal browser, egress pair) | IU | tools | Capture states S11–S13, not the source-trace IDs S-11–S-13. S11 day-2 replay passed in [contained local verification](remaining-frontier.md#contained-local-fixture-verification-2026-12-08), not a day-1/day-2 drift comparison or release-applicable run. S12 is a partial unreplayed reference. S13 has a fixture-only field-path check for the single body-bearing response pair, not value equality or stock proof. | `test/adobe-compat-report.test.js`, `test/adobe-b2-egress.test.js`, `test/adobe-b3-commands.test.js` | shared-gap-5 |
| DSA-01 | Analytics service, report suite, visitor namespace | IU | tools | DS-01..DS-04 record server-side settings. DS-02 is evidence placement, not a separate client outcome. | `test/adobe-compat-report.test.js` | shared-gap-5 |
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
| DSE-05 | Page-sent `edgeConfigOverrides`, `datasetId`, `type` | IU | alloy | DS-35 recorded. Stock maps non-empty `datasetId` to the event dataset override. The [owner's narrow exception](campaign-manifest.md#items) sends `sendEvent.datasetId` to Alloy but still drops page-supplied `edgeConfigOverrides`. The [contained stock check](remaining-frontier.md#contained-stock-datasetid-check) and SDK-free Airlock test are not acceptance. | `test/adobe-069-03-martech.test.js` | shared-gap-5 |

**2026-12-08, WIRE-01 / SR-30.3:** The [zero-dimension correction](../specs/071-alloy-full-parity-completion/slice-02-first-shared-gap-closure.md)
is implemented and independently reviewed, but unverified against recorded stock.
Parent row dispositions and the 304-outcome denominator are unchanged; no parity
credit. The old window fallback for missing root measurements stays in place.

**2026-12-08, WIRE-01 / SR-30.2:** The [device orientation fallback](../specs/071-alloy-full-parity-completion/slice-04-device-orientation-fallback.md)
is implemented and independently reviewed, but unverified against recorded stock.
Parent row dispositions and the 304-outcome denominator are unchanged; no parity credit.

**2026-12-08, NET-01/C7:** The [egress diagnostic correction](../specs/071-alloy-full-parity-completion/slice-05-egress-diagnostic-isolation.md)
preserves the successful response when the injected unknown-handle logger throws.
Implemented and independently reviewed with fake egress only. Stock behavior
is unverified; the parent disposition and 304-outcome denominator are unchanged.

**2026-12-08, SR-17:** Assertions .2, .17 and .23 now describe when the pinned
tracker creates an ID, restarts or resets, as documented in the
[function-value options](../specs/071-alloy-full-parity-completion/function-value-contract-options.md#sr-17-tracker-helpers-characterization-against-the-option-split).
This corrects wording only; IDs, scope, classification and acceptance did not change.

**2026-12-08, WIRE-01 / SR-30.3:** The [hook environment projection](../specs/071-alloy-full-parity-completion/slice-06-hook-environment-projection.md)
restores the browser label only for a selected, retained environment group.
Implementation is reviewed; no recorded stock comparison or parity credit.
Shared collection ownership and the parent disposition are unchanged.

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

Live-only and required (open): LAUNCH-01 (A-11), DBG-01 (A-13), DSM-02 (DS-12). DS-02 is a
server-side setting without a distinct client-observable assertion, not an exclusion of a
required outcome.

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
| 4 `shared-gap-4` | MED-01, PUSH-01, CONV-01, STRM-01, ADV-01 | core, alloy, host candidate | Approved contract and ADR where applicable; coordinator owns placement |
| 5 `shared-gap-5` | DS items, EVID-01 | tools | live authority for live-only evidence |
| 6 `coordinator` | LAUNCH-01, DBG-01, DSM-02, applicability re-verification of all 16 IP candidates, source/build identity | any | live grant, which does not exist today |

Critical path: batch 6 applicability and identity gate acceptance of everything, and batches 3 and 4
need a design decision before any code. Batches 1, 2 and 5 can run in parallel.

## Completion estimate

**No defensible full-delivery range yet; no range is given.** The FT-3 membership check is complete.
The batches and critical path give order, not a schedule.

**FT-4: schedule feasibility (partial result, static, no SDK execution).**

| Field | Value |
|---|---|
| Owner | coordinator, with the proof-stage worker |
| Inputs | Placed proof batches, comparable work from landed 064 to 069 slices, and the current contract and live-access gates |
| Output | A range with confidence for each closure batch (1 to 6) and proof batch (a to e), combined along the critical path; list any batch whose blocker prevents an estimate |
| Expected range and confidence | **6–12 working days serial for the scoped local proof below**, medium-low confidence. This is measured in workdays, not a calendar forecast; it excludes unresolved implementation, contract and access work. |
| Specific blocker | No approved implementation contract for STRM-01, PUSH-01 or function values; no live grant for A-11, A-13 and DS-12 |

The local estimate uses the observed cadence of 069-01 through 069-03 and 064-33/34 as a rough analogue, not measured effort. The extended review history of 064-32 shows why the high end is not a cap.

| Proof batch | Local range | Assumption or blocker |
|---|---|---|
| (a) | 1–2 workdays | Existing runner can observe the three config blocks and the lifecycle cases. Missing forwarding becomes separate fix work. |
| (b) | 2–4 workdays | Reuse setup from (a); hook-order assertions must fit the existing ordering contract. |
| (c), (d) | 1–2 workdays each | Independent; use synthetic persistence inputs and the existing personalization test seam, respectively. |
| (e), S-22 only | 1–2 workdays | Scoped identity timer assertions; the rest of (e) has no range. |

Closure batches 1–3 have no combined range: batch 1 lacks the qualifying fixture for the known missing behavior, batch 2 has not isolated a ready single-layer closure, and batch 3 includes unapproved function contracts. Batch 4 requires Push, streaming and media contract decisions. Batch 5 requires a scoped tooling dispatch, and batch 6 needs live authority. The coordinator revisits those ranges when the named inputs are in place. FT-4 gives neither a full critical-path estimate nor new proof or execution authority.

## Open decisions

1. Record any correction to the frozen membership using the dated change process above.
2. Assign the proof-stage worker when the evidence and readiness gates clear.
3. Whether function-valued options (CB-01..CB-03) get a data-expression design, or an owner decision
   on their disposition. No exclusion is accepted meanwhile.
4. Whether to revisit [ADR-0063](../decisions/adr-0063-host-command-entry.md), which keeps `evaluateRulesets` rig-only (CMD-11).
5. Who files the missing "064-35" consent-retry slice.
6. A live grant for LAUNCH-01, DBG-01 and DSM-02.
7. Render boundary on unconfigured boots (071-20 R1, owner decision). Today an analytics-only boot delivers decisions as data and never renders (`adapters/eds/index.js` `wireAlloyDecisions` call with `renderDecisions: false`; boot default render is `opts.renderDecisions !== false` in `eventContext`). Stock renders only when the per-call `renderDecisions` is true (`createPersonalizationDetails.js:58`, `createFetchDataHandler.js:55-147`). Options: (a) keep data-only (current); (b) render on an explicit `renderDecisions: true` (event or boot option), stock-faithful; (c) boot-default render (not stock-faithful; not recommended, it would start rendering Target decisions on existing analytics-only pages). **Per-call half resolved (owner decision 2026-12-10, slice 071-21):** on an unconfigured boot an explicit per-call `renderDecisions: true` renders (page-wide and current-view propositions; named and fragment scopes stay data); omitted or false does not. The boot option `renderDecisions` on an unconfigured boot stays non-rendering and option (c) is not authorized; the boot-option question stays as it was, with no broader grant.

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
- 2026-12-08: FT-1 facets 2, 3 and 6 closed; facets 4 and 5 closed at category/class grain from unindexed source (`a175b806`, tree `4368cfff`); bundled items mapped to candidate units; denominator still pending; no class, count or item changed.
- 2026-12-08: facets 4-5 regrained to observable outcomes (E-01..E-39, S-01..S-22; provisional, 14 runtime-proof, RT-ORDER open) with source anchors; throw/hook sites kept as trace coverage; 54 still provisional; no denominator, class or numerator change.
- 2026-12-08: resolved the 7 flagged units by caller paths (observable vs internal marked) and documented the unexecuted synthetic proof grouping for RT-ORDER and 14 RT units; 54 still provisional, no denominator, no acceptance.
- 2026-12-08: FT-2 feasibility addendum (Media, Push, streaming, conversation): placement, dependency constraints, synthetic regressions and ADR/owner/live-proof needs recorded; all four stay in scope; 54 still provisional, no denominator, accepted 0.
- 2026-12-08: added canonical observable-outcome index and crosswalk (aliases folded, contract-shape vs proof split); denominator still pending.
- 2026-12-08: added success-result assertions SR-01..SR-34 to the crosswalk (12 flagged shapes); denominator still pending on the SR/S pairing pass.
- 2026-12-08: added SR and E/S pairing table (15 duplicate sub-assertions, no whole row removed); denominator still pending on 12 shapes and RT proof.
- 2026-12-08: added child-ID crosswalk for grouped units (47 children, 10 ambiguous uncounted); denominator still pending.
- 2026-12-08: reconciled SR-09/21/22/23/24 with the published callback evidence (19 children, index 132 provisional); denominator still pending.
- 2026-12-08: child-ID totals corrected to 43 children / 118 rows after SR-09 and SR-21 moved to the callback reconciliation; final index 132.
- 2026-12-08: resolved the 16 DOM actions (SR-05.1 to SR-05.22) and 18 media event types (SR-16.1 to SR-16.24, SR-15.1/.2) at outcome grain; index 179 provisional; 8 ambiguous items plus 6 new exceptions open; no denominator.
- 2026-12-08: closed the exception list at outcome grain (28 added children, index 207 provisional); two scope choices listed; SR-17 result details open; no denominator.
- 2026-12-08: canonical tally by ID (208 active counted IDs, running totals withdrawn); S-12.1/S-12.3, SR-21.4 and S-04.2 corrected; click homed with SR-29; six sets without IDs named; no denominator.
- 2026-12-08: missing-ID sets 3 and 4 closed for key families (27 IDs added, SR-30/SR-34/E-06 retired; 232 active candidate, no denominator); remaining source gaps named.
- 2026-12-08: final contract-residual pass: E-40 folded into E-17.1/.2 and E-18 (public outcome resolves {}); SR-28/32/33 split (11 IDs); SR-35.2 merge precedence resolved; 239 active candidate, no denominator; two ambiguities left (onBeforeEventSend vs overrides, E-19 caller).
- 2026-12-08: count review from 64fcf50c: SR-36 to SR-40 owner links confirmed with added inventory links; E-19 split into E-19.1 to E-19.4 (caller resolved); 247 active candidate (284 defined, 37 retired), no denominator; unresolved families and first closure item (SR-12) named.
- 2026-12-08: grouped-parent sweep: SR-02/05/10/11/12/14/27 retired; 20 new children plus 3 new SR-41 IDs; E-19 triggers retained against precedent; 263 active candidate (307 defined, 44 retired), no denominator; four evidence gaps named.
- 2026-12-08: unread-source closure: SR-03 and SR-08 retired into three children each, SR-41.4–.7 added; 271 active candidate (317 defined, 46 retired), no denominator; two single-read residuals named.
- 2026-12-08: coordinator edit at f2ec50f5: SR-03.4 added, E-31 retired into E-31.1 and E-31.2; 271 to 273 active (320 defined, 47 retired), no denominator.
- 2026-12-08: FT-3 named; E-28 split into 5, SR-17 into 28, SR-22.3 resolved as validator-only; one canonical tally header (353 defined, 49 retired, 304 active), proof stages and tools meaning stated; stale FT-2 prerequisite and SR-34 upper bound removed; accepted 0, no denominator.
- 2026-12-08: FT-3 static exit verified, including the single validator occurrence in the pinned bundle. Froze the 304-ID denominator for 071-01 review; 0 accepted. Did not change product scope.
- 2026-12-08: proof batching made single-source (16 primary placements, FT-2 as dependencies), stale count labels marked historical, FT-4 schedule feasibility named; membership unchanged (304 active), accepted 0.
- 2026-12-09: SR-09.1/.2 source-fact note (071-15, `5f3e0196`): `subscribeRulesetItems` resolves `{ unsubscribe }` and the callback's second argument is `collectEvent`; no acceptance, 304 required / 0 accepted unchanged.
- 2026-12-09: SR-09.3 source-fact note (071-14, `2b4f6b05`): explicit empty `surfaces`/`schemas` arrays now match nothing in the adapter; no acceptance, 304 required / 0 accepted unchanged.
- 2026-12-10: SR-03.3/.4 source-fact note (071-18, FIX `ccacc8a5`): `sendEvent`, `collectEvent` and notifications resolve `destinations`; ruleset items on unconfigured boots recorded as an open SR-09.6 (d4) gap; no acceptance, 304 required / 0 accepted unchanged.
- 2026-12-10: SR-09.6 source-fact note (071-19 DONE, RED `119518dc`, FIX `d458205b`, recon `2d32a2fc`/`016f61d1`): ruleset items reach `subscribeRulesetItems` on unconfigured boots; real decisions, `onDecisions` and rendering stay open (033-03 slice choice, not a law); no acceptance, 304 required / 0 accepted unchanged.
- 2026-12-10: SR-03.2 source-fact note (071-21, RED `1e874400`, FIX `69a7da06`, RED10 `2272c2d4`, FIX2 `1f5d640e`; published at `60448f931e2154648c45936a37d22a89d59d8878`; slice DONE): explicit per-call `renderDecisions: true` renders on unconfigured boots (Open decision 7 per-call half resolved); 071-20 live summaries now say published at `f2fe24c5bcd1d4bf5e1b5f7e17955d15288aca0d`; new residuals `sendDisplayEvent:false` and configured redirect pick (the latter addressed by 071-23); R2, R3 stay open; product change only, no acceptance, 304 required / 0 accepted unchanged.
- 2026-12-10: SR-03.2 source-fact note (071-22, RED `c0d6a714`, FIX `e9f4b8d2`, recon `47800fe2` PASS after RC1 fold; published at `3965904eec597cf590cb8b5fe65a65ab680d64c2`; slice DONE): on unconfigured boots a warm view-named event with the flag omitted or false returns the cached view as data (`renderAttempted: false`, also in `decisions`), as stock `createViewChangeHandler.js:46-49`; R2 of 071-20/071-21 addressed, supersedes 071-21 U6; 069-01 bare `{viewName}` widening stays OPEN; product change only, no acceptance credit; 304 required / 0 accepted unchanged.
- 2026-12-10: SR-41.5 source-fact note (071-24, RED `2a54ef8f`/`6f4a07ee`, FIX `43490c9d`, recon PASS after the D1-D3 fold; published to `vendor-adobe` at `9005e8aadbf71c331cae2a7fc99cc60af33cc433`; slice DONE): a per-call `personalization.decisionContext` (any value but `undefined`, on non-notification events; pure notifications drop it, R-D) is handed to the chamber's real Alloy `sendEvent`; stock uses it only for client-side rule evaluation (`RulesEngine/index.js:98-113`, `createOnResponseHandler.js:24-27`); SR-41.7 (failed first query makes the next plain-data event send an extra `__view__` query) is taken by 071-25; R-A, R-B, R-D; product change only, no acceptance credit; 304 required / 0 accepted unchanged; no live claim.
- 2026-12-10: SR-41.7 source-fact note (071-25, RED `bed7d038`/`f60c4cd8`/`9cda29ef`, FIX `07c4d419`, recon PASS; published to `vendor-adobe` by the guarded fast-forward that carries this commit; slice DONE): a first personalization query that fails still starts stock's view cache (`createViewCacheManager.js:51` sets the flag before the request; cancel keeps it, `:57-63, :80-82`; `createComponent.js:58-85`; authoring mode `:58-64` never starts it), so a later plain call whose earlier query reached the chamber is not marked cold (tested at the posted `event` message); no extra `__view__` query is then forced by source reading of `connectors/alloy/connector.js:451` (unchanged, unpinned); the adapter observes the chamber's own request and suppresses cold only, never warms; stock also starts the cache on consent held/out, `onBeforeEventSend` false/throw and a failed `applyResponse`, where airlock stays cold; product change only, no acceptance credit; 304 required / 0 accepted unchanged; no live claim.
- 2026-12-10: SR-03.2 source-fact note (071-23, RED `41d64b79`, FIX `d65ae4df`, recon PASS after RC1-RC3 fold; published to `vendor-adobe` at `91e864576983b2641e724dee284ef6c9c8313f49`; slice DONE): on configured boots only a page-wide or current-view redirect wins the pick, page-wide first, and a named-scope or other-view redirect stays data (`renderAttempted: false`, also in `decisions`), as stock `handlers/createProcessPropositions.js:92-106, :163-178, :196-202`; the 071-21 configured redirect-pick residual is addressed; product change only, no acceptance credit; 304 required / 0 accepted unchanged.
- 2026-12-10: SR-03.2 (and SR-09.6 residual) source-fact note (071-20, RED `78931522`, FIX `d95ee736`, comments/G1 naming `d0ff8cda`; slice IN_PROGRESS): unconfigured boots resolve `sendEvent` with the answer's real propositions and decisions as data, nothing rendered; residuals R1 render boundary (new Open decision 7), R2 warm-view-cache data not guaranteed, R3 no live claim; 071-19 live summaries now say published at `669453682a14f655c11df5893b4d34775b9df22c`; SR-16.26 rows gain pinned-stock evidence (docs only, media stays held); product change only, no acceptance, 304 required / 0 accepted unchanged.
- 2026-12-11: 071-55 acceptance-count pass. Every one of the 304 active IDs has one disposition in [acceptance-map.md](acceptance-map.md); result **0 accepted on head evidence, 304 open** at baseline head 86ea0f57 (recounted by 071-56: still 0), release closeout blockers 3 and 4 remain open. Reason: every real-chamber capture replay is Chromium-gated and skipped in the SDK-free vitest, so no row meets the written rule. Live-only (SR-38/39/40) and media/push/conversation/streaming rows stay open. Denominator unchanged; earlier "Accepted: 0" wording kept above as history.
- 2026-12-11: 071-56 offline-replay acceptance (owner decision `owner-decision-offline-chromium.md`, sha256 0f2de15b…0888f). Guarded offline replays executed; SR-14.1 and SR-41.2 accepted on head evidence (b3 replays, row-bound, per-ID reviewed): **2 of 303 accepted**, 302 open; release closeout blockers 3 and 4 remain open.
- 2026-12-12: 071-60 H1 replay batch. One guarded offline run (tree `169219aa`) passed 11 row-bound replays; 9 accepted (SR-25.3, SR-27.1, SR-28.3, SR-30.1 to SR-30.4, SR-14.3, SR-14.4): **11 of 303 accepted**, 293 open; SR-30.7 and SR-14.2 stay open (review FAIL). Probable real gap under SR-14.2: airlock does not forward page function-valued config options into the chamber (adapters/eds/index.js:1870-1880, alloy-bridge.js:14,292), so `getLibraryInfo().configs` would differ from stock when a page sets a hook; release closeout blockers 3 and 4 remain open.
- 2026-12-12: bug 009 fixed the SR-14.2 gap for top-level page functions (the bridge-configured `onBeforeEventSend` and boot `onBeforeLinkClickSend` are merged into `getLibraryInfo` configs on the main thread; boot-option `onBeforeEventSend` is never forwarded so is not reported; nested `clickCollection` functions are not stringified by stock). SR-14.2 is not accepted; it needs its own guarded replay slice. Count unchanged (26 of 304).
- 2026-12-12: bug 010 fixed the S-01 gap (the host passed only the plain-http-safe cookie form; the EDS sink now also gets the form with the server-given allowlisted Secure/SameSite and picks the form by isSecureContext before the write; no worker or init message change). S-01 is not accepted; it needs its own guarded replay slice. Count unchanged (26 of 304).
- 2026-12-12: bug 011 fixed the SR-04.5 gap (per-event `edgeConfigOverrides` now cross the airlock when the host sets the boot option `allowEdgeConfigOverrides` to `true` or a key allowlist; the default still drops them with a diagnostic; ADR-0071; no init or worker message change). SR-04.5 stays open; it needs its own guarded replay slice. Count unchanged (26 of 304).
- 2026-12-12: 071-61 H2 replay batch. Two guarded offline runs (first superseded; evidence from run commit `9923f036`) passed 11 row-bound replays; 8 accepted (SR-25.5, SR-25.6, SR-36, E-14, SR-10.2, SR-11.1, SR-11.3, S-03): **19 of 303 accepted**, 285 open; SR-25.2, SR-25.4 and S-01 stay open. SR-25.4: review FAIL, the cookie-naming clause is unproven (the `kndctr` names come from recorded `state:store` keys). SR-25.2: only the default `edgeBasePath` is recorded and the adapter does not forward a custom one. S-01: probable real gap: the host's cookie write-back (sink `adapters/eds/index.js:2091-2095`; `reconcileForBrokerJar` in `core/wrapped-sdk-host.js`) writes only name, value and lifetime, so a server-given `SameSite=None` (and Domain, Secure) is lost (recorded `None` is written as `Lax`); release closeout blockers 3 and 4 remain open.
- 2026-12-12: 071-62 H3 replay batch. Two guarded offline runs (the first at `043e74e5` superseded after review v1; evidence from run commit `d1ac3692`) passed 9 row-bound replays; 7 accepted (SR-03.1, SR-03.2, SR-41.4, SR-04.1, SR-12.1, SR-12.2, E-19.1): **26 of 303 accepted**, 278 open; SR-04.5 and S-04.4 stay open. SR-04.5: probable real gap: a per-event `edgeConfigOverrides` passed to the handle is diagnosed as host-owned and not carried (`adapters/eds/alloy-bridge.js:308-309`), so the interact request has no `meta.configOverrides` where the recorded stock request does. S-04.4: only the `Adobe.2.0` hash key is recorded, so "each `standard.version` key" is unproven; release closeout blockers 3 and 4 remain open.
- 2026-12-12: 071-64 re-acceptance (run commit adb48c7a, a rerun after the S-01 host-only assertion; first run 02bce2c4, 180 passed / 103 failed / 42 skipped; +3 over the 177/103/42 baseline, the new tests). SR-14.2, S-01 and SR-04.5 accepted (SR-04.5 under the host opt-in, ADR-0071); 29 of 303 accepted, 275 open; release closeout blockers 3 and 4 remain open.
- 2026-12-13: 071-65 second local recording batch (run commit 0e9dc159, a rerun after review v1; 207 passed / 103 failed / 42 skipped; +9 over the 198/103/42 baseline, the new tests; zero outbound requests in the recording and the replays). 12 rows tried; SR-13 accepted after the independent review; E-19.2 stays open, partial (stock logs the pending-consent warning and Airlock matches the pending posture, the unchanged result and zero requests, but `debugEnabled` is not forwarded and `setDebug` is not a host command, so the warning cannot be observed); E-06.3 stays open, partial (stock rejects boolean, callback, regexp, array and number, but Airlock pre-rejects the boolean with its own text, defaults a non-array `context`, and does not forward callbacks, regexp, integer or number options); E-06.6 and E-06.9 re-checked and not reachable through the forwarded configuration (`defaultConsent` is derived by the chamber, and only `orgId` reaches the chamber validator as a problem); E-15, E-16 and SR-22.3 need a function value, which does not cross the airlock; E-18 and E-19.3 need default `out`, which Airlock cannot configure; SR-35.3 has no configuration-level `edgeConfigOverrides` forwarding; SR-27.2 was not recorded because stock attempted a network request under a stored `out` consent cookie.
- 2026-12-13: 071-66 H4 replay batch on existing recorded fixtures (run commit 93a02b61, the second guarded run; the first at 7ef132f7 is superseded; 216 passed / 103 failed / 42 skipped; +9 over the 207/103/42 baseline, the new tests; no new recording, every fulfilled body a recorded body at its recorded URL). 9 rows tried; SR-01, SR-10.3, SR-28.4 and SR-41.1 accepted; SR-12.5 stays open, no-replay-assertion (the test boots with the consent hold on and s6-in is an initial pending-queue flush, so no recording shows `consent.suspend` while `setConsent` is in flight); S-12.4 stays open, partial (the send resolves at once with an empty result, but the delayed 204 is still relayed as a response, so "no response is processed" is not shown); SR-41.3 stays open, partial (the `personalization` request half holds, the `applyResponse` half has no capture; owner ruling B, record `owner-decision-sr413-B.md`, sha256 0d90e77c3f7c1b927ed2911dcdf14b139133a94961ed57318585feba63116e77: keep open, partial, no follow-up slice); S-13 stays open (no read-back of a merged region; the beacon edge header is recorded in `s10-base` only); SR-03.3 stays open (merge order is not observable in a one-response capture).
- 2026-12-16: 071-84 link filters from the chamber file. SR-22.1 to SR-22.3 and SR-23.1 to SR-23.4 are accepted (review commit `ae85c1e7a7a27b0d6ccbcd19dbb1570a0064b687`) by `test/adobe-071-84-link-filters.test.js` against the 071-75 stock recording; one new local recording (`local-recording-071-84.json`, owner grant sha256 `a2210763b0e2a547915579373da80c8b725db06652d4e3296388212c90f231cf`, 0 outbound) shows stock never calls `filterClickProperties` (SR-22.3). Divergences: `clickedElement` is plain data (owner-accepted in ADR-0074); the filter runs after a chamber round trip, with no difference in request counts, call counts or wire events against the recordings.
- 2026-12-13: 071-67 de-scope of the 105 rows held open by R55-5 (SR-38, SR-39, SR-40 and the 102-ID media, push, conversation and streaming list) by owner decision, recorded as [ADR-0072](../decisions/adr-0072-descope-r55-5-rows.md). New map status `de-scoped`; denominator rule accepted + open + de-scoped = 304, in scope 199; 43 of 199 in scope (43 of 303 accepted, 156 open, 105 de-scoped). No product change; release closeout blockers 3 and 4 remain open.
- 2026-12-12: 071-63 local recording batch (run commit 45f2e8df; 198 passed / 103 failed / 42 skipped; +18 over the 180/103/42 baseline, the new tests; zero outbound requests in the recording and the replays). 20 rows tried; E-04.1 to E-04.4, E-04.6 to E-04.8, E-10 and E-41 accepted after the independent review; E-06.3 is open, partial (the string type is replayed, the other six wrong types are not); E-01, E-02, E-03, E-04.5, E-05, E-06.1, E-06.4, E-07, SR-02.1 and SR-02.2 stay open because Airlock's surface differs from stock or the clause is not command-reachable; E-06.2, E-06.6, E-06.9, E-42 and E-34 are not command-reachable; E-20, E-21, E-33 and E-39 need an Edge response and were never recorded. Correction to the E-07 definition: after a failed `configure` the pinned stock bundle REJECTS later commands ("must be configured first"); they do not stay pending. 38 of 303 accepted, 266 open; release closeout blockers 3 and 4 remain open.

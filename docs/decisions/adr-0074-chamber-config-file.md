---
status: Proposed
dependencies: [ADR-0011, ADR-0016, ADR-0039, ADR-0061, ADR-0062, ADR-0063, ADR-0065, ADR-0071, ADR-0073]
last_verified: 2026-12-14
frame_review: false
---

# ADR-0074: One chamber config file per chamber holds the vendor's functions and settings

## Status

Proposed (2026-12-14). Owner questions Q1 to Q6 are answered (records below); the ADR goes to Accepted at its stamp once the independent review passes, and slice 071-80 flips to done then. Design only: no code changes in slice 071-80.

Owner answers: Q1 to Q5 (record `owner-decision-07180-q1-q5.md`, sha256 `200671262336c961a23bc9fc2a4154b036e4a5a408cdc7298dd3e2fe1370e6e7`) and Q6 (record `owner-decision-07180-q6.md`, sha256 `53d2605f352f7d8db3b0d5f4b844b853d278684c4086124c30958ae2c678a8b9`). Summary: page identity, routing and consent data stay page data and the file may repeat them only with equal values; `shouldProcessEvent` and the `__adobe` scaffolding around the hook are dropped, matching stock Alloy; a missing or blocked file fails boot; `debugEnabled` lives in the file; a page `defaultConsent` `"out"` holds until the consent manager grants.

Owner decision (record `owner-decision-chamber-config.md`, sha256 `d761f830602f4e0d5a87f1ddefd543d05beacd42e6d6ff2fbacbdd6a63d7eefe`, brainstorm outcome 2026-12-14): each chamber loads `airlock/chambers/<name>.config.js` (`defineChamberConfig({...})`) at boot through the Trusted-Types-policied loader, before the `importScripts` revocation; the page cannot redirect the path; the file holds all Alloy settings, functions included, handed to stock Alloy directly; page config is plain data only plus a small data-only per-environment override; a function in page config is a hard error naming the chamber config file and the key.

User-directed scope (from the parent coordinator): "First an ADR slice that settles the file's open items (the page data-only override keys, the failure modes, which v1 options it accepts, CSP and Trusted Types), then implementation slices. SR-22.3 (filterClickProperties) now lands in the chamber file." And: "Check D1-D3 against the new split before they start ... keep the approved behavior but put each setting on the right side of the split."

It does three things to earlier decisions:
- **Supersedes** the queued D5 rule (`owner-decision-d5-callback-rule.md`: "page functions never enter the sandbox; each runs on the page before the event crosses, or receives results as data"). That rule was never implemented. Kept: no page-passed function ever crosses the airlock. Replaced: the "runs on the page" branch.
- **Amends ADR-0065** (see "ADR-0065 amendment" below): the page-side `onBeforeEventSend` (decision point 4 and the 069-03 `hook-threw` amendment) becomes a hard error.
- **Keeps** the approved D1, D2, D3 and D4 behaviour, placing each setting on a side (table below).

## Plain-language summary

**What changes.** A site that needs Alloy callbacks (`onBeforeEventSend`, link-click filters) writes them in one file, `airlock/chambers/alloy.config.js`. The Alloy chamber (the sandbox that runs stock Alloy) loads that file while it boots and passes the functions to stock Alloy as they are. The Alloy settings the page passes at boot stay plain data. If a page passes a function as an Alloy setting, boot fails with an error that names the file and the key. Airlock's own host options (such as `onDiagnostic` and `onDecisions`) are not Alloy settings and may still be functions. The page-versus-file split follows one rule: page = data the host must read or vet before the chamber exists (identity, routing, consent), chamber file = everything Alloy consumes.

**Why.** Callbacks written by non-experts are a main-thread performance risk. Running them behind the airlock keeps the main thread to "capture and enqueue", and gives each chamber one place to configure.

**Main tradeoff.** `aem-martech` is no longer a pure import swap. Sites with callbacks move them into the chamber file, and the callbacks see no DOM (a link filter gets a plain copy of the click details, not the clicked element). The file hook runs under stock Alloy's contract, not the library's: the library's `shouldProcessEvent` option is removed, and the chamber does not scaffold `data.__adobe.analytics` and `.target` around the hook as the library does today (`adapters/eds/martech.js:226-245`), so a hook creates the object before writing to it. Every Alloy chamber now needs the file (a missing one fails boot, even if it only says `defineChamberConfig({})`), and boot adds one cached request, made off the main thread, before Alloy's first send.

**Owner answers.** All six questions are answered: host-vetted keys stay page data (1); `shouldProcessEvent` is dropped (2); a missing or blocked file fails closed (3); `debugEnabled` lives in the file (4); a page `defaultConsent` `"out"` holds until the consent manager grants (5); and the chamber does not scaffold `data.__adobe` around the file hook (6). See "Owner answers" near the end.

## Context

- The page-side hook and filter code today: `bootAlloy` diagnoses a function `onBeforeEventSend` or `clickCollection.filterClickProperties` as `unsupported-callback` and does not forward it (`adapters/eds/index.js:1894-1901`). The stock-shaped bridge keeps `onBeforeEventSend` from `configure` and runs it on the main thread (`adapters/eds/alloy-bridge.js:294`, `358-365`). The link filters `filterClickDetails` and the deprecated `onBeforeLinkClickSend` run on the main thread, in the click listener (`adapters/eds/link-click.js:131-132`; `adapters/eds/martech.js:350-358`). `aem-martech` carries `onBeforeEventSend` as a page option (`adapters/eds/martech.js:72`).
- The chamber config is built on the main thread from a fixed list and structured-cloned (`adapters/eds/index.js:2389`); the worker spreads it into the connector host with the consent-derived `defaultConsent` (`connectors/alloy/alloy-chamber.worker.js:547-551`), and unknown keys pass through to Alloy's `configure` (`connectors/alloy/connector.js:300`).
- The worker loads the stock bundle through a Trusted Types policy named `airlock-alloy` (`connectors/alloy/alloy-chamber.worker.js:121-133`), then revokes `importScripts` (`alloy-chamber.worker.js:514-518`; the owner's note cites 434-438, which is stale on this head). A boot failure posts `fatal{phase:"load"}` (`alloy-chamber.worker.js:597`).
- The host builds the config-integrity pin (`pinnedTenant: resolvedDatastreamId`, `adapters/eds/index.js:2342`), the endpoint ceiling including the first-party edge domain (`index.js:2348`) and the per-event `edgeConfigOverrides` vetting (`index.js:2808-2817`, ADR-0071) on the main thread, before and outside the chamber. The chamber is the untrusted side.
- The host-command allowlist is five commands (`connectors/alloy/host-commands.js:6`).
- `defaultConsent` is not forwarded from the host; the chamber only threads its own `"pending"` (`connectors/alloy/consent.js:149-158`).
- ADR-0063 refuses what is not allowed and says where it goes (`host-commands.js:20-25`, `refusalMessage`). ADR-0071 lets the host opt in to per-event `edgeConfigOverrides`, never the page.

## Decision Options Considered

- **A: one chamber config file, loaded in the chamber (chosen by the owner).** Functions run next to stock Alloy, so Alloy's synchronous call-and-read-return contract is stock's own. Cost: the migration step and one extra boot request.
- **B: keep page-side hooks on the main thread (the old D5 "runs on the page" branch).** Drop-in, but arbitrary site code runs on the main thread in the drain. Superseded by the owner.
- **C: serialise functions as source text through the bridge.** An ambient code-injection path across the airlock. Rejected, as in ADR-0063 Option C.

## Recommended Decision

Adopt A. The mechanics:

### 1. The file and its loader

- Path: `airlock/chambers/<name>.config.js`, resolved against the document origin root (`/airlock/chambers/alloy.config.js` for the Alloy chamber). The path is built by the chamber from the chamber name and is not a boot option; no page, bridge or push key can set or redirect it. (The `workerUrl` rig seam is test-only, `adapters/eds/index.js:1858`, and does not move the file.)
- The file calls `defineChamberConfig(config)` exactly once. The chamber defines `self.defineChamberConfig` before loading and deletes it after. `config` is a plain object, or a function `(ctx) => object` where `ctx` is `{ environment }` (a string from the page override, or `undefined`). Calling it zero times (file loaded, nothing registered), more than once, or with a non-object result is a load error (failure mode 2). A file that was found but could not be fetched is a `NetworkError` (failure mode 1); a file that fetched and then failed to run is failure mode 2 (a Trusted Types `TypeError` from the loader itself is also mode 2, not mode 1).
- **Load order (fixed).** (1) the stock bundle (`alloy-chamber.worker.js:514`); (2) the chamber captures a private `importScripts` reference; (3) it revokes `self.importScripts` (today `:518`, in its own try/catch); (4) egress confinement, `applyEgressConfinement(self)` (`core/egress-confinement.js:167-185`), which withholds `XMLHttpRequest`, `WebSocket` and the other network constructors but does not touch `importScripts` (`:59-72`), which is why step 3 is separate; (5) the config file, loaded through the private reference; (6) Alloy's `configure` with the merged config. The file's top level therefore sees `self.importScripts` as `undefined` and a captured `XMLHttpRequest` or `WebSocket` as the throwing stub, never the real one. The private reference is used only for the config URL and is not reachable from the file. Today's boot is bundle, revoke, confine, so this adds step 5 after both and moves nothing else; slice 071-81 owns it and tests it (see its plan row).
- Loaded with that reference through the `airlock-alloy` Trusted Types policy. The policy is created once per worker and cached: today `loadStockBundle` calls `createPolicy("airlock-alloy")` on each load (`alloy-chamber.worker.js:124-125`), which throws a `TypeError` on the second call under a `trusted-types` directive without `allow-duplicates`. The loader is refactored to create the policy once and wrap both URLs with it; the test runs without `allow-duplicates`. Same-origin only; the chamber does not accept a cross-origin config URL.
- Own boot phase: the chamber posts `phase{name:"config"}` just before the load, so a failure in the file is reported as `fatal{phase:"config"}`, not as `post-load`, which is what a throw after `summary.booted = true` (`alloy-chamber.worker.js:515`) reports today (`:597`). The host maps a `config` fatal to failure mode 2.
- The merged config (below) is what `configure` receives. Merge order: the file's options first; then the page's mirrored values (an equal value is a no-op, an unset file value takes the page value); the host's own keys (`minimalXdm`, scopes) go to the connector, not into `configure`; `defaultConsent` follows the Q5 rule in section 6. A mirrored key has one source (the page), and a file-side key has one source (the file), because host-only keys, host options and connector-read keys are blocked in the file.
- Cache: a normal HTTP-cached GET; the file is not versioned by Airlock. Deploy it like any script.

### 2. Page side and chamber side: one rule

**The rule.** *A setting is page data when the main thread must read, vet or act on it before the chamber exists, or outside it. Everything Alloy consumes is chamber-file data, functions included.* Page data is plain data only. This is the whole definition; the key table below is a consequence of it, not a second source of truth. The owner asked for a clean principled split (owner record `owner-decision-07180-q1-q5.md`, sha256 `200671262336c961a23bc9fc2a4154b036e4a5a408cdc7298dd3e2fe1370e6e7`, Q1).

What the rule yields, by reading the code once:

- **Identity, routing and consent** are vetted by the host before the worker starts: the datastream pin (`adapters/eds/index.js:2342`), the endpoint ceiling from `edgeDomain` and `edgeBasePath` (`:2348`), the per-event `edgeConfigOverrides` vetting under ADR-0071 (`:2808-2817`), `orgId` (`:2313`), and the consent posture the seal applies. The chamber is the untrusted side and cannot supply them (ADR-0011). So: page.
- **Behaviour the main thread performs itself**: the click listener and its flags (`adapters/eds/link-click.js:128-131`, `index.js:2315`, `2873`), the stock-context collection (`index.js:1888-1929`), decision scopes and reserved boxes (`index.js:1479-1480`, `2380`), the page-wide prehiding style (`index.js:2305`). The main thread reads these, so: page.
- **Everything else Alloy reads** (`debugEnabled`, `idMigrationEnabled`, `onBeforeEventSend`, `filterClickDetails`, `filterClickProperties`, `onBeforeLinkClickSend`, every other stock `configure` option) is consumed only by Alloy, inside the chamber. So: file.
- **Airlock's own host options** (`bundleUrl`, `consent`, `onDiagnostic`, ...) are not Alloy settings: page only, never forwarded.

**Where each key lands** (a consequence of the rule; "mirrored" means Alloy also needs the value, so the file may repeat it with an equal value and the chamber merges the page value in):

| Key | Side | Why, by the rule | File may carry it? |
|---|---|---|---|
| `datastreamId` (aliases `edgeConfigId`, `datastream`), `orgId` | Page | Pin and `orgId` are vetted by the host (`index.js:2342`, `2313`). Per-environment value. | Mirrored: only an equal value. |
| `edgeDomain`, `edgeBasePath` | Page | Feed the egress ceiling (`index.js:2348`). | Mirrored: only an equal value. |
| `defaultConsent` | Page, `"out"` or `"pending"` | Seal posture; `"in"` and anything else is refused (D2). | Mirrored: only an equal value. |
| `edgeConfigOverrides` (configuration level) | Page | Vetted under ADR-0071 `allowEdgeConfigOverrides`. | Mirrored: only an equal value. |
| `thirdPartyCookiesEnabled`, `clickCollectionEnabled`, `downloadLinkQualifier`, `context`, `clickCollection.{internalLinkEnabled, externalLinkEnabled, downloadLinkEnabled, eventGroupingEnabled, sessionStorageEnabled}` | Page | The main thread reads them (listener, grouping memory, stock context). The two filter functions are not data and are file keys. | Mirrored: only an equal value. |
| `placements` | Page | The host derives decision scopes and reserves boxes. | No: failure mode 5. |
| `prehidingStyle` | Page | Applied to the page `document` (`index.js:2305`). | No: failure mode 5. |
| `autoCollectPropositionInteractions`, `environment` | Page (`environment` selects the override and is `ctx.environment`) | Not forwarded to Alloy (D2 declined the first). | No: failure mode 5. |
| Airlock host options (the list in "Host options" below) | Page | Not Alloy settings. | No: failure mode 5. |
| `debugEnabled`, `idMigrationEnabled`, `onBeforeEventSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties`, `onBeforeLinkClickSend`, every other stock option | File | Alloy-only. | Yes (file-only). |

**Page `chamberConfig` override.** One optional boot key `chamberConfig`, a plain object, whose allowed keys are exactly the page-side data keys in the table above that the file may mirror, plus `placements`, `prehidingStyle`, `autoCollectPropositionInteractions` and `environment` (anything else rejects with a plain `Error` listing the allowed keys). It carries per-environment values: the page chooses them, for example by hostname, and passes them here or as the matching top-level `bootAlloy` option. There is no per-environment file selection; the path is fixed.

- **Host options.** `bundleUrl`, `workerUrl`, `consent`, `consentHold`, `payloadDenylist`, `payloadDenylistOverride`, `cookieGrantNarrowing`, `storageGrantNarrowing`, `minimalXdm`, `reservedPlacements`, `compositeEmit`, `allowEdgeConfigOverrides`, `prehidingTimeoutMs`, `redirectDisplayTimeoutMs`, `renderDecisions` (`index.js:1888`, `2154`, `2284`, `2306-2308`, `2529`, `2861`), `chamberConfig` itself, `onDiagnostic` and `onDecisions` (`index.js:1897`, `2147`, `2264`, `2874`). They may be data or functions and are outside the function rule.
- **Precedence.** For a mirrored key the page is the single source; the file value is accepted only when equal. A different value is a boot error naming the key and both sources (`chamber-config-conflict`). Within the page, the top-level `bootAlloy` option `datastreamId` (and aliases) and `chamberConfig.datastreamId` are two channels: if both are set and differ, boot fails with `chamber-config-conflict` naming both; if only one is set it is used. The same applies to the other mirrored keys.
- **A mirrored key set in the file but unset on the page.** Boot error `airlock bootAlloy: <key> is set in chamber config airlock/chambers/alloy.config.js but not on the page; the host enforces it from the page, set it there` (owner Q1: page data stays the source for these keys; the pin, ceiling and listener are built before the file runs).
- **No `chamberConfigRequired`.** The file is always required (failure mode 1, owner Q3), so there is no opt-in key.
- **Validation.** The existing early typed `bootAlloy` errors stay (D4); the override is validated with the same checks (`index.js:1915-1929`) before the worker starts.
- **Function rule.** The plain-data rule applies to the **Alloy configure options only**: the `webSDKConfig` handed to `initMartech`, the `alloy('configure')` argument in the bridge, and the Alloy keys `bootAlloy` takes. A function among those, when supplied by the site (including `onBeforeEventSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties`, `onBeforeLinkClickSend`), is a hard error thrown before any worker starts (failure mode 4). The library's own internal hook is not site-supplied: `initMartech` installs it with `alloy('configure', {context, onBeforeEventSend: hook})` (`adapters/eds/martech.js:400`, `:226-240`) and it stays on the main thread; the bridge error fires only for a `configure` call made by site code, and 071-82 tests that `initMartech` still boots. Host options are outside the rule.
- **`shouldProcessEvent` is dropped** (owner Q1/Q2): it is `aem-martech`'s option, not a stock Alloy setting (`adapters/eds/martech.js:66`, `:444`; `adapters/eds/martech-datalayer.js:143-196`; ADR-0065 lines 67, 112, 136 on `vendor-adobe`). It is not moved to the file. Passing it is a hard error (failure mode 7). A site gates events before calling the library, or returns `false` from `onBeforeEventSend` in the file.

### 3. Failure modes (b)

All boot-time errors are plain `Error`s that reject `bootAlloy` and leave nothing sent (no pin-less chamber boots). The messages below are the contract; implementation slices test them verbatim (placeholders in angle brackets).

1. **File missing or blocked (fail closed, owner Q3).** The loader's `importScripts` raises a `NetworkError` (404, blocked by CSP, or offline: the worker cannot tell these apart). Boot fails; there is no fall-back and no default. `bootAlloy` rejects with `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js is required but could not be loaded (<NetworkError message>); create it (defineChamberConfig({}) is enough)`. The page-side datastream check runs first, before any worker starts: if the page (`chamberConfig` or the top-level option) gives no datastream id, boot fails loud with `airlock bootAlloy: a datastream id is required: set chamberConfig.datastreamId or datastreamId on the page` (the file alone cannot supply it, owner Q1).
2. **File throws at load** (syntax error, a throw, no or repeated `defineChamberConfig`, a non-object result). The chamber posts `fatal{phase:"config"}` (a new phase; a throw at that point would otherwise report `post-load`, `alloy-chamber.worker.js:597`) and `bootAlloy` rejects: `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js failed to load: <message>`. No fall-back to defaults.
3. **A callback throws at run time.** Stock Alloy owns the outcome: its own error wrapping and promise settling, exactly as on a stock page (a throwing `onBeforeEventSend` rejects the `sendEvent` command with Alloy's wrapped message; `false` resolves `{}`; both recorded, `local-recording-071-65.json` `hook-throws` and `hook-returns-false`). At load the chamber replaces each function in the file's config with a transparent wrapper (same arguments, same `this`, same return value). The wrapper calls the original, and on a throw posts one diagnostic `chamber-config-callback-threw` naming the key (for example `onBeforeEventSend`), then rethrows the original error object unchanged. It does not retry, swallow or wrap the error, so stock's own handling decides the outcome; the wrapper is needed only to attribute the throw to a key. The wrapper preserves `length` and is not visible to Alloy beyond being a function (071-83 proves the recorded `hook-throws` and `hook-returns-false` results are unchanged under it). The chamber stays up. **Hook context (owner Q6, record sha256 `53d2605f352f7d8db3b0d5f4b844b853d278684c4086124c30958ae2c678a8b9`: drop, match stock).** The library's own hook today scaffolds `payload.data.__adobe.analytics` and `.target`, calls the site hook, then deletes the empty objects (`adapters/eds/martech.js:226-245`), and a throwing site hook is caught, diagnosed and the event dropped so `sendEvent` resolves. The chamber does **none** of that around a file hook: it sees no `__adobe` object (an `aem-martech`-style hook that writes `data.__adobe.analytics.x` without creating the object throws a `TypeError`, which rejects `sendEvent` as on a stock page), and it must create the object before writing to it. This is intentional non-parity with `aem-martech`, recorded in the ADR-0065 amendment and carried by the 071-89 migration note.
4. **A function in page config.** `airlock bootAlloy: <path> is a function; callbacks belong in the chamber config file airlock/chambers/alloy.config.js under <key>`, where `<path>` is the page key path (for example `clickCollection.filterClickDetails`) and `<key>` is the matching key in the file. Thrown by `bootAlloy` and by `initMartech`, before the worker starts. Applies to Alloy configure options only (see section 2) and not to host options.
5. **A key the file may not carry** (the blocked list below): `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js key <key> is not accepted: <reason>; <where it goes>`. The blocked keys are: every page-only key (`placements`, `prehidingStyle`, `autoCollectPropositionInteractions`, `environment`), every Airlock host option (the host options list in section 2), and the keys the connector reads itself and strips before `configure` (`minimalXdm`, `decisionScopes`, `personalization`, `alloy`; `connectors/alloy/connector.js:286-301`). A mirrored key is not blocked: it follows failure mode 6.
6. **A conflict** between the page and the file on a mirrored key, or a mirrored key set in the file but not on the page: see section 2 precedence; `chamber-config-conflict` naming the key and both sources.
7. **`shouldProcessEvent` passed** (owner Q2, dropped): `airlock initMartech: shouldProcessEvent was removed; it is aem-martech's option, not an Alloy setting. Gate events before calling the library, or return false from onBeforeEventSend in airlock/chambers/alloy.config.js`. Thrown by `initMartech` (and `bootAlloy` if given it) before the worker starts.

### 4. Which Alloy options the file accepts in v1 (c)

- **Accepted** (handed to stock `configure`; functions through the transparent wrapper of failure mode 3): every file-side option from the table in section 2: `debugEnabled` (owner Q4), `idMigrationEnabled`, the functions `onBeforeEventSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties` (SR-22.3), the deprecated `onBeforeLinkClickSend`, and every other stock option. Stock validates them itself, with stock messages.
- **Mirrored keys, accepted only when equal to the page value** (the identity, routing, consent and main-thread-behaviour keys marked "Mirrored" in section 2; owner Q1). Reason: the host builds pin, ceiling, consent posture and listener behaviour from the page value outside the chamber (`index.js:2342`, `2348`, `1888`). The file never changes them.
- **Blocked, with reason** (failure mode 5; `<where it goes>` is the page `bootAlloy` option or `chamberConfig` key):
  - `placements`, `prehidingStyle`, `autoCollectPropositionInteractions`, `environment`: page-only; the host derives decision scopes and reserves boxes on the main thread (`index.js:1479-1480`, `2380`), applies `prehidingStyle` to the page `document` (`index.js:2305`), does not forward `autoCollectPropositionInteractions` (D2 declined it; E-06.6 stays open), and `environment` selects the override and is passed to a function-form file as `ctx.environment`.
  - Keys the connector consumes itself and strips before `configure`: `minimalXdm`, `decisionScopes`, `personalization`, `alloy` (`connectors/alloy/connector.js:286-301`). The host supplies them, so a file value would be dropped or fight the host value.
  - Every Airlock host option (`bundleUrl`, `workerUrl`, `consent`, ..., `onDiagnostic`, `onDecisions`, `chamberConfig`): never forwarded to Alloy.
  - `streamingMedia.getPlayerDetails` and the media tracker: need page or player state the chamber does not have. Stay data-out: not accepted. A site that needs media tracking calls it on the page and sends the result as data.
  - `subscribeRulesetItems`: a command, not a config option; its callback is mediated as data (`connectors/alloy/connector.js:389`, ADR-0063 `POINTERS`). Not accepted in the file.
  - `__alloyNS` and instance-name options: no page global exists (ADR-0065 point 3).
- **Dropped, not blocked**: `shouldProcessEvent` (failure mode 7), and the library's `__adobe` scaffolding around the hook (failure mode 3).
- **The file never grants anything**: it adds no DOM, storage or global access to the chamber and no capability. Its top level runs under confinement with `importScripts` revoked, by the load order in section 1. Confinement is not total: the constructors are stubbed, `fetch` is the mediated shim, and dynamic `import()` stays reachable (a disclosed residual, `core/egress-confinement.js:47-52`), so a file could still `import()` a same-origin script; 071-81 probes it and records the result rather than claiming "no network".

### 5. CSP and Trusted Types (d)

- Script: the file is a same-origin script loaded by a worker `importScripts`, like the bundle. Sites already allowing same-origin worker scripts need no new `script-src` or `worker-src` entry for it. A site that allows a specific bundle path only (path-restricted source) must add `/airlock/chambers/`.
- Trusted Types: the chamber reuses the `airlock-alloy` policy to wrap the file URL (`alloy-chamber.worker.js:121-133`); no second policy name, so a restrictive `trusted-types <names>` directive that already lists `airlock-alloy` (ADR-0016 kill criterion, `adr-0016-alloy-stock-bundle-site-supplied.md:125`) needs no change. A site that blocks the policy fails to load the bundle first (the same policy wraps it, `:121-133`); if only the file were blocked, it fails as failure mode 2 (a load failure), not mode 1.
- `connect-src` is unchanged: no new origin.
- Per-environment guidance: one file per site, identical in every environment; environment differences are page data (`chamberConfig`, `environment`). A function that must differ per environment branches on `ctx.environment` (function-form file) and never on `location` or hostname, which the chamber does not see reliably.
- Callbacks run in the chamber: no `document`, `window` globals or element references. Click details are a plain data copy.

### 6. Side-of-split table for D1 to D4 (e)

| Setting (owner-approved behaviour) | Side | Notes |
|---|---|---|
| D1 `debugEnabled` | **File** (owner Q4); the file value reaches Alloy's `configure` | Alloy-only, so by the rule it is file-side. It is not a page key and not mirrored. |
| D1 scrubbed debug log copied to the page console | Host (main thread) | The chamber posts its debug messages only when debug is on; the **main thread** scrubs them before the console (the chamber is the untrusted side). No separate page switch. |
| D1 `setDebug` (sixth host command) | Host command (page call), the only host command for debug | Allowlist grows from five to six (`host-commands.js:6`); runs in the chamber. Rows SR-02.1, SR-02.2, E-19.2. |
| D2 `defaultConsent` `"out"`; bad values rejected like stock; `"in"` refused | Page (data, mirrored) | Seal posture; the host enforces it. **Owner Q5:** a page `"out"` holds until the consent manager actually grants; the worker never resets it to `"pending"`. Today the chamber merges `bootConsent.defaultConsent` over the config (`alloy-chamber.worker.js:547-551`, `connectors/alloy/consent.js:149-155`), and a pending vector would replace `"out"`; 071-86 changes the merge so a page `"out"` wins over a derived `"pending"` and is lifted only by the grant. |
| D2 `autoCollectPropositionInteractions` | Page-only, not forwarded | E-06.6 stays open (declined). |
| D3 `edgeBasePath` | Page (data, mirrored) | Feeds the egress allowlist. |
| D3 config-level `edgeConfigOverrides` | Page (data, mirrored) | Host-vetted under ADR-0071 `allowEdgeConfigOverrides`. |
| `onBeforeEventSend`, `filterClickDetails`, `filterClickProperties`, `onBeforeLinkClickSend` | Chamber file | Page value is a hard error. |
| `datastreamId`, `orgId`, `edgeDomain` | Page (data, mirrored) | Host pin and ceiling. |

**D4 still holds** (and is unchanged by the Q1 to Q6 answers). `bootAlloy`'s early typed errors stay (E-06.1, E-06.3, E-06.4, E-06.9, E-05 are documented intentional non-parity), because every page-data key is still validated early on the main thread, and the `edgeDomain` check still feeds the allowlist (`index.js:2348`). One narrowing: the callback-type part of E-06.3 no longer applies to the page (a function there is now a hard error with a pointer); values in the chamber file are validated by stock Alloy itself, with stock messages. The five rows' status does not change in this slice.

### 7. ADR-0065 amendment (f)

ADR-0065 gains an "Amended by ADR-0074" note, its decision is not rewritten. Amended text: "Point 4 (the hook runs on the main thread) and the 069-03 `hook-threw` amendment no longer apply to a site-authored `onBeforeEventSend`: passing it in page config (`initMartech(webSDKConfig)`, `bootAlloy` options or `alloy('configure')` in the bridge) is a hard error pointing to `airlock/chambers/alloy.config.js`. Stock Alloy runs the hook in the chamber with stock error semantics. Two `aem-martech` behaviours are removed as intentional non-parity with `aem-martech` (owner Q2 and Q6): the `shouldProcessEvent` option (`adapters/eds/martech.js:66`, `:444`), which is `aem-martech`'s and not a stock Alloy option, becomes a hard error that names its removal (failure mode 7); and the chamber does not scaffold or clear the empty `data.__adobe.analytics` and `.target` objects around the file hook, so a hook creates the object before writing to it. The library's own internal hook (the `onBeforeEventSend` the library installs for itself, which is not site code) stays on the main thread. Every other ADR-0065 point stands." The 071-89 migration guide carries both removals and the "create the object first" note.

- **ADR-0063.** Same refuse-with-pointer style (`refusalMessage`). The five-command allowlist is unchanged, except D1's `setDebug` (a separate ADR-0063 entry added in its slice, with its own comparison).
- **ADR-0071.** Unchanged. Its host-only opt-in now also governs the configuration-level `edgeConfigOverrides` (D3), carried only from page data (owner Q1).
- **ADR-0011/0062.** Config integrity stands: the pin is built from page data on the main thread. Stock-default parity stands: the file's functions run in stock Alloy as stock runs them.

## Implementation slice plan (g)

Every slice is test first. Parity rows use recorded stock evidence under ADR-0039 and the ADR-0073 rules (a replay or sink arm against a recorded stock capture, with the guarded offline run and 0 outbound); a row moves only on its own review. The saved 071-75 work (local branch `071-75-retry-slice` at `2529eb02ae2993c1f69d710e710fdf75a3cdb769`: fixture `test/fixtures/adobe-capture/local-recording-071-75.json`, recorder scenarios in `rig/adobe-local-recording.mjs`, `test/adobe-071-75-row-replays.test.js`, and its WIP notes with the per-row evidence and the SR-23.4 finding) is **not merged**. Slices 071-83 and 071-84 re-create the tests chamber-side and copy the fixture and scenarios they need, rebuilt from the recorder with its provenance (the WIP notes say to re-record if the recorder changes).

| Slice | Content | Rows | Evidence needed |
|---|---|---|---|
| 071-81 (unblocked; fail-closed per Q3) | Loader and `defineChamberConfig`; load order bundle, private `importScripts` reference, revoke `self.importScripts`, confinement, file, configure; cached TT policy; own `config` phase; failure modes 1 (fail closed, no opt-out key), 2, 3, 5 and 6; CSP/TT test in a real Chromium with `require-trusted-types-for 'script'` and no `allow-duplicates` | none (foundation) | Contract tests of each exact error; a test where a config file that captures `XMLHttpRequest` at top level gets the throwing stub; a test where a file reading `self.importScripts` at top level gets `undefined`; a dynamic `import()` probe from the file's top level (result recorded, residual named); a test that `initMartech`'s own configure hook is unaffected; a second-load test under a restrictive `trusted-types` directive without `allow-duplicates`; the existing TT-policy rig. No parity claim. |
| 071-82 (depends on 071-81, the loader and the `config` phase it validates against) | Page data-only `chamberConfig` override and precedence; hard error for a site-supplied function in the Alloy configure options (failure mode 4) in `bootAlloy`, `initMartech` and a site call to the bridge `configure`, with the library's own `configure` call at `martech.js:400` exempt; ADR-0065 hook move; removal of `shouldProcessEvent` with the failure mode 7 error, and of the `__adobe` scaffold and clear-down around the site hook (the library hook keeps only its own data-layer merge); migrate the existing page-hook tests | none (migration; E-06.3 callback-type note) | Tests of keys, precedence and error text; a test that passing `shouldProcessEvent` gives the exact failure mode 7 error; a test that `initMartech` still boots and its internal hook runs on the main thread; existing hook tests rewritten, not deleted. |
| 071-83 (depends on 071-81 loader and 071-82 hard error and hook move) | `onBeforeEventSend` in the chamber file | E-15, E-16, SR-21.1, SR-21.2, SR-21.3, SR-21.4 | Reuses the 071-75 stock evidence: `local-recording-071-65.json` `hook-throws` and `hook-returns-false`; the 071-75 fixture scenarios `hook-mutates-xdm-data`, `hook-reassigns-xdm-data`, `hook-empties-xdm`, `hook-returns-true/undefined/zero`. The WIP notes flag the reassign and emptied-xdm divergence (Airlock re-adds the collected context); running the hook inside Alloy should remove it, to be proven here, otherwise the rows stay `open \| partial`. Hook calls counted chamber-side. Q6 test: a file hook that writes `data.__adobe.analytics.*` through `initMartech` without creating the object throws a `TypeError` that rejects `sendEvent` as stock does (recorded with the stock arm), and a hook that creates the object first succeeds. |
| 071-84 (depends on 071-81 loader and 071-82 hard error and page override) | Link filters from the chamber file: the main thread captures and sends a plain data copy of the click details; the chamber runs the filter before building the event. | SR-22.1, SR-22.2, SR-22.3, SR-23.1, SR-23.2, SR-23.3, SR-23.4 | Reuses the 071-75 fixture scenarios `modern-filter-*`, `legacy-filter-*`, `grouping-internal-*` (SR-23.4 precedence already matched stock: no owner decision needed). SR-22.3 (`filterClickProperties`) has no 071-75 scenario: a new stock recording first. The click-details copy shape is fixed from the stock `modern-filter-keeps` keys, with `clickedElement` replaced by plain data (documented divergence). |
| 071-85 (unblocked) | D1: `debugEnabled` in the chamber file, scrubbed debug log, `setDebug` as the only host command for it | SR-02.1, SR-02.2, E-19.2 | Stock recording of `getLibraryInfo` with debug and the pending-consent warning; ADR-0063 entry and comparison for `setDebug`. |
| 071-86 (unblocked) | D2: `defaultConsent` `"out"` holds until the consent manager grants (never reset to `"pending"`); bad values rejected; `"in"` refused | E-18, E-19.3 | A stock recording of the declined path, served only by the ADR-0073 sink; seal tests. E-06.6 stays open. |
| 071-87 (unblocked) | D3: `edgeBasePath` and configuration-level `edgeConfigOverrides` | SR-25.2, SR-35.3 | Stock capture with a base path and with config overrides; ADR-0071 vetting tests (default drop, allow list). |
| 071-88 | D4: documentation of the intentional non-parity (unblocked, docs only) | E-06.1, E-06.3, E-06.4, E-06.9, E-05 (non-parity text) | Docs only. |
| 071-89 (depends on 071-82) | Migration guide (callbacks move to the file) and the E-06.3 callback-type narrowing | E-06.3 (callback-type note) | Docs only; written after 071-82 fixes the page-side error text and keys; carries the `shouldProcessEvent` removal and the Q6 note (create `data.__adobe.analytics` in the hook before writing to it). |

Counts: the 12 folded retry rows (E-15, E-16, SR-21.1 to SR-21.4, SR-22.1, SR-22.2, SR-23.1 to SR-23.4) sit in 071-83 and 071-84, with SR-22.3, D1 (3 rows), D2 (2), D3 (2) and D4 (5, documented). Row status changes happen only in those slices.

## Consequences

**Becomes easier:** one place per chamber for vendor behaviour; callbacks cannot slow the main thread; stock Alloy's synchronous callback contract is kept, which is expected to close the 064-31 AC3 hook-context question for site hooks (proven in 071-83, not claimed here).

**Becomes harder:** migration for sites with callbacks (including every site now needing a config file, and `shouldProcessEvent` and `__adobe` users); one more boot request (cached); the file is a new trusted-code surface (same trust as the stock bundle: site-authored, same origin, loaded under confinement, with `importScripts` already revoked).

**Residual risks:** a transient load failure fails boot (fail closed, owner Q3), which is loud but takes the chamber down until the file loads; callbacks that expect the DOM will break (the failure is stock's own).

## Assumptions

- `importScripts` raises a `NetworkError` on a failed fetch, distinguishable from a script error. To prove in 071-81.
- Stock Alloy accepts the merged config object as given.

## Kill criteria

- A stock callback proves to need the DOM or an element reference to behave as stock for a recorded row.
- The Trusted Types or CSP check in 071-81 shows the file cannot load under a restrictive policy that the bundle loads under.
- 071-83 and 071-84 cannot match recorded stock results for the hook and filter rows for a reason other than the documented click-details divergence.

## Owner answers

Recorded from `owner-decision-07180-q1-q5.md` (sha256 `200671262336c961a23bc9fc2a4154b036e4a5a408cdc7298dd3e2fe1370e6e7`) and `owner-decision-07180-q6.md` (sha256 `53d2605f352f7d8db3b0d5f4b844b853d278684c4086124c30958ae2c678a8b9`). None is open; the ADR goes to Accepted at its stamp once the independent review passes.

1. **Host-vetted keys stay page data (owner Q1: yes).** `datastreamId`, `orgId`, `edgeDomain`, `edgeBasePath`, `defaultConsent` and config-level `edgeConfigOverrides` stay page data; the file may repeat them only with equal values and a different value is a boot error. The owner also asked for a clean, principled split: section 2 states one rule and derives each key's side from it. A datastream id only in the file does not boot, because the host pins from page data before the worker starts (`adapters/eds/index.js:2342`, ADR-0011).
2. **`shouldProcessEvent` is dropped (owner Q1/Q2).** It is `aem-martech`'s option, not stock Alloy's. Not moved to the file; a page hard error names the removal; ADR-0065 amendment (section 7).
3. **Missing or blocked file fails boot (owner Q3: fail).** Failure mode 1; no opt-out key.
4. **`debugEnabled` lives in the chamber file (owner Q4: yes).** `setDebug` is the only host command for it; debug output is scrubbed on the main thread.
5. **A page `defaultConsent` `"out"` holds (owner Q5: out-holds).** It holds until the consent manager grants; the worker never resets it to `"pending"`.
6. **No `__adobe` scaffolding around the file hook (owner Q6=B).** Intentional non-parity with `aem-martech`, recorded in the ADR-0065 amendment and the 071-89 migration note.

## Remaining design item (not an owner question)

**Click filters and grouping order.** The main-thread transient grouping memory (071-08, `adapters/eds/link-click.js`) must decide whether it saves a link before or after the chamber's filter runs; stock filters first. 071-84 settles it from the recorded `grouping-internal-*` scenarios, not by guess.

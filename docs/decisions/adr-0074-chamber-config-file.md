---
status: Proposed
dependencies: [ADR-0011, ADR-0016, ADR-0039, ADR-0061, ADR-0062, ADR-0063, ADR-0065, ADR-0071, ADR-0073]
last_verified: 2026-12-14
frame_review: false
---

# ADR-0074: One chamber config file per chamber holds the vendor's functions and settings

## Status

Proposed (2026-12-14). The coordinator flips it to Accepted at stamp, after an independent Opus review. Design only: no code changes in slice 071-80.

Owner decision (record `owner-decision-chamber-config.md`, sha256 `d761f830602f4e0d5a87f1ddefd543d05beacd42e6d6ff2fbacbdd6a63d7eefe`, brainstorm outcome 2026-12-14): each chamber loads `airlock/chambers/<name>.config.js` (`defineChamberConfig({...})`) at boot through the Trusted-Types-policied loader, before the `importScripts` revocation; the page cannot redirect the path; the file holds all Alloy settings, functions included, handed to stock Alloy directly; page config is plain data only plus a small data-only per-environment override; a function in page config is a hard error naming the chamber config file and the key.

User-directed scope (from the parent coordinator): "First an ADR slice that settles the file's open items (the page data-only override keys, the failure modes, which v1 options it accepts, CSP and Trusted Types), then implementation slices. SR-22.3 (filterClickProperties) now lands in the chamber file." And: "Check D1-D3 against the new split before they start ... keep the approved behavior but put each setting on the right side of the split."

It does three things to earlier decisions:
- **Supersedes** the queued D5 rule (`owner-decision-d5-callback-rule.md`: "page functions never enter the sandbox; each runs on the page before the event crosses, or receives results as data"). That rule was never implemented. Kept: no page-passed function ever crosses the airlock. Replaced: the "runs on the page" branch.
- **Amends ADR-0065** (see "ADR-0065 amendment" below): the page-side `onBeforeEventSend` (decision point 4 and the 069-03 `hook-threw` amendment) becomes a hard error.
- **Keeps** the approved D1, D2, D3 and D4 behaviour, placing each setting on a side (table below).

## Plain-language summary

**What changes.** A site that needs Alloy callbacks (`onBeforeEventSend`, link-click filters) writes them in one file, `airlock/chambers/alloy.config.js`. The Alloy chamber (the sandbox that runs stock Alloy) loads that file while it boots and passes the functions to stock Alloy as they are. The Alloy settings the page passes at boot stay plain data. If a page passes a function as an Alloy setting, boot fails with an error that names the file and the key. Airlock's own host options (such as `onDiagnostic` and `onDecisions`) are not Alloy settings and may still be functions; `shouldProcessEvent` is an open question (2).

**Why.** Callbacks written by non-experts are a main-thread performance risk. Running them behind the airlock keeps the main thread to "capture and enqueue", and gives each chamber one place to configure.

**Main tradeoff.** `aem-martech` is no longer a pure import swap: sites with callbacks move them into the chamber file, and the callbacks see no DOM (a link filter gets a plain copy of the click details, not the clicked element). Boot adds one cached request, made off the main thread, before Alloy's first send.

**Five things the owner should confirm** (open questions 1 to 5): that settings the host itself enforces (the datastream pin, the edge domain and base path, consent posture, config-level overrides) stay page-side data, because the host cannot run the file to read them (1); what happens to `shouldProcessEvent` (2); whether a missing file fails closed by default (3); whether `debugEnabled` may live in the file (4); and how `defaultConsent` `"out"` combines with a pending CMP (5).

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
- The merged config (below) is what `configure` receives.
- Cache: a normal HTTP-cached GET; the file is not versioned by Airlock. Deploy it like any script.

### 2. Page side: plain data only

The page passes plain data to `bootAlloy` (and, in the library, `initMartech`). The plain-data rule applies to the **Alloy configure options only**: the `webSDKConfig` handed to `initMartech`, the `alloy('configure')` argument in the bridge, and the Alloy keys `bootAlloy` takes. A function among those, when supplied by the site (including `onBeforeEventSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties`, `onBeforeLinkClickSend`) is a hard error, thrown before any worker starts (failure mode 4). The library's own internal hook is not site-supplied: `initMartech` installs it with `alloy('configure', {context, onBeforeEventSend: hook})` (`adapters/eds/martech.js:400`, `:226-240`) and it stays on the main thread. The bridge error therefore fires only for a `configure` call made by site code, and the library's own call is exempt; 071-82 tests that `initMartech` still boots. Airlock host options are outside the rule (the fourth key set below): they include host callbacks, and the page keeps passing them. The site option `shouldProcessEvent` (`adapters/eds/martech.js:66`, `:444`) is **excluded from this rule and from every set** pending open question 2.

**Data-only override (a).** One optional boot key `chamberConfig`, a plain object, with exactly these allowed keys (anything else rejects with a plain `Error` listing the allowed keys):

| Key | Type | Why it can be set from the page |
|---|---|---|
| `datastreamId` (aliases `edgeConfigId`, `datastream`) | string | The host builds the config-integrity pin from it (`index.js:2342`). Per-environment value. |
| `orgId` | string | Per-environment value. |
| `edgeDomain`, `edgeBasePath` | string | Feed the egress ceiling (`index.js:2348`); host-vetted. |
| `edgeConfigOverrides` | object | Configuration-level overrides, vetted by the host under ADR-0071's `allowEdgeConfigOverrides` rule. |
| `defaultConsent` | `"out"` or `"pending"` | Seal posture (D2); `"in"` and anything else is refused. |
| `debugEnabled` | boolean | D1 (host gates the scrubbed log). **OPEN (question 4):** page-side as drafted. |
| `thirdPartyCookiesEnabled`, `clickCollectionEnabled`, `downloadLinkQualifier`, `context` | as stock | The main thread reads them (listener, stock-context collection, `index.js:1888-1929`, `link-click.js:129`). |
| `clickCollection` data flags: `internalLinkEnabled`, `externalLinkEnabled`, `downloadLinkEnabled`, `eventGroupingEnabled`, `sessionStorageEnabled` | boolean | The main-thread listener and grouping memory read them (`adapters/eds/index.js:2315`, `2873`; `adapters/eds/link-click.js:128-130`). The two filter functions are not data and are file-only. |
| `placements` | array of `{ scope, ... }` data | The host derives decision scopes and reserves boxes from it on the main thread (`adapters/eds/index.js:1479-1480`, `2380`). |
| `environment` | string | Passed to a function-form chamber file as `ctx.environment`. |

- **Four exact key sets.** Every key `bootAlloy` reads (`adapters/eds/index.js:1888-2861`: the destructure at `:1888` plus `opts.*` reads) falls in exactly one:
  1. **Page-only** (**OPEN (question 1):** page-side as drafted; the file may not carry it; a file key here is failure mode 5): `defaultConsent`, configuration-level `edgeConfigOverrides`, `placements`, `environment`, `autoCollectPropositionInteractions` (not forwarded), and `prehidingStyle` (applied to the page `document` on the main thread, `index.js:2305`; a function-free string).
  2. **Enforced-equal** (**OPEN (question 1):** page-side as drafted; the host reads the page value; the file may repeat it, and a different value is a boot error naming the key and both sources, `chamber-config-conflict`; an absent file value takes the page value): `datastreamId` and its aliases, `orgId`, `edgeDomain`, `edgeBasePath`, `debugEnabled` (OPEN, question 4: this placement is provisional), `thirdPartyCookiesEnabled`, `clickCollectionEnabled`, `downloadLinkQualifier`, `context`, and the five `clickCollection` data flags. The remaining `opts.*` reads (`onBeforeEventSend`, `onBeforeLinkClickSend`, `clickCollection.filter*`) are file-only functions (set 3).
  3. **File-only** (the page may not carry it): every other Alloy configure option, including all functions. A page value is a hard error if a function (failure mode 4), and for data a boot error `airlock bootAlloy: <key> is chamber-file-only; set it in airlock/chambers/alloy.config.js`.
  4. **Airlock host options** (outside the split: page-only, may be functions or data, never forwarded to Alloy; `adapters/eds/index.js:1888`): `bundleUrl`, `workerUrl`, `consent`, `consentHold`, `payloadDenylist`, `payloadDenylistOverride`, `cookieGrantNarrowing`, `storageGrantNarrowing`, `minimalXdm`, `reservedPlacements`, `compositeEmit`, `allowEdgeConfigOverrides`, `prehidingTimeoutMs`, `redirectDisplayTimeoutMs`, `renderDecisions` (main-thread rendering and redirect behaviour: `index.js:2154`, `2284`, `2306-2308`, `2529`, `2861`), the boot key `chamberConfigRequired` and `chamberConfig` itself, `onDiagnostic` and `onDecisions` (host callbacks: `index.js:1897`, `2147`, `2264`, `2874`). Not subject to the function rule. `shouldProcessEvent` is not in any set (question 2).
- **Precedence.** Page data is the single source for sets 1 and 2 (**OPEN (question 1):** page-side as drafted); the file is the single source for set 3, set 4 is page-only and never reaches the file, so no key has two competing sources. Within the page there are two channels for the datastream id: the top-level `bootAlloy` option `datastreamId` (and aliases) and `chamberConfig.datastreamId`. If both are set and differ, boot fails with `chamber-config-conflict` naming both; if only one is set it is used; the override is meant for per-environment values, the top-level option for a fixed one.
- **Boot key `chamberConfigRequired`** (boolean, page side): when `true`, a missing file is a boot error (failure mode 1). **Its default is OPEN (question 3)**: `false` as drafted, `true` as the reviewer recommends. Recommended `true` for sites that use callbacks either way.
- **Validation.** The existing early typed `bootAlloy` errors stay (D4); the override is validated with the same checks (`index.js:1915-1929`) before the worker starts.
- **Per-environment values.** The page chooses them, for example by hostname, and passes them through `chamberConfig`. There is no per-environment file selection: the path is fixed.

### 3. Failure modes (b)

All boot-time errors are plain `Error`s that reject `bootAlloy` and leave nothing sent (no pin-less chamber boots). The messages below are the contract; implementation slices test them verbatim (placeholders in angle brackets).

1. **File missing.** The loader's `importScripts` raises a `NetworkError` (404, blocked or offline: the worker cannot tell these apart). **OPEN default (question 3):** as drafted, the chamber boots without the file and posts an `info` diagnostic `chamber-config-missing`; the reviewer's recommendation is the opposite, fail closed by default (a missing file is a boot error unless the site opts out), because a silent miss sends events unfiltered. If the page (`chamberConfig` or the top-level option) gives no datastream id, boot fails loud: `airlock bootAlloy: a datastream id is required: set chamberConfig.datastreamId or datastreamId on the page; chamber config airlock/chambers/alloy.config.js was not found` (v1 page-only; whether the file alone may supply it is open question 1). With `chamberConfigRequired: true`: `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js is required but could not be loaded (<NetworkError message>)`.
2. **File throws at load** (syntax error, a throw, no or repeated `defineChamberConfig`, a non-object result). The chamber posts `fatal{phase:"config"}` (a new phase; a throw at that point would otherwise report `post-load`, `alloy-chamber.worker.js:597`) and `bootAlloy` rejects: `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js failed to load: <message>`. No fall-back to defaults.
3. **A callback throws at run time.** Stock Alloy owns the outcome: its own error wrapping and promise settling, exactly as on a stock page (a throwing `onBeforeEventSend` rejects the `sendEvent` command with Alloy's wrapped message; `false` resolves `{}`; both recorded, `local-recording-071-65.json` `hook-throws` and `hook-returns-false`). At load the chamber replaces each function in the file's config with a transparent wrapper (same arguments, same `this`, same return value). The wrapper calls the original, and on a throw posts one diagnostic `chamber-config-callback-threw` naming the key (for example `onBeforeEventSend`), then rethrows the original error object unchanged. It does not retry, swallow or wrap the error, so stock's own handling decides the outcome; the wrapper is needed only to attribute the throw to a key. The wrapper preserves `length` and is not visible to Alloy beyond being a function (071-83 proves the recorded `hook-throws` and `hook-returns-false` results are unchanged under it). The chamber stays up.
4. **A function in page config.** `airlock bootAlloy: <path> is a function; callbacks belong in the chamber config file airlock/chambers/alloy.config.js under <key>`, where `<path>` is the page key path (for example `clickCollection.filterClickDetails`) and `<key>` is the matching key in the file. Thrown by `bootAlloy` and by `initMartech`, before the worker starts. Applies to Alloy configure options only (see section 2), never to host options or `shouldProcessEvent`.
5. **A key the file may not carry** (the blocked list below): `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js key <key> is not accepted: <reason>; <where it goes>`.
6. **A conflict** between page override and file on a host-enforced key: see precedence.

### 4. Which Alloy options the file accepts in v1 (c)

- **Accepted** (handed to stock `configure`; functions through the transparent wrapper of failure mode 3): every other stock Alloy `configure` option, including the functions `onBeforeEventSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties` (SR-22.3), the deprecated `onBeforeLinkClickSend`, `idMigrationEnabled` and the data-valued options (set 3). Set-1 keys are not accepted here (see Blocked). Stock validates them itself, with stock messages.
- **Host-enforced keys (set 2), accepted only when equal to the page value** (or absent, the page value is then merged in; **OPEN (question 1):** page-side as drafted): the keys in the override table above. Reason: the host builds pin, ceiling, consent posture and listener behaviour from them outside the chamber (`index.js:2342`, `2348`, `1888`).
- **Blocked, with reason:**
  - `defaultConsent`: seal posture; page data only, `"out"` and `"pending"`, never `"in"`.
  - `edgeConfigOverrides` (configuration-level): would bypass the ADR-0071 host vetting; page override only.
  - `autoCollectPropositionInteractions`: D2 declined it; E-06.6 stays open.
  - `prehidingStyle`: the host applies it to the page `document` on the main thread (`index.js:2305`), which the chamber cannot touch; page option, passed to `bootAlloy`.
  - `placements`: the host derives decision scopes and reserves boxes on the main thread (`index.js:1479-1480`, `2380`); page `chamberConfig.placements` or `bootAlloy` option.
  - `environment`: selects the page override and is passed to a function-form file as `ctx.environment`; a file key of that name is not accepted, the page `chamberConfig.environment` sets it.
  - `streamingMedia.getPlayerDetails` and the media tracker: need page or player state the chamber does not have. Stay data-out: not accepted. A site that needs media tracking calls it on the page and sends the result as data.
  - `subscribeRulesetItems`: a command, not a config option; its callback is mediated as data (`connectors/alloy/connector.js:389`, ADR-0063 `POINTERS`). Not accepted in the file.
  - `edgeConfigId`, `datastream` aliases, `alloy`, `__alloyNS`, instance-name options: no page global exists (ADR-0065 point 3).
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
| D1 `debugEnabled`: forwarded to the chamber | Page (data, override allowed); **OPEN, question 4** | Host forwards it into the chamber config; the file may repeat an equal value. |
| D1 scrubbed debug log copied to the page console | Page / host | The chamber posts its debug messages; the **main thread** scrubs data before the console (the chamber is the untrusted side). |
| D1 `setDebug` (sixth host command) | Host command (page call) | Allowlist grows from five to six (`host-commands.js:6`); runs in the chamber. Rows SR-02.1, SR-02.2, E-19.2. |
| D2 `defaultConsent` `"out"`; bad values rejected like stock; `"in"` refused | Page (data) | Seal posture; host-enforced. Not allowed in the file. |
| D2 `autoCollectPropositionInteractions` | Not forwarded | E-06.6 stays open (declined). |
| D3 `edgeBasePath` | Page (data) | Feeds the egress allowlist; the file may repeat an equal value. |
| D3 config-level `edgeConfigOverrides` | Page (data) | Host-vetted under ADR-0071 `allowEdgeConfigOverrides`; not allowed in the file. |
| `onBeforeEventSend`, `filterClickDetails`, `filterClickProperties`, `onBeforeLinkClickSend` | Chamber file | Page value is a hard error. |
| `datastreamId`, `orgId`, `edgeDomain` | Page (data) | Host pin and ceiling; the file may repeat an equal value. |

**D4 still holds.** `bootAlloy`'s early typed errors stay (E-06.1, E-06.3, E-06.4, E-06.9, E-05 are documented intentional non-parity), because every page-data key is still validated early on the main thread, and the `edgeDomain` check still feeds the allowlist (`index.js:2348`). One narrowing: the callback-type part of E-06.3 no longer applies to the page (a function there is now a hard error with a pointer); values in the chamber file are validated by stock Alloy itself, with stock messages. The five rows' status does not change in this slice.

### 7. ADR-0065 amendment (f)

ADR-0065 gains an "Amended by ADR-0074" note, its decision is not rewritten. Amended text: "Point 4 (the hook runs on the main thread) and the 069-03 `hook-threw` amendment no longer apply to a site-authored `onBeforeEventSend`: passing it in page config (`initMartech(webSDKConfig)`, `bootAlloy` options or `alloy('configure')` in the bridge) is a hard error pointing to `airlock/chambers/alloy.config.js`. Stock Alloy runs the hook in the chamber with stock error semantics. The library's own internal hook (the `onBeforeEventSend` the library installs for itself, which is not site code) is separate from the site's `shouldProcessEvent` option (`adapters/eds/martech.js:66`, `:444`), a page function that gates events before enqueue. `shouldProcessEvent` is **OPEN** (open question 2): this amendment neither keeps nor moves it. Every other ADR-0065 point stands."

- **ADR-0063.** Same refuse-with-pointer style (`refusalMessage`). The five-command allowlist is unchanged, except D1's `setDebug` (a separate ADR-0063 entry added in its slice, with its own comparison).
- **ADR-0071.** Unchanged. Its host-only opt-in now also governs the configuration-level `edgeConfigOverrides` (D3), carried only from page data.
- **ADR-0011/0062.** Config integrity stands: the pin is built from page data on the main thread. Stock-default parity stands: the file's functions run in stock Alloy as stock runs them.

## Implementation slice plan (g)

Every slice is test first. Parity rows use recorded stock evidence under ADR-0039 and the ADR-0073 rules (a replay or sink arm against a recorded stock capture, with the guarded offline run and 0 outbound); a row moves only on its own review. The saved 071-75 work (local branch `071-75-retry-slice` at `2529eb02ae2993c1f69d710e710fdf75a3cdb769`: fixture `test/fixtures/adobe-capture/local-recording-071-75.json`, recorder scenarios in `rig/adobe-local-recording.mjs`, `test/adobe-071-75-row-replays.test.js`, and its WIP notes with the per-row evidence and the SR-23.4 finding) is **not merged**. Slices 071-83 and 071-84 re-create the tests chamber-side and copy the fixture and scenarios they need, rebuilt from the recorder with its provenance (the WIP notes say to re-record if the recorder changes).

| Slice | Content | Rows | Evidence needed |
|---|---|---|---|
| 071-81 (blocked on Q1, Q3) | Loader and `defineChamberConfig`; load order bundle, private `importScripts` reference, revoke `self.importScripts`, confinement, file, configure; cached TT policy; own `config` phase; failure modes 1, 2, 3, 5 and 6; CSP/TT test in a real Chromium with `require-trusted-types-for 'script'` and no `allow-duplicates` | none (foundation) | Contract tests of each exact error; a test where a config file that captures `XMLHttpRequest` at top level gets the throwing stub; a test where a file reading `self.importScripts` at top level gets `undefined`; a dynamic `import()` probe from the file's top level (result recorded, residual named); a test that `initMartech`'s own configure hook is unaffected; a second-load test under a restrictive `trusted-types` directive without `allow-duplicates`; the existing TT-policy rig. No parity claim. |
| 071-82 (blocked on Q1; depends on 071-81, the loader and the `config` phase it validates against) | Page data-only `chamberConfig` override and precedence; hard error for a site-supplied function in the Alloy configure options (failure mode 4) in `bootAlloy`, `initMartech` and a site call to the bridge `configure`, with the library's own `configure` call at `martech.js:400` exempt; ADR-0065 hook move; migrate the existing page-hook tests | none (migration; E-06.3 callback-type note) | Tests of keys, precedence and error text; a test that `initMartech` still boots and its internal hook runs on the main thread; existing hook tests rewritten, not deleted. |
| 071-83 (transitively blocked: needs 071-81 loader and 071-82 hard error and hook move, so Q1 and Q3) | `onBeforeEventSend` in the chamber file | E-15, E-16, SR-21.1, SR-21.2, SR-21.3, SR-21.4 | Reuses the 071-75 stock evidence: `local-recording-071-65.json` `hook-throws` and `hook-returns-false`; the 071-75 fixture scenarios `hook-mutates-xdm-data`, `hook-reassigns-xdm-data`, `hook-empties-xdm`, `hook-returns-true/undefined/zero`. The WIP notes flag the reassign and emptied-xdm divergence (Airlock re-adds the collected context); running the hook inside Alloy should remove it, to be proven here, otherwise the rows stay `open \| partial`. Hook calls counted chamber-side. |
| 071-84 (transitively blocked: needs 071-81 loader and 071-82 hard error and page override, so Q1 and Q3) | Link filters from the chamber file: the main thread captures and sends a plain data copy of the click details; the chamber runs the filter before building the event. | SR-22.1, SR-22.2, SR-22.3, SR-23.1, SR-23.2, SR-23.3, SR-23.4 | Reuses the 071-75 fixture scenarios `modern-filter-*`, `legacy-filter-*`, `grouping-internal-*` (SR-23.4 precedence already matched stock: no owner decision needed). SR-22.3 (`filterClickProperties`) has no 071-75 scenario: a new stock recording first. The click-details copy shape is fixed from the stock `modern-filter-keeps` keys, with `clickedElement` replaced by plain data (documented divergence). |
| 071-85 (blocked on Q4) | D1: `debugEnabled`, scrubbed debug log, `setDebug` | SR-02.1, SR-02.2, E-19.2 | Stock recording of `getLibraryInfo` with debug and the pending-consent warning; ADR-0063 entry and comparison for `setDebug`. |
| 071-86 (blocked on Q5) | D2: `defaultConsent` `"out"` and bad values; `"in"` refused | E-18, E-19.3 | A stock recording of the declined path, served only by the ADR-0073 sink; seal tests. E-06.6 stays open. |
| 071-87 (blocked on Q1) | D3: `edgeBasePath` and configuration-level `edgeConfigOverrides` | SR-25.2, SR-35.3 | Stock capture with a base path and with config overrides; ADR-0071 vetting tests (default drop, allow list). |
| 071-88 | D4: documentation of the intentional non-parity (unblocked, docs only) | E-06.1, E-06.3, E-06.4, E-06.9, E-05 (non-parity text) | Docs only. |
| 071-89 (depends on 071-82) | Migration guide (callbacks move to the file) and the E-06.3 callback-type narrowing | E-06.3 (callback-type note) | Docs only; written after 071-82 fixes the page-side error text and keys. |

Counts: the 12 folded retry rows (E-15, E-16, SR-21.1 to SR-21.4, SR-22.1, SR-22.2, SR-23.1 to SR-23.4) sit in 071-83 and 071-84, with SR-22.3, D1 (3 rows), D2 (2), D3 (2) and D4 (5, documented). Row status changes happen only in those slices.

## Consequences

**Becomes easier:** one place per chamber for vendor behaviour; callbacks cannot slow the main thread; stock Alloy's synchronous callback contract is kept, which is expected to close the 064-31 AC3 hook-context question for site hooks (proven in 071-83, not claimed here).

**Becomes harder:** migration for sites with callbacks; one more boot request (cached); the file is a new trusted-code surface (same trust as the stock bundle: site-authored, same origin, loaded under confinement, with `importScripts` already revoked).

**Residual risks:** a transient load failure silently disables callbacks unless `chamberConfigRequired` is set (its default is OPEN, question 3); callbacks that expect the DOM will break (the failure is stock's own).

## Assumptions

- `importScripts` raises a `NetworkError` on a failed fetch, distinguishable from a script error. To prove in 071-81.
- Stock Alloy accepts the merged config object as given.

## Kill criteria

- A stock callback proves to need the DOM or an element reference to behave as stock for a recorded row.
- The Trusted Types or CSP check in 071-81 shows the file cannot load under a restrictive policy that the bundle loads under.
- 071-83 and 071-84 cannot match recorded stock results for the hook and filter rows for a reason other than the documented click-details divergence.

## Open questions

Questions 1, 3, 4 and 5 were sent to the owner (as Q1, Q3, Q4, Q5 of the Opus review v1); question 2 is Q2. Slices 071-81, 071-82, 071-85, 071-86 and 071-87 are **blocked** on the answers, and 071-83 and 071-84 transitively through 071-81 and 071-82. The ADR stays Proposed.

1. **Host-enforced keys stay page-side (owner Q1).** The owner decision says the file holds all Alloy settings and a missing `datastreamId` is a loud boot failure. The host builds its config-integrity pin from the datastream id on the main thread before the worker starts (`adapters/eds/index.js:2342`), the ceiling from `edgeDomain` (`:2348`), the per-event vetting from the host's own opt-in (`:2808-2817`) and reads `orgId` at `:2313`; the main thread cannot run the file. This ADR keeps the page-only and enforced-equal sets page-side. Consequence: a datastream id only in the file does not boot in v1. Reviewer recommendation: confirm. The alternative (the chamber reports the id back and the host pins it) makes the pin chamber-supplied, which ADR-0011 forbids. Blocks 071-81 and 071-82.
2. **`shouldProcessEvent` (owner Q2).** It is a site function on the main thread (`adapters/eds/martech.js:66`, `:444`), not an Alloy option; the owner decision does not mention it. **OPEN**: exempt it from "page config is data only" (it gates events before enqueue; behind the airlock it would be asynchronous) or move it to the file. Recommendation: exempt it, as a documented exception. Until answered it is neither kept nor moved.
3. **Missing file: fail open or closed (owner Q3).** The owner framing was a loud failure for a missing datastream id; a missing file with callbacks in it silently sends unfiltered events. Recommendation: fail closed by default (`chamberConfigRequired` default `true` whenever the page boots the Alloy chamber), with an explicit opt-out for sites with no file. Blocks 071-81.
4. **`debugEnabled` side (owner Q4).** Page-side here because the host gates the scrubbed log, but the reviewer finds that not justified for the Alloy option itself. Recommendation: the file may carry `debugEnabled` for Alloy's own behaviour, and the host's console log is a separate page switch. Blocks 071-85.
5. **`defaultConsent` `"out"` against a pending CMP override (owner Q5).** The chamber merges `defaultConsent` with the consent-derived value (`alloy-chamber.worker.js:547-551`); which wins when the page says `"out"` and the CMP says `"pending"` is undecided. Recommendation: the CMP-derived `"pending"` wins, `"out"` is the floor when no CMP is present. Blocks 071-86.
6. **Click filters and grouping order.** The main-thread transient grouping memory (071-08, `adapters/eds/link-click.js`) must decide whether it saves a link before or after the chamber's filter runs; stock filters first. 071-84 settles it from the recorded `grouping-internal-*` scenarios, not by guess.

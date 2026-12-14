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

**What changes.** A site that needs Alloy callbacks (`onBeforeEventSend`, link-click filters) writes them in one file, `airlock/chambers/alloy.config.js`. The Alloy chamber (the sandbox that runs stock Alloy) loads that file while it boots and passes the functions to stock Alloy as they are. Everything the page says at boot stays plain data. If a page passes a function, boot fails with an error that names the file and the key.

**Why.** Callbacks written by non-experts are a main-thread performance risk. Running them behind the airlock keeps the main thread to "capture and enqueue", and gives each chamber one place to configure.

**Main tradeoff.** `aem-martech` is no longer a pure import swap: sites with callbacks move them into the chamber file, and the callbacks see no DOM (a link filter gets a plain copy of the click details, not the clicked element). Boot adds one cached request, made off the main thread, before Alloy's first send.

**One thing the owner should confirm** (open question 1): settings the host itself enforces (the datastream pin, the edge domain and base path, consent posture, config-level overrides) must stay page-side data, because the host cannot run the file to read them.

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
- The file calls `defineChamberConfig(config)` exactly once. The chamber defines `self.defineChamberConfig` before loading and deletes it after. `config` is a plain object, or a function `(ctx) => object` where `ctx` is `{ environment }` (a string from the page override, or `undefined`). Calling it zero times (file loaded, nothing registered), more than once, or with a non-object result is a load error (failure mode 2).
- Loaded with `importScripts` through the same `airlock-alloy` policy mechanism as the bundle (`alloy-chamber.worker.js:121-133`), in the same boot step, after the bundle and before the revocation (`:514-518`). Same-origin only; the chamber does not accept a cross-origin config URL.
- Loaded before Alloy's `configure`; the merged config (below) is what `configure` receives.
- Cache: a normal HTTP-cached GET; the file is not versioned by Airlock. Deploy it like any script.

### 2. Page side: plain data only

The page passes plain data to `bootAlloy` (and, in the library, `initMartech`). Page config is validated with the existing plain-data check (`connectors/alloy/host-commands.js:29`, `plainDataProblem`) extended to the whole page config. A function anywhere in page config (including `onBeforeEventSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties`, `onBeforeLinkClickSend`) is a hard error, thrown before any worker starts (failure mode 4).

**Data-only override (a).** One optional boot key `chamberConfig`, a plain object, with exactly these allowed keys (anything else rejects with a plain `Error` listing the allowed keys):

| Key | Type | Why it can be set from the page |
|---|---|---|
| `datastreamId` (aliases `edgeConfigId`, `datastream`) | string | The host builds the config-integrity pin from it (`index.js:2342`). Per-environment value. |
| `orgId` | string | Per-environment value. |
| `edgeDomain`, `edgeBasePath` | string | Feed the egress ceiling (`index.js:2348`); host-vetted. |
| `edgeConfigOverrides` | object | Configuration-level overrides, vetted by the host under ADR-0071's `allowEdgeConfigOverrides` rule. |
| `defaultConsent` | `"out"` or `"pending"` | Seal posture (D2); `"in"` and anything else is refused. |
| `debugEnabled` | boolean | D1 (host gates the scrubbed log). |
| `thirdPartyCookiesEnabled`, `clickCollectionEnabled`, `downloadLinkQualifier`, `context` | as stock | The main thread reads them (listener, stock-context collection, `index.js:1888-1929`, `link-click.js:129`). |
| `environment` | string | Passed to a function-form chamber file as `ctx.environment`. |

- **Precedence.** For a key both the page override and the chamber file set, the page override wins and the merged value is what `configure` receives. For keys in the table the host enforces, the chamber file may repeat the same value; a different value is a boot error naming the key and both sources (`chamber-config-conflict`). Keys the table does not list are chamber-file-only.
- **Boot key `chamberConfigRequired`** (boolean, default `false`, page side): when `true`, a missing file is a boot error (failure mode 1). Recommended for sites that use callbacks.
- **Validation.** The existing early typed `bootAlloy` errors stay (D4); the override is validated with the same checks (`index.js:1915-1929`) before the worker starts.
- **Per-environment values.** The page chooses them, for example by hostname, and passes them through `chamberConfig`. There is no per-environment file selection: the path is fixed.

### 3. Failure modes (b)

All boot-time errors are plain `Error`s that reject `bootAlloy` and leave nothing sent (no pin-less chamber boots). The messages below are the contract; implementation slices test them verbatim (placeholders in angle brackets).

1. **File missing.** The loader's `importScripts` raises a `NetworkError` (404, blocked or offline: the worker cannot tell these apart). Default: the chamber boots without the file and posts an `info` diagnostic `chamber-config-missing`. If neither the page `chamberConfig` nor the file gives a datastream id, boot fails loud: `airlock bootAlloy: a datastream id is required: set chamberConfig.datastreamId or datastreamId on the page; chamber config airlock/chambers/alloy.config.js was not found` (v1: see open question 1). With `chamberConfigRequired: true`: `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js is required but could not be loaded (<NetworkError message>)`.
2. **File throws at load** (syntax error, a throw, no or repeated `defineChamberConfig`, a non-object result). The chamber posts `fatal{phase:"load"}` (`alloy-chamber.worker.js:597`) and `bootAlloy` rejects: `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js failed to load: <message>`. No fall-back to defaults.
3. **A callback throws at run time.** Stock Alloy owns the outcome: its own error wrapping and promise settling, exactly as on a stock page (a throwing `onBeforeEventSend` rejects the `sendEvent` command with Alloy's wrapped message; `false` resolves `{}`; both recorded, `local-recording-071-65.json` `hook-throws` and `hook-returns-false`). The chamber does not wrap, retry or swallow. It additionally posts one diagnostic `chamber-config-callback-threw` naming the key (for example `onBeforeEventSend`) so the host can see it. The chamber stays up.
4. **A function in page config.** `airlock bootAlloy: <path> is a function; callbacks belong in the chamber config file airlock/chambers/alloy.config.js under <key>`, where `<path>` is the page key path (for example `clickCollection.filterClickDetails`) and `<key>` is the matching key in the file. Thrown by `bootAlloy` and by `initMartech`, before the worker starts.
5. **A key the file may not carry** (the blocked list below): `airlock bootAlloy: chamber config airlock/chambers/alloy.config.js key <key> is not accepted: <reason>; <where it goes>`.
6. **A conflict** between page override and file on a host-enforced key: see precedence.

### 4. Which Alloy options the file accepts in v1 (c)

- **Accepted** (handed to stock `configure` unchanged): every other stock Alloy `configure` option, including the functions `onBeforeEventSend`, `clickCollection.filterClickDetails`, `clickCollection.filterClickProperties` (SR-22.3), the deprecated `onBeforeLinkClickSend`, `idMigrationEnabled`, `prehidingStyle` and the data-valued options. Stock validates them itself, with stock messages.
- **Host-enforced keys, accepted only when equal to the page value** (or absent, the page value is then merged in): the keys in the override table above. Reason: the host builds pin, ceiling, consent posture and listener behaviour from them outside the chamber (`index.js:2342`, `2348`, `1888`).
- **Blocked, with reason:**
  - `defaultConsent`: seal posture; page data only, `"out"` and `"pending"`, never `"in"`.
  - `edgeConfigOverrides` (configuration-level): would bypass the ADR-0071 host vetting; page override only.
  - `autoCollectPropositionInteractions`: D2 declined it; E-06.6 stays open.
  - `streamingMedia.getPlayerDetails` and the media tracker: need page or player state the chamber does not have. Stay data-out: not accepted. A site that needs media tracking calls it on the page and sends the result as data.
  - `subscribeRulesetItems`: a command, not a config option; its callback is mediated as data (`connectors/alloy/connector.js:389`, ADR-0063 `POINTERS`). Not accepted in the file.
  - `edgeConfigId`, `datastream` aliases, `alloy`, `__alloyNS`, instance-name options: no page global exists (ADR-0065 point 3).
- **The file never grants anything**: it adds no DOM, network, storage or global access to the chamber and no capability. It runs under the confinement applied after the revocation only for what it defines; functions run later, under confinement.

### 5. CSP and Trusted Types (d)

- Script: the file is a same-origin script loaded by a worker `importScripts`, like the bundle. Sites already allowing same-origin worker scripts need no new `script-src` or `worker-src` entry for it. A site that allows a specific bundle path only (path-restricted source) must add `/airlock/chambers/`.
- Trusted Types: the chamber reuses the `airlock-alloy` policy to wrap the file URL (`alloy-chamber.worker.js:121-133`); no second policy name, so a restrictive `trusted-types <names>` directive that already lists `airlock-alloy` (ADR-0016 kill criterion, `adr-0016-alloy-stock-bundle-site-supplied.md:125`) needs no change. A site that blocks the policy fails to load the file: failure mode 1 (default) or its required form.
- `connect-src` is unchanged: no new origin.
- Per-environment guidance: one file per site, identical in every environment; environment differences are page data (`chamberConfig`, `environment`). A function that must differ per environment branches on `ctx.environment` (function-form file) and never on `location` or hostname, which the chamber does not see reliably.
- Callbacks run in the chamber: no `document`, `window` globals or element references. Click details are a plain data copy.

### 6. Side-of-split table for D1 to D4 (e)

| Setting (owner-approved behaviour) | Side | Notes |
|---|---|---|
| D1 `debugEnabled`: forwarded to the chamber | Page (data, override allowed) | Host forwards it into the chamber config; the file may repeat an equal value. |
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

ADR-0065 gains an "Amended by ADR-0074" note, its decision is not rewritten. Amended text: "Point 4 (the hook runs on the main thread) and the 069-03 `hook-threw` amendment no longer apply to a site-authored `onBeforeEventSend`: passing it in page config (`initMartech(webSDKConfig)`, `bootAlloy` options or `alloy('configure')` in the bridge) is a hard error pointing to `airlock/chambers/alloy.config.js`. Stock Alloy runs the hook in the chamber with stock error semantics. The library's own internal hook, `shouldProcessEvent`, and every other ADR-0065 point stand (see open question 2)."

- **ADR-0063.** Same refuse-with-pointer style (`refusalMessage`). The five-command allowlist is unchanged, except D1's `setDebug` (a separate ADR-0063 entry added in its slice, with its own comparison).
- **ADR-0071.** Unchanged. Its host-only opt-in now also governs the configuration-level `edgeConfigOverrides` (D3), carried only from page data.
- **ADR-0011/0062.** Config integrity stands: the pin is built from page data on the main thread. Stock-default parity stands: the file's functions run in stock Alloy as stock runs them.

## Implementation slice plan (g)

Every slice is test first. Parity rows use recorded stock evidence under ADR-0039 and the ADR-0073 rules (a replay or sink arm against a recorded stock capture, with the guarded offline run and 0 outbound); a row moves only on its own review. The saved 071-75 work (local branch `071-75-retry-slice` at `2529eb02ae2993c1f69d710e710fdf75a3cdb769`: fixture `test/fixtures/adobe-capture/local-recording-071-75.json`, recorder scenarios in `rig/adobe-local-recording.mjs`, `test/adobe-071-75-row-replays.test.js`, and its WIP notes with the per-row evidence and the SR-23.4 finding) is **not merged**. Slices 071-83 and 071-84 re-create the tests chamber-side and copy the fixture and scenarios they need, rebuilt from the recorder with its provenance (the WIP notes say to re-record if the recorder changes).

| Slice | Content | Rows | Evidence needed |
|---|---|---|---|
| 071-81 | Loader and `defineChamberConfig`; failure modes 1, 2, 3, 5 and 6; CSP/TT test in a real Chromium with `require-trusted-types-for 'script'` | none (foundation) | Contract tests of each exact error; the existing TT-policy rig. No parity claim. |
| 071-82 | Page data-only `chamberConfig` override and precedence; hard error for any function in page config (failure mode 4) in `bootAlloy`, `initMartech` and the bridge `configure`; ADR-0065 hook move; migrate the existing page-hook tests | none (migration; E-06.3 callback-type note) | Tests of keys, precedence and error text; existing hook tests rewritten, not deleted. |
| 071-83 | `onBeforeEventSend` in the chamber file | E-15, E-16, SR-21.1, SR-21.2, SR-21.3, SR-21.4 | Reuses the 071-75 stock evidence: `local-recording-071-65.json` `hook-throws` and `hook-returns-false`; the 071-75 fixture scenarios `hook-mutates-xdm-data`, `hook-reassigns-xdm-data`, `hook-empties-xdm`, `hook-returns-true/undefined/zero`. The WIP notes flag the reassign and emptied-xdm divergence (Airlock re-adds the collected context); running the hook inside Alloy should remove it, to be proven here, otherwise the rows stay `open \| partial`. Hook calls counted chamber-side. |
| 071-84 | Link filters from the chamber file: the main thread captures and sends a plain data copy of the click details; the chamber runs the filter before building the event. | SR-22.1, SR-22.2, SR-22.3, SR-23.1, SR-23.2, SR-23.3, SR-23.4 | Reuses the 071-75 fixture scenarios `modern-filter-*`, `legacy-filter-*`, `grouping-internal-*` (SR-23.4 precedence already matched stock: no owner decision needed). SR-22.3 (`filterClickProperties`) has no 071-75 scenario: a new stock recording first. The click-details copy shape is fixed from the stock `modern-filter-keeps` keys, with `clickedElement` replaced by plain data (documented divergence). |
| 071-85 | D1: `debugEnabled`, scrubbed debug log, `setDebug` | SR-02.1, SR-02.2, E-19.2 | Stock recording of `getLibraryInfo` with debug and the pending-consent warning; ADR-0063 entry and comparison for `setDebug`. |
| 071-86 | D2: `defaultConsent` `"out"` and bad values; `"in"` refused | E-18, E-19.3 | A stock recording of the declined path, served only by the ADR-0073 sink; seal tests. E-06.6 stays open. |
| 071-87 | D3: `edgeBasePath` and configuration-level `edgeConfigOverrides` | SR-25.2, SR-35.3 | Stock capture with a base path and with config overrides; ADR-0071 vetting tests (default drop, allow list). |
| 071-88 | D4: documentation of the intentional non-parity | E-06.1, E-06.3, E-06.4, E-06.9, E-05 | Docs only; plus a migration guide (callbacks move to the file). |

Counts: the 12 folded retry rows (E-15, E-16, SR-21.1 to SR-21.4, SR-22.1, SR-22.2, SR-23.1 to SR-23.4) sit in 071-83 and 071-84, with SR-22.3, D1 (3 rows), D2 (2), D3 (2) and D4 (5, documented). Row status changes happen only in those slices.

## Consequences

**Becomes easier:** one place per chamber for vendor behaviour; callbacks cannot slow the main thread; stock Alloy's synchronous callback contract is kept, which closes the 064-31 AC3 hook-context question for site hooks.

**Becomes harder:** migration for sites with callbacks; one more boot request (cached); the file is a new trusted-code surface (same trust as the stock bundle: site-authored, same origin, loaded before confinement of later code).

**Residual risks:** a transient load failure silently disables callbacks unless `chamberConfigRequired` is set; callbacks that expect the DOM will break (the failure is stock's own).

## Assumptions

- `importScripts` raises a `NetworkError` on a failed fetch, distinguishable from a script error. To prove in 071-81.
- Stock Alloy accepts the merged config object as given.

## Kill criteria

- A stock callback proves to need the DOM or an element reference to behave as stock for a recorded row.
- The Trusted Types or CSP check in 071-81 shows the file cannot load under a restrictive policy that the bundle loads under.
- 071-83 and 071-84 cannot match recorded stock results for the hook and filter rows for a reason other than the documented click-details divergence.

## Open questions

1. **Host-enforced keys stay page-side (needs owner confirmation).** The owner decision says the file holds all Alloy settings and a missing `datastreamId` is a loud boot failure. The host builds its config-integrity pin from the datastream id on the main thread before the worker starts (`index.js:2342`), and the main thread cannot run the file. This ADR therefore keeps `datastreamId`, `orgId`, `edgeDomain`, `edgeBasePath`, `defaultConsent`, `edgeConfigOverrides`, `debugEnabled` and the click and context data keys page-side (the file may repeat them). Consequence: a datastream id only in the file does not boot in v1. The alternative, letting the chamber report the id back and pinning it, would make the pin chamber-supplied, which ADR-0011 forbids.
2. **`shouldProcessEvent` and the library's own hook.** `aem-martech`'s `shouldProcessEvent` is a page function on the main thread (ADR-0065 point 4, line 136) and is not an Alloy option. The owner decision does not mention it. This ADR leaves it unchanged (a documented single exception to "page config is data only") pending an owner answer; the recommendation is to keep it, since it gates events before enqueue and moving it behind the airlock would make it asynchronous.
3. **Click filters and grouping order.** The main-thread transient grouping memory (071-08, `link-click.js`) must decide whether it saves a link before or after the chamber's filter runs; stock filters first. 071-84 settles it from the recorded `grouping-internal-*` scenarios, not by guess.

---
status: DONE
frame_review: true
dependencies: [071-24, 071-26, 071-29]
last_verified: 2026-12-11
---

## Slice 071-35 — the stock-shaped `alloy("sendEvent")` bridge hands Alloy the validated `personalization` values as the caller passed them, and forwards a non-object `personalization` and unknown top-level options for validation (R-G, 071-29 bridge items)

**Goal:** (Status: DONE; frame v5 passed review; base `2fed264864a6d8eadd04cd475a6aab2505c6802e` on `vendor-adobe`; v1 `a7ce2adc`, v2 `dd38b5ff`, v3 `d53f45a8` and v4 `5ede5373` returned CHANGES, all folded.) Owner decision (user-directed, verbatim): "R-G bridge clone: (b). Authorize a bounded offline slice that switches to structuredClone and forwards bridge values to validation. It also closes the 071-29 bridge items."

**Plain summary.** The bridge copies the caller's `personalization` through JSON, which rewrites values before Alloy sees them. A `Date` `decisionContext` becomes a string, so the call rejects where stock accepts. A function or `NaN` given as a flag, scope or surface is dropped or nulled, so the call passes where stock rejects. This slice copies with `structuredClone`, and the connector hands Alloy exactly the keys stock validates. The governing rule is **never add a rejection stock does not make**: where `structuredClone` would throw on a value stock accepts (a function or Proxy nested in a `decisionContext`), the bridge falls back to today's JSON copy. Plain JSON inputs are unchanged.

### Stock evidence (carried from slice docs; pinned alloy a175b806; stock source is not available offline, so none of it is re-verified)

- Stock validates every `sendEvent` before any hook runs: `components/DataCollector/index.js:22-24`; `validateUserEventOptions.js:30-59`; `.required().noUnknownFields()` at `:56-57` applies to the **top level only** (slice-26:16).
- Inside `personalization` the validated leaves are exactly: `defaultPersonalizationEnabled`, `sendDisplayEvent`, `includeRenderedPropositions` (`boolean()`, `:44-46`, `booleanValidator.js:17`); `decisionScopes` and `surfaces` (arrays of non-empty strings, 071-29/064-32); and `decisionContext: objectOf({})` (`:47`), which asserts `isObject` only (`createObjectOfValidator.js:18`): null/undefined pass, a Date passes, strings, numbers, booleans and arrays reject, and nothing nested is checked.
- (Cycle clause holds at the validator stage only: stock's run stage rejects a cycle through plain objects or arrays, see 071-45 residual 5.) So stock **accepts** a `NaN`, `Infinity`, function, Date, Map, cycle or Proxy nested anywhere inside `decisionContext`, and rejects only a non-object `decisionContext`, a non-boolean flag, or a bad scope or surface entry (slice-26:16; slice-26 R26-1, R26-2 concern `decisionContext`).
- Stock rejects unknown top-level options and a non-object `personalization` (slice-29:47 Residuals and Holds).
- Unverified offline: stock error text, and `isObject`'s exact treatment of a Proxy, Map or function; for that reason no rejection was added for a function `decisionContext` or `personalization` (row 3b); superseded: [071-45](slice-45-personalization-options-shape.md) rejects them (executed against the local stock copies). Claims are "the call rejects" or "the call resolves", never the message.

### Current behavior (airlock)

Bridge, `adapters/eds/alloy-bridge.js`: one helper `clone` (`:75`, JSON copy) used for `xdm` and `data` (`:106`), `decisionScopes` (`:119`) and `personalization` (`:120`). `:120` forwards `personalization` only when it is a truthy object (a string, number, boolean never leaves the bridge); `:100-123` reads a fixed option list, so any other top-level option is dropped. The clone at `:120` runs after `runBeforeEventSend` (`:108`).

Connector, `connectors/alloy/connector.js`: `perCallPersonalization` (`:514-526`) returns `undefined` for a non-object or array and otherwise copies only a fixed key list: the two booleans when boolean, non-boolean flags as given, a malformed `decisionScopes`, `surfaces`, `decisionContext`. On a pure notification, `:423` replaces `personalization` wholesale with `{defaultPersonalizationEnabled:false, sendDisplayEvent:false}` and adds `decisionContext` (`:427-429`) and non-boolean flags (`:431-433`) only through an object gate. `carriesPersonalizationQuery` (`:537-542`) and `:438-439` also object-gate. So a non-object `personalization` is stripped in the connector even if the bridge forwarded it.

**Keys that reach Alloy today (and after, for an object `personalization`):** exactly `defaultPersonalizationEnabled`, `sendDisplayEvent`, `includeRenderedPropositions`, `decisionScopes`, `surfaces`, `decisionContext`. Any other nested key never leaves the connector (stock accepts unknown nested keys, so this matches).

### Input classes and outcomes (every changed class pinned; no "decide at RED")

`V` = a validated leaf **value given itself** (a flag, `decisionScopes` or `surfaces`; stock's `boolean()` and string-array validators reject a function or Symbol, the one rejection this slice relies on); `DC` = a value inside an object-valued `decisionContext`; `U` = a non-validated nested key (never reaches Alloy).

| # | Input | Today | After | Stock (carried) | Pin |
|---|---|---|---|---|---|
| 1a | `Date` AS `decisionContext` | string fails `isObject`; call rejects | `Date` reaches Alloy; call resolves | accepts | R35-1 |
| 1b | `Date` nested inside `decisionContext` | string; call passes | `Date` reaches Alloy; call passes | accepts | R35-1 |
| 2 | `NaN` or `Infinity` as `V` | `null`, then skipped or nulled; call passes | number reaches Alloy; call rejects | rejects (not boolean, not string) | R35-3 |
| 2b | `NaN`, `Infinity`, `undefined` inside `DC` | `null` or dropped; passes | reaches Alloy as the number; call resolves | accepts | G35-h |
| 3 | function or Symbol as the value of a flag, `decisionScopes` or `surfaces` itself | key vanishes; call passes | bridge rejects with `DataCloneError` before anything is enqueued | rejects (`boolean()`, string-array validators) | R35-2 |
| 3b | function or Symbol as `decisionContext` itself or as `personalization` itself | key vanishes or `personalization` not forwarded; passes | unchanged: JSON fallback, passes as today. Stock's `isObject` body is not available offline, so no rejection is added (never add a rejection stock may not make). **Superseded by 071-45: both now reject (`DataCloneError`)** | unverified | R35-7 (flipped by 071-45) |
| 4 | function or Symbol inside `DC` | key vanishes; passes | `structuredClone` throws, so the bridge falls back to the JSON copy; passes as today | accepts | R35-7 |
| 5 | Proxy as `personalization`, `decisionContext`, inside `DC`, or a Proxy array as `decisionScopes` or `surfaces` itself (`Array.isArray` is true, stock accepts) | JSON copy works; passes | a Proxy `personalization` is not cloned whole (the rule walks its keys, so only the values clone); a Proxy value that `structuredClone` rejects falls back to the JSON copy; outcome unchanged, and R35-7 asserts the outcome only (martech-datalayer.js:24-25, :268 documents the same Proxy behavior) | accepts (unverified) | R35-7 |
| 6 | BigInt inside `DC` | `TypeError`; call rejects | clones; call resolves | accepts | R35-8 |
| 6b | BigInt as `V` | `TypeError`; rejects | reaches Alloy; Alloy rejects (not boolean or string) | rejects | R35-8 |
| 7 | cycle inside `DC` | `TypeError`; rejects | clones (cycles are supported); call resolves | accepts | R35-8 |
| 8 | Map, Set, RegExp, typed array in `DC` | `{}` or `[]`-like JSON; passes | clones as the real type; call resolves | accepts | G35-h |
| 9 | class instance in `DC` | JSON copy of own enumerable keys; passes | plain object with own enumerable keys; call resolves | accepts | G35-h |
| 10 | `undefined` inside an array in `DC` | `null` | stays `undefined` | accepts | G35-h |
| 11 | string, number, boolean, BigInt (`1n`), array as `personalization` | dropped; call passes | forwarded; connector hands it to Alloy as given; call rejects | rejects | R35-4 |
| 12 | `undefined` or `null` `personalization` | not forwarded; resolves | unchanged | accepts (null-safe) | G35-c |
| 13 | unknown top-level option (any value) | dropped; passes | forwarded; Alloy rejects; nothing sent | rejects | R35-5 |
| 14 | unknown top-level option whose value is a function or Symbol | dropped; passes | `DataCloneError` at the bridge (stock rejects an unknown option whatever its value) | rejects | R35-5 |
| 15 | cycle or BigInt in `U` | `TypeError`; rejects | unchanged (`U` keeps the JSON copy; not a parity claim, the connector never forwards it); 071-45: each unknown key is copied on its own and a key that cannot be serialized is dropped, not rejected | accepts (unverified) | G35-i |
| 16 | plain JSON in any key | JSON copy | deeply equal, same key order | n/a | G35-a |

**Rule (so no new rejection against stock):** an object `personalization` is copied key by key. A flag, `decisionScopes` or `surfaces` that is itself a function or Symbol throws `DataCloneError` (stock rejects it). Every other value of those keys, and `decisionContext`, tries `structuredClone` and falls back when it throws (flags and scopes: see 071-43; `decisionContext`, including a function or Symbol: an opaque-stripping rebuild that drops function and Symbol values and keeps cycles, then the old JSON copy for a value too deep to clone, [071-43](slice-43-personalization-scopes-entries.md)): a Proxy array stays accepted, an unclonable array element no longer becomes `null`: a function or Symbol entry rejects `DataCloneError`, and a Proxy array is copied per entry (corrected by [071-43](slice-43-personalization-scopes-entries.md); the earlier note that it "passes in both" was wrong, stock's `string()` rejects a function), a function or Symbol `decisionContext` is dropped as today. A non-object `personalization` (string, number, boolean, array) is cloned and forwarded; a function or Symbol `personalization` falls back to today's behavior (not forwarded). `personalization` is rebuilt by walking the original `Object.keys` order (validated keys from their own clones, `U` keys from the subset copy, skipping keys the JSON copy dropped) so key order is preserved (G35-a). `U` keys keep the JSON copy as one subset object (the object of all `U` keys is copied once with the existing `clone`, as today's whole-object copy does); a `U` value that is a function, Symbol or `undefined` is therefore silently dropped, never a `SyntaxError` and never a new rejection.

### Ordering and failure surface

The `personalization` and unknown-options copies run **before** `runBeforeEventSend` (`alloy-bridge.js:108`), so on the throw path the `onBeforeEventSend` hook is never called, matching stock (validation, then hook). `sendEvent` is `async`, so a `DataCloneError` is a **rejected promise**, not a synchronous throw; its `name` is `DataCloneError`, its message is not stock's. Nothing is enqueued, held at the seal or sent. Known gap, unchanged: a failure Alloy's own validator raises (class 2, 6b, 11, 13) still happens after the hook ran (the hook runs in the bridge); only the clone failures are pre-hook. Not claimed otherwise (residual R-H).

### Unknown top-level options carrier

The bridge copies every own enumerable option other than the consumed ones (`xdm`, `data`, `type`, `documentUnloading`, `decisionScopes`, `personalization`, `renderDecisions`, `edgeConfigOverrides`, `datasetId`) with strict `structuredClone` into one nested event field named **`unknownOptions`**; the event carries it only when non-empty. It rides `sendOne` -> `toDescriptor` (`adapters/eds/index.js:2615`) as `params.unknownOptions`; `withCacheHint` (`:2428-2434`) strips only the top-level `params.viewCacheWarm` and `params.viewCacheCold`, and the connector reads only `params.viewCacheWarm` and `params.viewCacheCold`, so a page option named `viewCacheWarm` or `viewCacheCold` stays inside `unknownOptions`, cannot set the host's cache hint, and is itself an unknown option Alloy rejects. The connector spreads the filtered `params.unknownOptions` (see Intended connector change, item 3) into the options for Alloy's `sendEvent` first and writes every known option after it. Only genuinely unknown keys reach Alloy; known and host-owned keys never come from the carrier.

### Intended connector change (list, `connectors/alloy/connector.js`)

1. `:423-433` (pure notification): when `params.personalization` is not undefined, not null and not a plain object, `options.personalization` is that value as given (instead of the wholesale replacement), so Alloy rejects the call; for an object value nothing changes (G26-a, G26-c, G30 stay green).
2. `:438`, `:514-526` `perCallPersonalization`: a defined non-null non-object (string, number, boolean) or an array is returned as given instead of `undefined`. Four sites change so the value (including a falsy one: `false`, `0`, `""`, `NaN`) reaches Alloy as given and is never dropped or re-objectified: `:461` (`viewCacheCold`: `{...callPzn, defaultPersonalizationEnabled:true}`) is skipped when `callPzn` is not a plain object; `:462` (`if (callPzn) options.personalization = callPzn`) becomes `callPzn !== undefined`; `:464` (notification-with-query: `!options.personalization || … { ...options.personalization, sendDisplayEvent:false }`) tests whether `callPzn` is a non-plain-object and then leaves `options.personalization` as given, instead of relying on `!options.personalization`; `:473` (boot scopes without `__view__`: `{defaultPersonalizationEnabled:false, ...callPzn}`) is skipped for a non-plain-object `callPzn`. Alloy then rejects (R35-4 per branch). `carriesPersonalizationQuery` (`:537-542`) is unchanged: such a value carries no query and Alloy rejects before any query matters.
3. The `unknownOptions` handling near the options build (`:400-416`): spread only when `params.unknownOptions` is a plain object, after dropping only the keys the bridge consumes (`xdm`, `data`, `type`, `documentUnloading`, `decisionScopes`, `personalization`, `renderDecisions`, `datasetId`), `edgeConfigOverrides` and any key the connector itself writes, then write known options after it. A direct `handle.sendEvent` or `push` caller therefore cannot smuggle host-owned options (`edgeConfigOverrides`, `decisionScopes`, `personalization`) through the carrier.
4. The `viewCacheCold` and `viewCacheWarm` decisions (`:455-473`) are otherwise unchanged; only the three spreads in item 2 gain the non-object guard.

### Host-wide posture: every affected entry point

The only constructor is `createAlloyCommandBridge` (`adapters/eds/alloy-bridge.js:82`), built for the `alloy` of `aem-martech` at `adapters/eds/martech.js:399` and re-exported at `adapters/eds/index.js:114`. The bridge change covers `alloy("sendEvent", options)` through any of: `aem-martech`'s stock-shaped `alloy`, `createAlloyCommandBridge(handle)("sendEvent", …)` used directly, and `alloy("sendEvent")` from a page via either. The connector change (items 1-3) also affects a direct `handle.push` or `handle.sendEvent` caller that puts a non-object `personalization` or `unknownOptions` in its params. Unchanged: `configure`, `setConsent`, `applyPropositions`, `subscribeRulesetItems` and the default `handle.command` path (options pass through as given); the boot-config clones (`adapters/eds/index.js:2272`, `:2840`).

### Real event path (no JSON hop; verified by reading, RED proves it end to end)

`sendOne` (`adapters/eds/index.js:2694`) -> `toDescriptor` (`:2615`) -> `enqueue` (`:2555`) -> `runEntryBody` -> `withCacheHint` (`:2428`) / `foldDisplayed` (`:2399`) -> `core/wrapped-sdk-host.js:864` `postMessage` -> `connectors/alloy/alloy-chamber.worker.js:802` -> `drive` (`:603`) `routeBatch` -> `connector.js:399` handle. No step JSON-serializes the event: JSON at the worker (`:793`) and host (`:975+`) is results and bodies. `core/airlock.js:468` and `:759-763` are not this path. `postMessage` is a structured clone, so a Date survives and an unclonable value would throw there late, which is why the bridge validates clonability up front for `V` and falls back for `DC`.

### Acceptance criteria

- **R35-1** A `Date` as `decisionContext` or nested in it reaches Alloy's `sendEvent` as a `Date` (connector fake Alloy, and through `bootAlloy` with a fake Worker) and the call resolves. Notification and non-notification branches both.
- **R35-2** A function or Symbol as the value of a flag, `decisionScopes` or `surfaces` rejects the call with `DataCloneError`; no event reaches the handle and the hook is not called.
- **R35-3** `NaN` and `Infinity` given as a boolean flag or as a scope or surface entry reach Alloy as numbers; a fake Alloy that validates the stock keys rejects the call and nothing is sent.
- **R35-4** A string, number, boolean, BigInt (`1n`) or array `personalization` reaches Alloy as given and the call rejects with nothing sent, in each connector branch: plain, notification, notification-with-query, `viewCacheCold`, and boot `decisionScopes` without `__view__`. It is never re-objectified (`"abc"` must not become `{0:"a",…}`), and each branch pins at least one falsy value (`false` or `0`) as well as a truthy one, since `:462` and `:464` drop or re-objectify a falsy value at base.
- **R35-5** An unknown top-level option (including with a function or Symbol value, which rejects with `DataCloneError`) is rejected, with nothing sent, and a call mixing it with valid options still rejects. Page options named `event`, `viewCacheWarm` and `viewCacheCold` are unknown options too and reject.
- **R35-6** `unknownOptions` is absent from the event when there are no unknown options; host-owned and known keys never come from `unknownOptions`: at the connector the bridge-consumed keys, `edgeConfigOverrides` and connector-written keys are dropped before the spread. Tests: `handle.sendEvent({unknownOptions:{edgeConfigOverrides:{datastreamId:"x"}}})`, `{unknownOptions:{decisionScopes:[…]}}` and `{unknownOptions:{personalization:{…}}}` change nothing (no override, no scope merge, no `scopesSent` effect), while a genuinely unknown key (`{unknownOptions:{foo:1}}`) still rejects at Alloy. `event`, `viewCacheWarm` and `viewCacheCold` are **not** filtered: passed as page options they ride `unknownOptions` and Alloy rejects them (stock rejects unknown options). Dropping them would protect nothing, because the connector reads only top-level `params.viewCacheWarm` and `params.viewCacheCold` (`:443`, `:461`), `withCacheHint` strips them at the top level (`index.js:2431`) and `toDescriptor` consumes `event` (`:2616`); R35-5 pins the rejection.
- **R35-7** A function, Symbol or Proxy nested inside an object `decisionContext`; a Proxy `decisionContext`, `personalization`, or Proxy array `decisionScopes` or `surfaces`; and a function or Symbol as `decisionContext` itself or as `personalization` itself, fall back to the JSON copy: the call resolves exactly as today (a Proxy array of valid scopes still sends them).
- **R35-8** BigInt and a cycle inside `decisionContext` clone and the call resolves (today: rejects with `TypeError`); a BigInt as a flag rejects at Alloy.
- **R35-9** On a `DataCloneError` rejection the `onBeforeEventSend` hook is not called and the handle's `sendEvent` and `push` are not called.

### Guards (green at base and after)

- **G35-a** Valid plain-JSON `personalization` (nested object, `surfaces`, `decisionScopes`, `decisionContext`, booleans): deeply equal event field, same key order, same connector options (extends G26-a, G26-c, G29-a).
- **G35-b** `xdm` and `data` keep the JSON copy: a `Date` in them is a string at the hook (`before-event-send.js:48-96`).
- **G35-c** `undefined` and `null` `personalization` are not forwarded and the call resolves; the top-level `decisionScopes` array copy and its non-array drop are unchanged.
- **G35-d** `edgeConfigOverrides` warning, `datasetId` carry, `renderDecisions === true` default, `documentUnloading` carry unchanged.
- **G35-e** `configure`, `setConsent`, `applyPropositions`, `subscribeRulesetItems` and the default command path receive their options unchanged.
- **G35-f** The 071-26 connector behavior stays: an object `personalization` on a pure notification keeps exactly `{defaultPersonalizationEnabled:false, sendDisplayEvent:false}` plus a given `decisionContext` (R26-4, G26-a, G26-b, G26-c).
- **G35-g** The 071-29 and 071-30 connector behavior stays: non-boolean flags forwarded as given, `null` flags skipped, valid booleans as before, query-carrying notification shapes keep `sendDisplayEvent:false` (G29-a to G29-f, G30).
- **G35-h** Plain data inside `decisionContext` (classes 2b, 8, 9, 10) resolves in both before and after; only the value Alloy sees may differ (pinned by assertion on the fake Alloy's received object).
- **G35-l** `personalization:{foo(){}}`, `{foo:Symbol()}` and `{foo:undefined}` resolve as today with the `foo` key absent at Alloy (stock accepts unknown nested keys).
- **G35-i** A BigInt or cycle in a non-validated nested key (`U`) behaves as today.
- **G35-k** A Proxy array of valid scopes as `decisionScopes` or `surfaces` still resolves and sends them (extends R35-7).
- **G35-j** 071-24, 071-26, 071-29, 071-30 and 071-34 tests pass unchanged; R26-6 and 071-24's R-D(a) note are superseded for the bridge (no DONE doc is edited).

### RED plan

Hermetic, SDK-free. `test/adobe-071-35-bridge-structured-clone.test.js` with a fake handle and a fake Alloy that validates the stock keys (the three booleans, scope and surface string arrays, an `isObject` `decisionContext`, unknown top-level options). R35-1 to R35-5, R35-8 (cycle and BigInt in `DC`), R35-9 and the carrier half of R35-6 fail by assertion at base; R35-7 and G35-* pass at base. RED is tests only; C18 witnesses the failures. The end-to-end Date check runs through `bootAlloy` with a fake Worker. If any hop of the path above JSON-rounds a value, stop and re-scope.

### Claim boundary

The claim stops at the options handed to Alloy's `sendEvent` and to the bridge's handle (fake Alloy validating the carried stock rules). No real-SDK, b4, browser or live claim. Product change only, no acceptance credit; 304 required / 0 accepted unchanged. Fail-closed for the new rejections (classes 2, 3, 6b, 11, 13, 14); a `Date`, BigInt or cycle `decisionContext` moves from reject to accept because stock accepts it. Core, seal, egress, capability and allowlists untouched.

### Decision record

No new ADR. ADR-0060 (`docs/decisions/adr-0060-governed-adobe-sdk-command-bridge.md:53`, "clone-safe values") governs the bridge. At the docs step this slice adds one lightweight entry (decide skill, `docs/decisions/lightweight-decisions.md`) recording the clone change, the strict-versus-fallback rule and the new `unknownOptions` event field as evidence under ADR-0060.

### Residuals and holds

- Closes R-G (`personalization`, `decisionContext`) and the two 071-29 bridge items.
- R-H: the `onBeforeEventSend` hook still runs before Alloy-side validation failures (stock validates first); only clone failures are pre-hook.
- Left open (the nested `decisionScopes`/`surfaces` entry and `decisionContext` fallbacks are closed by [071-43](slice-43-personalization-scopes-entries.md)): `xdm` and `data` clone posture (hook-contract matter); non-array top-level `decisionScopes` and non-boolean `renderDecisions` still dropped; R-D(b), R-E, R-A, R-B, R-D, 069-01; stock citations unverified offline.
- Holds: no live, browser or real-SDK run, no download, no push, no PR, no release. No DONE slice doc (071-11 to 071-34) or `docs/conventions.md` is edited.

### Result

DONE. `adapters/eds/alloy-bridge.js` copies the validated `personalization` values with `structuredClone` (lenient fallback to the JSON copy for a Proxy or a nested function or Symbol; strict for a function or Symbol given as a flag, `decisionScopes` or `surfaces` value), forwards a non-object `personalization` as given, and adds the `unknownOptions` event field (strict `structuredClone`). All of it runs before `onBeforeEventSend`. `connectors/alloy/connector.js` writes a non-object `personalization` over whatever the branches built and merges `params.unknownOptions` minus bridge-consumed keys, `edgeConfigOverrides` and keys already written. Tests: `test/adobe-071-35-bridge-structured-clone.test.js` (RED commit `1c078270`: 15 failing at base, 9 guards green; 13 by assertion, R35-8 by the base `TypeError` (BigInt cannot be serialized) and R35-5's bridge test by reading `unknownOptions` of `undefined`, which the added `toBeDefined` check now asserts; all 24 pass after the fix). Full suite: only the two known adobe-compat-report baseline failures.

Implementation note: the connector applies the non-object `personalization` once after the branch logic instead of skipping each spread; the outcome (Alloy rejects, nothing re-objectified or dropped) is the same in every branch.

Review fix: an own `__proto__` key in `unknownOptions` (for example from `JSON.parse`) was assigned with `options[k] = …`, which set the options object's prototype and let Alloy read smuggled `edgeConfigOverrides` or `personalization`. RED witness at the first fix commit: the new R35-6 `__proto__` test failed (`expected { edgeConfigOverrides … } to be Object.prototype`). Both the connector merge and the bridge carrier now write with `Object.defineProperty`, so the key stays an own key and Alloy rejects it as unknown, as stock does. G35-a also pins key order with an unvalidated key between validated ones.

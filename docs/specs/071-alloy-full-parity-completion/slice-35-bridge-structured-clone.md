---
status: FRAME
frame_review: false
dependencies: [071-24, 071-26, 071-29]
last_verified: 2026-12-10
---

## Slice 071-35 — the stock-shaped `alloy("sendEvent")` bridge clones `personalization` with `structuredClone` and forwards non-object `personalization` and unknown top-level options for validation (R-G, 071-29 bridge items)

**Goal:** (Status: FRAME; base `2fed264864a6d8eadd04cd475a6aab2505c6802e` on `vendor-adobe`.) Owner decision (user-directed, verbatim): "R-G bridge clone: (b). Authorize a bounded offline slice that switches to structuredClone and forwards bridge values to validation. It also closes the 071-29 bridge items."

**Plain summary.** The bridge copies the caller's `personalization` through JSON, which silently rewrites values before Alloy sees them: a `Date` becomes a string (the call now rejects where stock accepts), while `NaN`, `Infinity` and functions are turned into `null` or dropped and the call passes where stock rejects. This slice copies with `structuredClone` instead, so Alloy validates what the caller really passed, and it also hands Alloy the values the bridge used to discard (a non-object `personalization`, unknown top-level options). Plain JSON inputs are unchanged. Some calls that used to pass now reject, and one that used to reject now passes (the Date); that is the point.

### Stock evidence (carried from slice docs; pinned alloy a175b806; stock source is not available offline, so none of this is re-verified here)

- Stock validates the whole `sendEvent` options object before anything is sent: `DataCollector/index.js:22-24` runs `validateUserEventOptions` (`validateUserEventOptions.js:44-46`; `booleanValidator.js:17`), where `personalization` is an object validator and `decisionContext` an object validator that accepts a `Date` (`isObject`, slice-26 Note 1) and rejects `NaN`, `Infinity` and functions (slice-26 R-G).
- Stock rejects unknown top-level options in the same validator (slice-29 Residuals; slice-29 Holds `:48`); a non-object `personalization` is rejected (slice-26 R26-1, R26-2).
- Open (unverified offline): the exact stock error text for each case. The claim is "the call rejects", never the message.

### Current behavior (airlock)

`adapters/eds/alloy-bridge.js` has one helper, `clone` (`:75`, `JSON.parse(JSON.stringify(x))`), used by `sendEvent` at `:106` (`xdm`), `:106` (`data`), `:119` (`decisionScopes`) and `:120` (`personalization`). `:120` also forwards `personalization` only when it is a truthy object, so a string, number, boolean or array never reaches the connector (071-29 bridge item), and `:100-123` reads a fixed option list so any other top-level option is dropped (071-29 bridge item). Consequences:

| Input | Airlock today | Stock |
|---|---|---|
| `decisionContext: {at: new Date()}` | string; rejects at Alloy (071-26 R-G) | accepts |
| `NaN`, `Infinity` in `personalization` | `null`; passes | rejects |
| function in `personalization` | key vanishes; passes | rejects |
| `personalization: "x"` / `5` / `true` / `[]` | dropped; passes | rejects |
| unknown top-level option | dropped; passes | rejects |
| cycle | `JSON.stringify` throws a `TypeError`; the call rejects | unverified offline |
| BigInt | `JSON.stringify` throws a `TypeError`; the call rejects | unverified offline |

### Intended behavior

- **Clone.** The bridge copies `personalization` with `structuredClone`. A `Date` stays a `Date` end to end; `NaN` and `Infinity` stay numbers; a function (not cloneable) makes `structuredClone` throw `DataCloneError`. `sendEvent` is `async`, so that throw is the call's rejection (an `Error` with `name === "DataCloneError"`), raised synchronously at the call site's await, before anything is enqueued, held or sent. No partial send. The message is not stock's; the claim is rejection only.
- **Where the NaN/Infinity/function rejection really comes from.** Stock's validator rejects them. A function fails already in the bridge clone. `NaN` and `Infinity` survive the clone and are rejected by Alloy's own validator in the chamber, so they are rejected only to the extent the chamber's Alloy validates them (fake-Alloy claim only, as in 071-29).
- **Non-object `personalization`.** A defined, non-null, non-object value (string, number, boolean) and an array are cloned and forwarded in the event, so Alloy's validator rejects the call and nothing is sent. `undefined` and `null` stay unforwarded (stock's null-safe validators accept them; slice-29 G29-c shape).
- **Unknown top-level options.** Every own enumerable option of `options` other than the ones the bridge already consumes (`xdm`, `data`, `type`, `documentUnloading`, `decisionScopes`, `personalization`, `renderDecisions`, `edgeConfigOverrides`, `datasetId`) is cloned with `structuredClone` and forwarded in one nested event field (name fixed at RED, e.g. `unknownOptions`, so it cannot collide with `event`, `xdm`, `renderDecisions`); the connector spreads them under the known options when it builds the options for Alloy's `sendEvent`, so Alloy rejects the call and nothing is sent. Known options always win a collision.
- **Valid JSON inputs are byte-identical.** For any `personalization` that is plain JSON data (objects, arrays, strings, finite numbers, booleans, null) `structuredClone` and the JSON copy yield deeply equal values, and an input with no unknown options carries no extra event field. Key order is preserved by both.
- Out of this change: `xdm`, `data` and `decisionScopes` keep the JSON copy (the `onBeforeEventSend` hook contract is JSON-normalized, `adapters/eds/before-event-send.js:48-96`; changing `xdm`/`data` would change what the hook sees). Non-array `decisionScopes` and non-boolean `renderDecisions` stay dropped (see Residuals).

### Host-wide posture: every bridge entry point affected

The only constructor is `createAlloyCommandBridge` (`adapters/eds/alloy-bridge.js:82`), built for the stock-shaped `alloy` of `aem-martech` at `adapters/eds/martech.js:399` and re-exported at `adapters/eds/index.js:114`. Entry points that change, all through `sendEvent` only:

1. `alloy("sendEvent", options)`: `personalization` clone (`:120`), non-object `personalization` and unknown-option forwarding (`:100-123`).
2. `createAlloyCommandBridge(handle)("sendEvent", …)` used directly by a host page or test.
3. `aem-martech`'s stock-shaped `alloy` for pages that use it.

Not changed: `configure`, `setConsent`, `applyPropositions` (passes `options` to the handle as given), `subscribeRulesetItems`, and the default `handle.command` path (all pass `options` through unchanged); `handle.push` and `handle.sendEvent` called directly (no bridge, no clone). The boot-config `structuredClone` sites (`adapters/eds/index.js:2272`, `:2840`) are untouched.

Out-of-bridge check (to resolve at RED, not assumed here): the event travels `enqueue` → `core/airlock.js` batch → `worker.postMessage` (structured clone, `core/airlock.js:468`, `:759-763`) → connector `routeBatch`. Plain `postMessage` preserves a `Date`, so the Date should reach Alloy intact; RED must prove it through `bootAlloy` with a fake Worker and through payload governance/ring-buffer drains, and fail the slice (re-scope) if any hop JSON-rounds the value.

### Acceptance criteria

- **R35-1** A `Date` `decisionContext` (and a `Date` anywhere in `personalization`) arrives at Alloy's `sendEvent` as a `Date` (connector-level fake Alloy plus the `bootAlloy` fake-Worker path) and the call resolves (stock accepts).
- **R35-2** A function anywhere in `personalization` makes the call reject with `DataCloneError` before anything is enqueued; the handle sees no event.
- **R35-3** `NaN` and `Infinity` in `personalization` reach Alloy as numbers (fake Alloy that rejects non-finite numbers rejects the call; nothing is sent).
- **R35-4** A string, number, boolean or array `personalization` is forwarded and the call rejects at Alloy; `undefined` and `null` are not forwarded and the call resolves.
- **R35-5** An unknown top-level option is forwarded and the call rejects at Alloy with nothing sent; a mixed call with a valid known option still rejects.
- **R35-6** Known options win a collision with the unknown-option carrier; the carrier is absent from the event when there are no unknown options.

### Guards (stay green at base and after)

- **G35-a** Valid JSON `personalization` (nested object, array `decisionScopes`, `surfaces`, `decisionContext`, booleans) gives a deeply equal event field, same key order, same connector options as before.
- **G35-b** `xdm` and `data` still use the JSON copy: a `Date` in `xdm` or `data` is a string at the hook, as today.
- **G35-c** `decisionScopes` array copy and the non-array drop are unchanged.
- **G35-d** `edgeConfigOverrides` warning, `datasetId` carry, `renderDecisions === true` default, `documentUnloading` carry are unchanged.
- **G35-e** `configure`, `setConsent`, `applyPropositions`, `subscribeRulesetItems` and the default command path are called with their options unchanged.
- **G35-f** (changes, so an AC-style note rather than a guard) A cyclic `personalization` rejects at base (`JSON.stringify` throws `TypeError`) but clones fine with `structuredClone`, so it now reaches Alloy; stock's behavior is unverified offline, so RED pins the new observed behavior (no stock claim) or the slice keeps a cycle guard that rejects; decided at RED and recorded here.
- **G35-g** 071-24, 071-26, 071-29 and 071-30 tests stay green; the 071-26 R26-6 and 071-24 `:56` notes are superseded for the bridge only (no DONE doc is edited).

### RED plan

Hermetic, SDK-free. New `test/adobe-071-35-bridge-structured-clone.test.js` with a fake handle and a fake Alloy. R35-1 to R35-6 fail by assertion at base (Date is a string, function is dropped and the call resolves, non-object and unknown options never reach the handle). G35-* pass at base. RED commit is tests only; the coordinator witnesses the failures. If a downstream hop JSON-rounds the value (see out-of-bridge check), the slice re-scopes at RED and the frame is re-reviewed.

### Claim boundary

The claim stops at the options handed to Alloy's `sendEvent` and to the bridge's handle (fake Alloy that validates like stock for the cases above). No real-SDK, b4, browser or live claim. Fail-closed for new rejections: some calls that used to pass now reject and send nothing; one class (a `Date`) moves from reject to accept. Core, seal, egress, capability and allowlists are untouched. 304 required / 0 accepted unchanged; no acceptance credit.

### Residuals and holds

- Closes R-G (071-26 residual, 071-24 note) for `personalization`, and the two 071-29 bridge items.
- Left open: `xdm` and `data` clone posture (hook-contract matter); non-array top-level `decisionScopes` and non-boolean `renderDecisions` still dropped; R-D(b), R-E, R-A, R-B, R-D, 069-01, stock citations unverified offline.
- Holds as in the campaign: no live, browser or real-SDK run, no download, no push, no PR, no release. No DONE slice doc (071-11 to 071-34) or `docs/conventions.md` is edited.

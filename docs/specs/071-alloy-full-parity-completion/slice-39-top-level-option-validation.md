---
status: done
frame_review: false
dependencies: [071-35]
last_verified: 2026-12-11
---

## Slice 071-39 — a non-conforming top-level `decisionScopes`, `renderDecisions`, `documentUnloading` or `type` reaches Alloy and is rejected, as in stock (R2, 071-35 residual)

**Goal:** (Status: done; base `532f43c2b616967f6f8696ed6e191a61d67e7ef5` on `vendor-adobe`.) Source: C19 queue screen after 071-38, item R2, confirmed. Forward the four top-level `sendEvent` options the bridge consumes when their value is the wrong type, so Alloy's own validation rejects the call.

**Plain summary.** The page-facing `alloy("sendEvent", options)` bridge reads four options itself. For a wrong-typed value it silently drops or coerces it and the call goes through: a non-array `decisionScopes` is dropped, a non-boolean `renderDecisions` becomes `false`, a non-boolean `documentUnloading` is dropped, a non-string `type` is ignored. Stock validates every top-level field and rejects the call. The fix passes the wrong-typed value on to Alloy (the same way 071-29, 071-30 and 071-35 did for `personalization` and unknown options), so Alloy rejects it and the page sees a rejected promise. **Main tradeoff:** one new carry path in the connector (`invalidOptions`); `decisionScopes` uses the existing `rawScopes` path; no new message type, capability, contract or egress, and only rejections stock makes.

### Stock evidence (supporting only: the local alloy checkout at `d1bb94d9`; the pinned `a175b806` is not available locally; carried from slice-26:16 and slice-35:16)

- Stock validates every `sendEvent` before the hook runs: `components/DataCollector/index.js:22-24`; `validateUserEventOptions.js:28-55` at `d1bb94d9` checks `type: string()`, `documentUnloading: boolean()`, `renderDecisions: boolean()`, `decisionScopes: arrayOf(string()).uniqueItems()`, strict and null-safe; `[""]` and `[null]` pass stock, an empty-string `type` and `false` flags are valid.
- `null` and `undefined` pass those validators (null-safe), so they are not rejections.

### Current behavior (cites at HEAD `532f43c2`)

1. `adapters/eds/alloy-bridge.js:166` `documentUnloading === true ? {...} : {}` drops any other value; `:167` `Array.isArray(decisionScopes) ? ... : {}` drops a non-array; `:155` a non-string `type` is ignored; `:171` `renderDecisions: renderDecisions === true` coerces.
2. `connectors/alloy/connector.js:401` hard-codes `renderDecisions: false`; `:414` carries only `documentUnloading === true`; `:456-457` already forwards a non-array `params.decisionScopes` as given (`rawScopes`); `:540` `UNKNOWN_OPTION_BLOCKED` stops `type` and `renderDecisions` coming back through `unknownOptions`.
3. 071-35 G35-c pinned the non-array `decisionScopes` drop as unchanged; this slice flips that pin.

### Decisions (settled here)

- **D1 — carry the value as given, in a dedicated namespace.** `decisionScopes` keeps its existing path: the bridge sets the handle event's `decisionScopes` to the non-array value and the connector's `rawScopes` path forwards it. For `renderDecisions`, `documentUnloading` and `type` the bridge puts the wrong-typed value under one handle-event key `invalidOptions` (`{type?, renderDecisions?, documentUnloading?}`), copied with `structuredClone` before the hook runs, like 071-35's `unknownOptions` (a function or Symbol throws `DataCloneError`, itself a rejection, as in stock). The connector copies only from `params.invalidOptions` onto the Alloy `sendEvent` options, only for those three keys. It never reads top-level `params.type`, `params.renderDecisions` or `params.documentUnloading` for this, because generic `push`/`pushCritical` spread site-event fields into `params` (`adapters/eds/index.js` `toDescriptor`, ~:2644, :2812, :2816) and stock does not reject `push({event:"cart", type:2})`. Precedent: `datasetId` is stripped from generic pushes (:2642-2645). Site pushes can still reach `invalidOptions` (`toDescriptor` strips only `datasetId`), so the connector copies a key only if its value is still non-conforming under D2 (not `null`/`undefined`; not a boolean for `renderDecisions`/`documentUnloading`; not a string for `type`). A valid value there (e.g. `renderDecisions:true`, `type:"x"`) is ignored, so the only possible outcome of a site push through `invalidOptions` is a rejection, never rendering (connector :401, R-004 headless invariant) or a new option. The connector first gates `invalidOptions` as `unknownOptions` is gated (connector.js:485): `x && typeof x === "object" && !Array.isArray(x)`, reading own properties only (`Object.prototype.hasOwnProperty`), so `invalidOptions:null`, `"x"` or `[]` is ignored and never throws (stock never drops an event that way). Each value is read into a local once and that same local is checked and copied (a getter on a direct `connector.handle` call cannot return a conforming value for the check and another for the copy). This mirrors `UNKNOWN_OPTION_BLOCKED` plus the hasOwnProperty skip for `unknownOptions`.
- **D1b — clone per key.** A non-conforming `decisionScopes` is copied with `structuredClone` (a function or Symbol throws `DataCloneError`); an array `decisionScopes` keeps the existing JSON `clone` path, so G39-b holds. The three `invalidOptions` keys use `structuredClone` too.
- **D2 — "non-conforming" means.** `decisionScopes`: not `null`/`undefined` and not an array. `renderDecisions`, `documentUnloading`: not `null`/`undefined` and not a boolean. `type`: not `null`/`undefined` and not a string. An array `decisionScopes` keeps the JSON `clone` path unchanged (G39-b), which turns function, Symbol and `undefined` entries into `null`; stock accepts `[null]`, so `decisionScopes:[fn]` is a residual (below). An array with non-string entries that survive the clone already reaches Alloy (connector `rawScopes`).
- **D3 — only rejections stock makes.** An accepted option behaves as today: a boolean `renderDecisions` keeps its host-side meaning (the connector still sends `false`), a string `type` still seeds `xdm.eventType`, a boolean `documentUnloading` and an array `decisionScopes` are carried as now. `null` and `undefined` still pass.
- **D4 — hook order untouched.** The `onBeforeEventSend` hook still runs before the call reaches Alloy for these values (owner HOLD H3, order of hook and validation). `xdm` and `data` validation stays out of scope (HOLD H4).
- **D5 — lightweight decision.** Recorded under ADR-0060 in `docs/decisions/lightweight-decisions.md`, next to 071-35's `unknownOptions` entry; no ADR. The entry states that site pushes can reach `invalidOptions` and that the only possible outcome is a rejection (D1).

### Input classes and outcomes

| # | Case | Today | After | Pin |
|---|---|---|---|---|
| 1 | `decisionScopes` a string (incl. `""`), number, boolean (incl. `false`) or object | dropped; call goes through | handle event carries it; fake Alloy rejects | R39-1 |
| 2 | `renderDecisions` a string, number (incl. `0`) or object | coerced to `false`; call goes through | Alloy options carry it; fake Alloy rejects | R39-2 |
| 3 | `documentUnloading` a string (incl. `""`), number or object | dropped; call goes through | Alloy options carry it; fake Alloy rejects | R39-3 |
| 4 | `type` a number (incl. `0`), boolean (incl. `false`) or object | ignored; call goes through | Alloy options carry it; fake Alloy rejects | R39-4 |
| 5 | `null`/`undefined` for each of the four | passes | unchanged | G39-a |
| 6 | valid values (array, booleans, string) | as today | unchanged, no extra key on Alloy options | G39-b |
| 7 | generic `push`/`pushCritical` with `type:2`, `renderDecisions:"x"` or `documentUnloading:1` | resolves, Alloy options as base | unchanged | G39-d |
| 8 | a function or Symbol for each | dropped or coerced | rejects with `DataCloneError`; hook and handle never run | R39-5 |

### Acceptance criteria (each fails at base by assertion)

Claim boundary as 071-35: the options the bridge hands to its handle and the connector hands to Alloy's `sendEvent` (a fake Alloy applying the carried stock rules). No real-SDK claim.

- **R39-1.** `alloy("sendEvent", { xdm: {}, decisionScopes: "s" })` (also `""`, `1`, `true`, `false`, `{}`): the handle event has `decisionScopes` equal to the value; through the connector the fake Alloy receives it and rejects. At base the key is absent.
- **R39-2.** A non-boolean `renderDecisions` (`"x"`, `0`, `{}`) reaches the handle event's `invalidOptions` and the fake Alloy options unchanged and the call rejects. At base the handle event has `renderDecisions: false`.
- **R39-3.** A non-boolean `documentUnloading` (`""`, `1`, `{}`) reaches the handle event's `invalidOptions` and the fake Alloy options and the call rejects. At base the key is absent.
- **R39-4.** A non-string `type` (`2`, `0`, `false`, `{}`) reaches the handle event's `invalidOptions` and the fake Alloy options and the call rejects. At base it is absent.
- **R39-5.** A function or Symbol as any of the four rejects with `DataCloneError` (D1b: `decisionScopes` included, not a `SyntaxError`); the hook never runs and the handle is not called. At base the call resolves.

### Guards (green before and after the fix; each mutation-killed, evidence stated in the Outcome)

- **G39-a** `null` and `undefined` for each of the four: the call resolves and the handle event and the Alloy options deep-equal those of the same call without the option (base behavior): `renderDecisions === false` on both (that key always exists, so a mutant that drops the null check shows as `null` instead of `false`), and no `decisionScopes`, `documentUnloading`, `type` or `invalidOptions` key (kills a mutant that forwards any value `!== undefined`).
- **G39-b** valid values behave as at base: an array `decisionScopes`, boolean `renderDecisions`, `documentUnloading` `true` and `false` (`false` is not carried, as now), string `type` including `""` (seeds `xdm.eventType` only when non-empty, as now), `[""]` and `[null]`-style arrays as at base. No `invalidOptions` key (kills mutants that forward valid values, drop the type-to-`eventType` copy, or stop coercing a boolean).
- **G39-c** `connector.handle` driven directly with `params` carrying `type:"x"`, `renderDecisions:true` and `documentUnloading:false` and no `invalidOptions`: the Alloy options equal base (`renderDecisions:false` stays, so a valid `true` does not start rendering; a valid `type` does not reach the options; `documentUnloading:false` is absent). Kills a mutant that copies top-level `params.type`/`params.renderDecisions`/`params.documentUnloading`.
- **G39-d** generic `bootAlloy` `push` and `pushCritical` of `{event:"cart", type:2}`, `{event:"cart", renderDecisions:"x"}` and `{event:"cart", documentUnloading:1}` each reach the fake Alloy exactly once with options equal to base (these calls return nothing, so the assertion is on the fake Alloy's calls, not on a resolved promise; `event:"cart"` is required so the descriptor has a type) (kills a connector or descriptor change that reads top-level params, B1).
- **G39-d2** site-pushed valid values through the namespace: `push` and `pushCritical` of `{event:"cart", invalidOptions:{renderDecisions:true, documentUnloading:true, type:"x"}}`, and `connector.handle` with the same `params`, send Alloy options equal to base (`renderDecisions:false`, no `type`, no `documentUnloading`). Holds at base; kills an unchecked copy from `invalidOptions`. Per-key variants (`null`, valid boolean, valid string) are asserted for each of the three keys. Non-object `invalidOptions` variants (`null`, `"x"`, `[]`) via `push`, `pushCritical` and `connector.handle` each send options equal to base and never throw or drop the event (kills a missing object gate, which would throw a `TypeError` on `null`).
- **G39-e** the existing 071-35, 071-29 and 071-30 tests stay green, except the G35-c "non-array `decisionScopes` drop unchanged" assertion, which this slice supersedes (see Supersession) and is edited in the fix commit.
- **G39-f** crash isolation and egress: `core/`, the worker and the seal have no diff.

### Files and lines to change (cites at HEAD `532f43c2`)

1. `adapters/eds/alloy-bridge.js`: `:155`, `:166-167`, `:171` forward the non-conforming value (D1, D2).
2. `connectors/alloy/connector.js`: after `:414`, copy `params.invalidOptions.{type,renderDecisions,documentUnloading}` onto `options`, from that key only and only when still non-conforming and only through the object gate (D1). The `invalidOptions` copy runs before the `unknownOptions` loop (`:484-487`), which skips keys already on `options`; `UNKNOWN_OPTION_BLOCKED` (`:540`) keeps the three keys out of that path; `:540` stays (the keys still never come from `unknownOptions`).
3. Tests: `test/adobe-071-39-option-validation.test.js` (RED first); edit the G35-c assertion in `test/adobe-071-35-bridge-structured-clone.test.js` (a test edit only).
4. Docs: this slice, the spec row, `CHANGELOG.md`, the lightweight-decisions entry. The DONE slice-35 file is not edited.

### Supersession

071-39 supersedes 071-35 G35-c's "non-array `decisionScopes` drop unchanged" and closes the "left open" top-level option residual (slice-35:98, :125): a non-array `decisionScopes` now reaches Alloy and is rejected. Recorded here and in the lightweight decision only.

### Residuals (out of scope)

1. `xdm`/`data` validation (owner HOLD H4) and hook-before-validation order (H3).
2. `decisionScopes:[fn]` / `[Symbol()]`: fixed by 071-41 (rejected with `DataCloneError` before the hook). `[undefined]`: closed, not a divergence (becomes `null`, which stock accepts; 071-41 D2).
3. The real-SDK rejection text is unverified offline (live hold).

### Holds

No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.


## Outcome

Implemented as framed (v5). `adapters/eds/alloy-bridge.js` forwards a non-array `decisionScopes` on its own key and the other three wrong-typed values under `invalidOptions` (structuredClone, before the hook); `connectors/alloy/connector.js` copies from `params.invalidOptions` only through the object gate, own properties, one read per key, and only if still non-conforming. Tests: `test/adobe-071-39-option-validation.test.js` (RED at base `8dfa408b`: 10 of 18 failed by assertion, the 8 guards green; all 18 green after the fix). `test/adobe-071-35-bridge-structured-clone.test.js` G35-c is edited (test only): its non-array drop is superseded. Full suite: only the accepted baseline failures (`adobe-compat-report` x2, `dom-chamber-host-prism`).

Mutation evidence (each alone, then reverted; all killed unless noted): scopes carry condition `!== undefined` (G39-a); render null check `!== undefined` (G39-a); truthiness instead of `!= null` for `type`, `documentUnloading`, `renderDecisions` (R39 bridge tests, falsy values); connector reads top-level `params.type`/`params.renderDecisions` (G39-c, G39-d); no still-non-conforming check for each of the three keys (G39-d2); no object gate (G39-d2 `null`); no array gate (killed after adding an array with own `type`/`renderDecisions` keys); no own-property check (G39-d2 inherited); double read (R39-6); always add `invalidOptions` (G39-b, G39-a); JSON clone instead of structuredClone for `type` and `decisionScopes` (R39-5). One equivalent mutant, not killable: the null check inside the `badScopes` ternary, because the carry condition `decisionScopes != null` already gates it (the carry condition mutant is killed).

Supersession: 071-35 G35-c's "non-array `decisionScopes` drop unchanged" and the "left open" top-level option residual (slice-35:98, :125) are closed here; the DONE slice-35 file is not edited.

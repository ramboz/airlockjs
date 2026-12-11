---
status: ready
frame_review: false
dependencies: [071-35]
last_verified: 2026-12-11
---

## Slice 071-39 — a non-conforming top-level `decisionScopes`, `renderDecisions`, `documentUnloading` or `type` reaches Alloy and is rejected, as in stock (R2, 071-35 residual)

**Goal:** (Status: ready; base `532f43c2b616967f6f8696ed6e191a61d67e7ef5` on `vendor-adobe`.) Source: C19 queue screen after 071-38, item R2, confirmed. Forward the four top-level `sendEvent` options the bridge consumes when their value is the wrong type, so Alloy's own validation rejects the call.

**Plain summary.** The page-facing `alloy("sendEvent", options)` bridge reads four options itself. For a wrong-typed value it silently drops or coerces it and the call goes through: a non-array `decisionScopes` is dropped, a non-boolean `renderDecisions` becomes `false`, a non-boolean `documentUnloading` is dropped, a non-string `type` is ignored. Stock validates every top-level field and rejects the call. The fix passes the wrong-typed value on to Alloy (the same way 071-29, 071-30 and 071-35 did for `personalization` and unknown options), so Alloy rejects it and the page sees a rejected promise. **Main tradeoff:** two small carry paths in the connector (`renderDecisions`, `type`, plus `documentUnloading`); no new message type, capability, contract or egress, and only rejections stock makes.

### Stock evidence (carried; pinned `a175b806`; the local alloy checkout at `d1bb94d9` is supporting only; nothing re-verified offline)

- Stock validates every `sendEvent` before the hook runs: `components/DataCollector/index.js:22-24`; `validateUserEventOptions.js:30-59` checks `type: string()`, `renderDecisions: boolean()`, `documentUnloading: boolean()`, `decisionScopes: arrayOf(string()).uniqueItems()` (slice-26:16, slice-35:16).
- `null` and `undefined` pass those validators (null-safe), so they are not rejections.

### Current behavior (cites at HEAD `532f43c2`)

1. `adapters/eds/alloy-bridge.js:166` `documentUnloading === true ? {...} : {}` drops any other value; `:167` `Array.isArray(decisionScopes) ? ... : {}` drops a non-array; `:155` a non-string `type` is ignored; `:171` `renderDecisions: renderDecisions === true` coerces.
2. `connectors/alloy/connector.js:401` hard-codes `renderDecisions: false`; `:414` carries only `documentUnloading === true`; `:456-457` already forwards a non-array `params.decisionScopes` as given (`rawScopes`); `:540` `UNKNOWN_OPTION_BLOCKED` stops `type` and `renderDecisions` coming back through `unknownOptions`.
3. 071-35 G35-c pinned the non-array `decisionScopes` drop as unchanged; this slice flips that pin.

### Decisions (settled here)

- **D1 — carry the value as given.** The bridge puts a wrong-typed value on the handle event under its own name (`decisionScopes`, `renderDecisions`, `documentUnloading`, `type`), copied with `structuredClone` like 071-35 (a function or Symbol throws `DataCloneError`, itself a rejection and what stock does for a non-validating value). The connector copies each onto the Alloy `sendEvent` options only when it is not a stock-valid value, so every accepted call is byte-for-byte unchanged.
- **D2 — "non-conforming" means.** `decisionScopes`: not `null`/`undefined` and not an array. `renderDecisions`, `documentUnloading`: not `null`/`undefined` and not a boolean. `type`: not `null`/`undefined` and not a string. An array with bad entries already reaches Alloy (connector `rawScopes`) and is unchanged.
- **D3 — only rejections stock makes.** An accepted option behaves as today: a boolean `renderDecisions` keeps its host-side meaning (the connector still sends `false`), a string `type` still seeds `xdm.eventType`, a boolean `documentUnloading` and an array `decisionScopes` are carried as now. `null` and `undefined` still pass.
- **D4 — hook order untouched.** The `onBeforeEventSend` hook still runs before the call reaches Alloy for these values (owner HOLD H3, order of hook and validation). `xdm` and `data` validation stays out of scope (HOLD H4).
- **D5 — lightweight decision.** Recorded under ADR-0060 in `docs/decisions/lightweight-decisions.md`, next to 071-35's `unknownOptions` entry; no ADR.

### Input classes and outcomes

| # | Case | Today | After | Pin |
|---|---|---|---|---|
| 1 | `decisionScopes` a string, number, boolean or object | dropped; call goes through | handle event carries it; fake Alloy rejects | R39-1 |
| 2 | `renderDecisions` a string, number or object | coerced to `false`; call goes through | Alloy options carry it; fake Alloy rejects | R39-2 |
| 3 | `documentUnloading` a string, number or object | dropped; call goes through | Alloy options carry it; fake Alloy rejects | R39-3 |
| 4 | `type` a number, boolean or object | ignored; call goes through | Alloy options carry it; fake Alloy rejects | R39-4 |
| 5 | `null`/`undefined` for each of the four | passes | unchanged | G39-a |
| 6 | valid values (array, booleans, string) | as today | unchanged, no extra key on Alloy options | G39-b |
| 7 | a function or Symbol for each | dropped or coerced | rejects with `DataCloneError`; hook and handle never run | R39-5 |

### Acceptance criteria (each fails at base by assertion)

Claim boundary as 071-35: the options the bridge hands to its handle and the connector hands to Alloy's `sendEvent` (a fake Alloy applying the carried stock rules). No real-SDK claim.

- **R39-1.** `alloy("sendEvent", { xdm: {}, decisionScopes: "s" })` (also `1`, `true`, `{}`): the handle event has `decisionScopes` equal to the value; through the connector the fake Alloy receives it and rejects. At base the key is absent.
- **R39-2.** A non-boolean `renderDecisions` reaches the handle event and the fake Alloy options unchanged and the call rejects. At base the handle event has `renderDecisions: false`.
- **R39-3.** A non-boolean `documentUnloading` reaches the handle event and the fake Alloy options and the call rejects. At base the key is absent.
- **R39-4.** A non-string `type` reaches the handle event and the fake Alloy options and the call rejects. At base it is absent.
- **R39-5.** A function or Symbol as any of the four rejects with `DataCloneError`; the hook never runs and the handle is not called. At base the call resolves.

### Guards (green before and after the fix; each mutation-killed, evidence stated in the Outcome)

- **G39-a** `null` and `undefined` for each of the four resolve and add no key on the handle event or Alloy options (kills a mutant that forwards any value `!== undefined`, i.e. drops the null check).
- **G39-b** a valid array `decisionScopes`, boolean `renderDecisions` and `documentUnloading`, string `type` behave as at base: handle event shape, `xdm.eventType` from `type`, `renderDecisions:false` to Alloy, `documentUnloading:true` carried only when `true` (kills mutants that forward valid values twice, that drop the type-to-`eventType` copy, or that stop coercing a boolean).
- **G39-c** the connector adds none of the new keys to Alloy options when `params` carries no non-conforming value (kills a mutant that always copies `params.type` or `params.renderDecisions`).
- **G39-d** the existing 071-35, 071-29 and 071-30 tests stay green, except the G35-c "non-array drop unchanged" assertion, which flips to R39-1 and is edited in the same commit as the fix.
- **G39-e** crash isolation and egress: `core/`, the worker and the seal have no diff.

### Files and lines to change (cites at HEAD `532f43c2`)

1. `adapters/eds/alloy-bridge.js`: `:155`, `:166-167`, `:171` forward the non-conforming value (D1, D2).
2. `connectors/alloy/connector.js`: after `:401` and `:414`, copy non-conforming `params.renderDecisions`, `params.documentUnloading`, `params.type` onto `options`; `:540` stays (the keys still never come from `unknownOptions`).
3. Tests: `test/adobe-071-39-option-validation.test.js` (RED first); edit the G35-c assertion in `test/adobe-071-35-bridge-structured-clone.test.js`.
4. Docs: this slice, the spec row, `CHANGELOG.md`, the lightweight-decisions entry, and slice-35 residual line "left open" marked fixed by 071-39.

### Residuals (out of scope)

1. `xdm`/`data` validation (owner HOLD H4) and hook-before-validation order (H3).
2. The real-SDK rejection text is unverified offline (live hold).

### Holds

No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

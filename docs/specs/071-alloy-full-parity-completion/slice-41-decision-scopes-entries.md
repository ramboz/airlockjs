---
status: done
frame_review: false
dependencies: [071-39]
last_verified: 2026-12-11
---

## Slice 071-41 — a function or Symbol entry in an array `decisionScopes` is rejected before the hook runs, as in stock (R1, 071-39 residual 2)

**Goal:** (Status: done; base `24744511b6a37ca2c205c99a0ba98101639d876f` on `vendor-adobe`.) Source: Opus queue screen after 071-40, item R1. Walk the array `decisionScopes` entries in the `alloy("sendEvent")` bridge so a function or Symbol entry rejects the call, as stock does.

**Plain summary.** `decisionScopes: [fn]` or `[Symbol()]` is turned into `[null]` by the bridge's JSON clone, and stock accepts `null` entries, so the call goes through. Stock's validator is `arrayOf(string())` and rejects a function or Symbol entry. The fix walks the entries (and anything nested in an object or array entry); for a function or Symbol it calls `structuredClone` on that value, which throws `DataCloneError` and rejects the call before the hook runs, like 071-39 R39-5. It does not `structuredClone` the whole array, because that would also reject Proxy arrays and Proxy entries, which stock accepts and 071-35 pins as accepted. The payload still comes from the JSON clone, so the bytes sent for valid arrays do not change. `[undefined]` is not a divergence (it becomes `null`, which stock accepts) and is not rejected. **Main tradeoff:** one extra walk per call with an array; no new message type, capability, contract or egress, and only a rejection stock makes.

### Stock evidence (supporting only; carried from slice-39:16 and :29)

- Stock validates `decisionScopes: arrayOf(string()).uniqueItems()`, null-safe, before the hook runs. A function or Symbol entry fails `string()`; `[null]` passes.

### Current behavior (cites at HEAD `24744511`)

1. `adapters/eds/alloy-bridge.js:75` `clone` is `JSON.parse(JSON.stringify(x))`; `:174` sends `clone(decisionScopes)` for an array, turning function, Symbol and `undefined` entries into `null`.
2. 071-39 D2 and residual 2 (slice-39:29, :81) left this open.

### Decisions (settled here)

- **D1 — walk, don't clone the whole array.** For an array `decisionScopes`, walk entries by index and, for object or array entries, their own enumerable keys recursively (a visited set guards cycles). On the first function or Symbol, call `structuredClone(thatValue)` so the `DataCloneError` matches R39-5. This runs before the hook; hook and handle never run. Holes and `undefined` are skipped. The payload stays `clone(decisionScopes)`, so G39-b's request bytes do not change.
- **D2 — `undefined` and holes are not rejected.** The entry becomes `null` in the payload, which stock accepts.
- **D3 — scope.** Only a function or Symbol entry, or one nested inside an object or array entry, is newly rejected. A Proxy array or Proxy entry is walked like a plain one and is not rejected (stock accepts it; alloy-bridge.js:77-79, 071-35 test :173). Plain numbers and plain objects already reach Alloy through the JSON clone and are unchanged. *Corrected by 071-42:* entries JSON rewrites into something stock accepts (`NaN`/`Infinity` to `null`; a `Date`, `toJSON`-string object or boxed `String` to a string) were not covered here and are handled in [071-42](slice-42-decision-scopes-json-lossy.md).
- **D4 — hook order untouched** (owner HOLD H3), and `xdm`/`data` validation stays out of scope (H4).
- **D5 — lightweight decision.** Recorded under ADR-0060 in `docs/decisions/lightweight-decisions.md`, next to 071-39's entry; no ADR.

### Input classes and outcomes

| # | Case | Today | After | Pin |
|---|---|---|---|---|
| 1 | `decisionScopes` array with a function or Symbol entry (alone, first, last) | `null` entry; call goes through | rejects `DataCloneError`; hook and handle never run | R41-1 |
| 2 | array with an object or array entry holding a function (`{k:fn}`, `[[fn]]`) | goes through | rejects `DataCloneError` | R41-2 |
| 3 | `[undefined]`, sparse `[, "a"]`, strings, `""`, `null`, `[]` | as shown | unchanged: JSON payload (`undefined` to `null`) | G41-a |
| 4 | `null`/`undefined` scopes; valid array with other options | as shown | unchanged bytes | G41-b |
| 5 | non-array function or Symbol `decisionScopes` | rejects (071-39) | unchanged | G41-c |
| 6 | Proxy array or Proxy entry | goes through | unchanged | G41-e |

### Acceptance criteria (R fails at base by assertion)

- **R41-1.** `alloy("sendEvent", { xdm: {}, decisionScopes: [fn] })` (also `[Symbol()]`, `["a", x]`, `[x, "a"]`) rejects with `DataCloneError`; the `onBeforeEventSend` hook is not called and the handle gets nothing. At base the call resolves.
- **R41-2.** `decisionScopes: ["a", { k: fn }]` and `[[fn]]` reject with `DataCloneError`. At base it resolves.
- **G41-a.** `[undefined]`, sparse `[, "a"]`, `["a", "", null, undefined]` and `[]` resolve; payloads are `[null]`, `[null, "a"]`, `["a", "", null, null]` and `[]`. Positive control: a valid `["a"]` with a hook set calls the hook once.
- **G41-b.** `decisionScopes: null` and `undefined` carry no key; the serialized event for `{decisionScopes:["a",""], renderDecisions:true, documentUnloading:true, type:"t"}` is byte-identical to base.
- **G41-c.** a function or Symbol as a non-array `decisionScopes` still rejects `DataCloneError`.
- **G41-e.** `new Proxy(["a"], {})` resolves with payload `["a"]`, and `["a", new Proxy({}, {})]` resolves too.
- **G41-d.** the 071-35 and 071-39 tests stay green; `core/`, the worker and the seal have no diff.

### Listed mutations (each alone, then reverted; each must be killed)

1. Drop the walk (R41-1, R41-2).
2. Reject only functions, not Symbols (Symbol case of R41-1).
3. Do not recurse into nested entries (R41-2).
4. `structuredClone` the whole array instead of walking (G41-e).
5. Reject `undefined` entries or holes (G41-a).
6. Run the walk after the hook (R41-1 hook assertion).

### Files to change

1. `adapters/eds/alloy-bridge.js`: walk near `:150`, before the hook.
2. Tests: `test/adobe-071-41-decision-scopes-entries.test.js` (RED first).
3. Docs: this slice, the spec row, `CHANGELOG.md`, the lightweight-decisions entry, slice-39 residual 2 (`[fn]`/`[Symbol()]` marked "fixed by 071-41", `[undefined]` marked "closed: not a divergence (D2)").

### Residuals (out of scope)

1. `xdm`/`data` validation (H4), hook-before-validation order (H3).
2. The real-SDK rejection text is unverified offline (live hold).

### Holds

No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

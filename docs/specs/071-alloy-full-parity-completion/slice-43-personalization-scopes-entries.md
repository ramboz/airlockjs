---
status: done
frame_review: false
dependencies: [071-42]
last_verified: 2026-12-11
---

## Slice 071-43 — `personalization.decisionScopes` / `surfaces` entries are not rewritten by the JSON fallback, and a `decisionContext` stock accepts always resolves (R1, R2; 071-41/071-42 gap on the nested keys)

**Goal:** (Status: done; base `6ba4f82ad79ba4d1639e1dc7a627c9870c652efd` on `vendor-adobe`.) Source: Opus queue screen R1 and its companion R2. Make the nested `personalization.decisionScopes` / `surfaces` arrays behave like the top-level `decisionScopes` (071-41/071-42), and make a `decisionContext` stock accepts never throw in the bridge.

**Plain summary.** Today an array `personalization.decisionScopes` or `surfaces` that `structuredClone` cannot copy (it holds a function, a Symbol or a Proxy) falls back to the JSON clone. That clone rewrites entries stock rejects into entries stock accepts: a function or Symbol entry becomes `null`; a Proxy array holding `NaN`, a `Date` or a boxed `String` becomes `null` or a string. Stock rejects every one of these, so the call must reject too (the top-level forms already do). Separately, a `decisionContext` that holds a function or Symbol **and** a BigInt or a cycle makes both `structuredClone` and the JSON fallback throw, so the call rejects with a `TypeError` where stock accepts it. The fix: reject function/Symbol entries up front (`DataCloneError`, before the hook), copy a Proxy array per entry instead of through JSON, and give `decisionContext` a fallback that drops function and Symbol values and then uses `structuredClone`. **Main tradeoff:** one extra scan per call; no new message type, capability, contract or egress. Arrays that `structuredClone` already copies keep byte-identical payloads.

### Current behavior (cites at HEAD `6ba4f82a`)

1. `adapters/eds/alloy-bridge.js:82` `lenient` = `structuredClone`, else the JSON `clone`.
2. `:121` (`clonePersonalization`): `FLAG_KEYS` value -> `opaque(v) ? structuredClone(v) : lenient(v)`. `opaque` checks the value only, not its entries. So `decisionScopes:["a", () => {}]` becomes `["a", null]`, and a Proxy array goes through the JSON clone whole.
3. `:122` `decisionContext` uses `lenient`; a function plus a BigInt or a cycle makes both copies throw (`TypeError`).
4. `connectors/alloy/connector.js:458-461` / `:546-547` forward the list to Alloy as given, so a `null` entry passes the null-safe validator.
5. slice-35:57 recorded the unclonable-element-to-`null` case as a "pre-existing gap, no AC" on the premise that it "passes in both". That premise is wrong: stock `string()` rejects a function.

### Decisions (settled here)

- **D1 — entries rejected up front.** For an array `decisionScopes` / `surfaces` value, `rejectOpaqueEntries(v)` runs first (`DataCloneError` for a function or Symbol entry, nested or not), before the hook, like 071-41.
- **D2 — keep `structuredClone` when it works.** The whole array is copied with `structuredClone`; every array it accepts keeps today's payload (holes, `undefined`, `NaN`, `Date` as given). Only when it throws (a Proxy array or Proxy entry) does the per-entry copy run.
- **D3 — per-entry fallback.** `rejectOpaqueEntries` and the copy each read the entries (`Array.from` for the copy); a throwing Proxy `get` trap rethrows the trap error, as in stock. `undefined` stays `undefined` (not `null`, which would bring in the `[undefined, null]` -> `[null, null]` `uniqueItems` residual of 071-42), `null` and strings stay, every other entry goes through `lenient` in a try/catch. A non-string entry whose copy throws, or comes out `null` or a string (Proxy around a `Date`, `toJSON` object), is sent as `{}` so Alloy still rejects it.
- **D4 — `decisionContext` fallback.** When `structuredClone` throws, a copy drops function and Symbol values (object keys removed, array slots `null`, as the JSON copy did), keeps cycles (identity map), copies every other node with `structuredClone` where it can, rebuilds a Proxy or other uncopyable object from its own enumerable keys, and finishes with `structuredClone`. If that final copy throws (a plain value nested deeper than `structuredClone` allows, about 1958 levels, which the JSON copy handles up to about 6000), it falls back to the old JSON `clone(v)`, never `{}`, so a plain deep value resolves as at base. The call resolves for every value stock accepts, except the exceptions in residuals 0a and 0b (a value deeper than about 1958 levels that also holds a BigInt or a Proxy around a `Date`; a revoked Proxy or throwing getter); a throwing Proxy `get` trap rethrows the trap error. A function or Symbol `decisionContext` itself is dropped as today. **Reversed by [071-45](slice-45-personalization-options-shape.md) (R2): it now rejects.** The cycle premises here (rows 8 and 13, "keeps cycles") hold at the validator stage only; stock's run stage rejects a cycle through plain objects or arrays (071-45 residual 5).
- **D4b — type-changing fallback for object and array flag values.** For a `FLAG_KEYS` value that is an object or an array (a non-array `decisionScopes`/`surfaces` value included), when its `lenient` copy changes type (becomes a primitive or `null`, or changes array-ness via `toJSON`, e.g. a Proxy around a `toJSON` object), it is sent as `{}`, which Alloy's `boolean()` / `arrayOf` still reject, as stock does. Plain objects and values `structuredClone` copies are unchanged.
- **D5 — not divergences.** Top-level `decisionScopes` (071-39/41/42), `xdm`/`data` and hook order (H3, H4) are untouched.
- **D6 — lightweight decision** under ADR-0060 in `docs/decisions/lightweight-decisions.md`; the slice-35 Rule and the slice-35 residuals (`Left open`) now point at 071-43.

### Input classes and outcomes

| # | Case | Today | After | Pin |
|---|---|---|---|---|
| 1 | function, Symbol or nested-opaque entry in `decisionScopes` / `surfaces` | `null` entry; resolves | `DataCloneError`, hook not run, nothing sent | R43-1 |
| 2 | Proxy array holding `NaN`, `Date`, boxed `String` | `null`, string | number, `Date`, object | R43-2 |
| 3 | entry that is a Proxy around a `Date`, `toJSON` object or toJSON-null object | throws or string/`null` | `{}` or object, never `null`/string | R43-3 |
| 4 | `undefined` in a Proxy array | `null` | `undefined` | R43-4 |
| 5 | Proxy array of strings, Proxy entry | accepted | unchanged | G43-a |
| 6 | clean arrays (holes, `undefined`, `NaN`, `Date`, numbers) | `structuredClone` payload | byte-identical | G43-b |
| 7 | `decisionContext` with function/Symbol and BigInt | `TypeError` | resolves; opaque dropped, BigInt kept | R43-5 |
| 8 | `decisionContext` with function and a cycle | `TypeError` | resolves; cycle kept | R43-6 |
| 9 | `decisionContext` = Proxy around a `Date` | `TypeError` | resolves to an object | R43-7 |
| 10 | nested opaque in arrays/objects beside a BigInt | `TypeError` | resolves | R43-8 |
| 11 | existing `decisionContext` rows | as pinned in 071-35 | unchanged | G43-c |
| 12 | object or array flag/`decisionScopes`/`surfaces` object whose JSON copy is a primitive, `null` or array (`toJSON`), including an array carrying `toJSON` | `true`/`false`/`["a"]`/`null` (connector drops it); resolves | `{}`; Alloy rejects | R43-9 |
| 13 | Proxy beside a BigInt, a function or a cycle; Proxy as the whole `decisionContext` | `TypeError` | rebuilt `{a:1}`; cycle kept | R43-10 |
| 15 | plain `decisionContext` nested 2000 deep, with or without a function | resolves (JSON) | resolves, depth kept (JSON fallback after `structuredClone` throws) | R43-12 |
| 14 | `decisionContext` with a function plus `Date`, `NaN`, `Map`, `Set` | JSON: string, `null`, `{}`, `{}` | kept as given (payload change, D4; R35-7 still holds: it checks `k`, `f`, `s`, `c`) | R43-11 |

### Acceptance criteria (R fails at base by assertion; no assertion stringifies a value that may hold a Symbol)

- **R43-1.** `{decisionScopes|surfaces:["a", bad]}` with `bad` a function, a Symbol, `{f:fn}` or `[Symbol]` rejects with `name` `DataCloneError`; the hook is not called; nothing is sent.
- **R43-2.** `new Proxy([NaN], {})`, `new Proxy([new Date(0)], {})`, `new Proxy([new String("a")], {})` reach the handle as a number, a `Date` and a non-null object (both keys).
- **R43-3.** (both keys) `new Proxy(["a", e], {})` with `e` a Proxy around a `Date`, a Proxy around a `toJSON`-string object, or a Proxy around a `toJSON`-null object resolves; entry 1 is a non-null object.
- **R43-4.** (both keys) `new Proxy(["a", undefined, null], {})` reaches the handle with length 3, `undefined` at 1, `null` at 2.
- **R43-9.** `{defaultPersonalizationEnabled:{toJSON:()=>true}}`, `{sendDisplayEvent:Proxy({toJSON(){return false}})}`, `{includeRenderedPropositions:Proxy({toJSON:()=>true})}`, `{decisionScopes:{toJSON:()=>["a"]}}`, `{decisionScopes:{toJSON:()=>null}}`, `{sendDisplayEvent:Proxy({toJSON(){return null}})}`, and `decisionScopes`/`surfaces` as a Proxy around a class whose `toJSON` returns `["a"]` resolve with a non-null, non-array object at that key (not a boolean, `null` or array).
- **R43-10.** `{p:Proxy({a:1}), b:1n}` -> `p` deep-equals `{a:1}`, `b===1n`; `{f:fn, p:Proxy({a:1})}` -> `p` is `{a:1}`; a Proxy `decisionContext` -> `{a:1}`; a Proxy plus a self-cycle -> `p` is `{a:1}` and `self` is the copy itself (cycle preserved). A `{}` fallback fails all of these.
- **R43-11.** `{f(){}, d:Date, n:NaN, m:Map, s:Set}` keeps `d` a `Date`, `n` `NaN`, `m` a `Map`, `s` a `Set`.
- **G43-a.** `new Proxy(["a"], {})` and `new Proxy(["a", new Proxy({k:"x"}, {})], {})` resolve with `["a"]` and `["a",{k:"x"}]` (G35-k stays green).
- **G43-b.** `["a","",null,undefined]`, `[,"a"]` (hole kept) and `[NaN, new Date(0), 5, {k:1}]` keep their `structuredClone` payloads; the serialized `personalization` of a clean `{decisionScopes, surfaces, decisionContext}` is byte-identical to base.
- **R43-5.** `decisionContext:{f:fn|Symbol, b:1n, k:1}` resolves; `f` is absent, `b` is `1n`, `k` is 1.
- **R43-6.** `decisionContext` holding a function and a self-cycle resolves; `f` is absent, `self` is the copy itself.
- **R43-7.** `decisionContext: new Proxy(new Date(0), {})` resolves to a non-null object.
- **R43-8.** `{list:[fn, 2n, {g:Symbol, h:3}], d:new Date(0)}` resolves; `list` has length 3, `list[0]` is `null`, `list[1]` is `2n`, `list[2]` is `{h:3}`, `d` is a `Date`.
- **G43-c.** `{f(){}, k:1}` -> `{k:1}`; plain data is byte-identical; BigInt and cycle without a function are kept; a function or Symbol `decisionContext` is dropped.
- **G43-d.** the 071-35, 071-39, 071-41 and 071-42 tests stay green; `core/`, the worker and the seal have no diff.

### Listed mutations (each alone, then reverted; run at the final commit)

| # | Mutation | Expected killer | Result |
|---|---|---|---|
| M1 | `scopeListClone` replaced by whole-array `structuredClone`-else-`lenient` (no opaque-entry walk, no per-entry copy) | R43-1 | KILLED: R43-1, R43-2, R43-3, R43-4 (R43-1 alone kills the walk-skip form, see M2) |
| M2 | skip `rejectOpaqueEntries` (M2b: for `surfaces` only) | R43-1 | KILLED: R43-1 (both forms) |
| M3 | whole-array `lenient` (no per-entry fallback) | R43-2, R43-3, R43-4 | KILLED: R43-2, R43-3, R43-4 |
| M4 | whole-array JSON `clone` always | G43-b, R43-2 | KILLED: G43-b, R43-2, R43-3, R43-4, 071-35 R35-3, 071-42 R42-1 |
| M5 | per-entry always (no `structuredClone` first) | G43-b (holes) | KILLED: G43-b |
| M6 | `undefined` entry mapped to `null` | R43-4 | KILLED: R43-4 |
| M7 | no `null`/string -> `{}` mapping | R43-3 | KILLED: R43-3 |
| M8 | per-entry catch returns `null` | R43-3 | KILLED: R43-3 |
| M9 | `decisionContext` fallback keeps function values | R43-5, R43-8 | KILLED: R43-5, R43-6, R43-8, R43-10, R43-11, G43-c, 071-35 R35-7 |
| M10 | `decisionContext` fallback without the cycle map | R43-6 (stack overflow or lost identity) | KILLED: R43-6, R43-10 |
| M11 | array slot of a dropped function becomes `undefined` instead of `null` | R43-8 (`list[0]` null, length 3) | KILLED: R43-8 |
| M12a | final fallback `{}` instead of the JSON `clone(v)` after the stripped `structuredClone` throws | R43-12 | KILLED: R43-12 (the guard is reachable for a plain value nested deeper than `structuredClone` allows) |
| M12b | Proxy replaced by `{}` instead of rebuilt from its keys | R43-10 | KILLED: R43-5, R43-6, R43-8, R43-10, R43-11, G43-c, 071-35 R35-7 (mutant drops all key copying, a coarser form than a Proxy-only `{}`) |
| M13 | `decisionContext` fallback finishes with JSON `clone` | R43-5 (BigInt) | KILLED: R43-5, R43-6, R43-8, R43-10, R43-11 |
| M14 | no type-change guard for flag values | R43-9 | KILLED: R43-9 |
| M14b | type-change guard without the `null` arm | R43-9 (`toJSON` returning `null` cases) | KILLED: R43-9 |
| M16 | no JSON fallback after the stripped `structuredClone` (rethrow) | R43-12 | KILLED: R43-12 |
| M17 | type-change guard compares `Array.isArray(c)` only, without the `!== Array.isArray(v)` array-ness comparison (array with `toJSON`) | R43-9 | SURVIVED (77/77): equivalent at the Alloy outcome (`boolean()` rejects both), but observable at the handle: a plain `[1,2]` passed as `sendDisplayEvent` reaches the handle as `{}` under M17 versus `[1,2]` at HEAD. No test pins the handle payload for a plain array flag value; kept as a known gap, not claimed equivalent. |
| M15 | `decisionContext` fallback JSON-ifies `Date`/`NaN`/`Map` (no node-level `structuredClone`) | R43-11 | KILLED: R43-8, R43-11 |

### Files to change

1. `adapters/eds/alloy-bridge.js`: `clonePersonalization` and the helpers near `:82`.
2. Tests: `test/adobe-071-43-personalization-scopes.test.js` (RED first).
3. Docs: this slice, the spec row, `CHANGELOG.md`, the lightweight-decisions entry, slice-35 Rule/residual.

### Residuals (out of scope)

0. **Quadratic retry cost.** `stripOpaque` retries `structuredClone` at every level of a value that must be rebuilt, so any `decisionContext` that holds a function or Symbol, or is deeper than about 1958 levels (not only Proxy ones), costs O(depth^2). Measured: about 750 ms at 5000 deep on HEAD versus about 2 ms at base. Accepted: the bound is the JS stack (roughly 5000 levels) and the path only runs for values that already failed `structuredClone`; a single strip-then-clone pass would change which nodes keep their type.
0a. **Closed by [071-45](slice-45-personalization-options-shape.md) (`stripOpaque` is returned directly).** Was: **deep value still rejects, as at base.** Past about 1958 levels, a `decisionContext` whose leaf holds a function together with a BigInt, or a Proxy around a `Date`, still throws `TypeError` (the JSON fallback cannot copy a BigInt or the Proxy). Exception to D4. A possible follow-up is returning `stripOpaque(...)` directly, without the final `structuredClone`; a mutant doing that survives all 77 tests, so it is not pinned.
0b. **Closed by [071-45](slice-45-personalization-options-shape.md) as parity at stock's run stage (non-cyclic inputs).** Stock rejects these at run (RulesEngine `flattenObject`), not in the validator. Was: **pre-existing, unchanged.** `decisionContext` holding a revoked Proxy (`{r:revokedProxy, f}`) or a throwing getter (`{get g(){throw}, f}`) still rejects, as at base; stock accepts both. Exception to D4.

1. **CLOSED by 071-44** (stock's `isUnique` keys on `String(item)`, retained copies cited in slice-44; the top-level path now keeps `undefined`). Original text: **Unverified, next release live check.** `[undefined, null]` through any JSON-cloned path may be coerced into `[null, null]`, which a `uniqueItems()` check could reject while stock sees them as distinct (071-42 residual 1). The personalization path keeps `undefined`, so it is not affected here.
2. A `decisionContext` object the fallback must rebuild from its own enumerable keys (a Proxy around a `Date`, a `Map` inside a Proxy) loses its internal slots: stock sees the original, Alloy sees a plain object. Stock accepts both (`isObject` only), so the call resolves in both; the payload bytes can differ.
3. The real-SDK rejection text is unverified offline (live hold).

### Holds

No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

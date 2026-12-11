---
status: done
frame_review: false
dependencies: [071-41]
last_verified: 2026-12-11
---

## Slice 071-42 — a JSON-lossy entry in an array `decisionScopes` reaches Alloy as given, so it is rejected as in stock (R1; corrects 071-41 D3)

**Goal:** (Status: done; base `eaabc25286e4d08506cde262f63e4d07abdeebad` on `vendor-adobe`.) Source: Opus queue screen R1. Send the `lenient` (structuredClone) copy of an array `decisionScopes` entry by entry, so entries the JSON clone rewrites into something stock accepts are rejected by Alloy.

**Plain summary.** 071-41 D3 said other non-string entries reach Alloy through the JSON clone. That is true for ordinary numbers and plain objects, but not for entries JSON rewrites: `NaN`, `Infinity`, `-Infinity` become `null` (stock accepts `null`); a `Date`, an object whose `toJSON` returns a string, and a boxed `new String("a")` become strings (stock rejects the originals: `typeof` is `"object"`). The bridge already forwards `personalization.decisionScopes` with `structuredClone`, so `personalization:{decisionScopes:[NaN]}` rejects while the top-level form resolves. The fix reuses the same `lenient` copy, entry by entry, for the top-level array  Arrays of strings, `null` and `undefined` give the same bytes as before. The copy is per entry, and `lenient` falls back to the JSON clone only for an entry `structuredClone` throws on, so Proxy arrays and entries stay accepted without being coerced. **Main tradeoff:** one extra scan per call; no new message type, capability, contract or egress, and only a rejection stock makes.

### Current behavior (cites at HEAD `eaabc252`)

1. `adapters/eds/alloy-bridge.js:75` `clone` is a JSON round-trip; `:190` sends `clone(decisionScopes)` for an array.
2. `:84-94` / `:171` (the 071-41 walk) reject only functions and Symbols.
3. `connectors/alloy/connector.js:460-472` forwards the raw list to Alloy.
4. `:80` (`FLAG_KEYS`), `:106` (`if (FLAG_KEYS.has(k)) out[k] = opaque(v) ? structuredClone(v) : lenient(v);`) and `:164` (`clonePersonalization`) already forward `personalization.decisionScopes` via `lenient`: the bridge is inconsistent with itself.

### Decisions (settled here)

- **D1 — per-entry copy.** After the 071-41 walk passes, the entries are read once and copied: `undefined` and holes become `null`, `null` and strings stay as they are, every other entry goes through `lenient`. An array of strings, `null` and `undefined` therefore has the same bytes as the JSON clone; G39-b, G41-a and G41-b do not change.
- **D2 — Proxy fallback per entry only.** The copy is per entry, so a Proxy array is accepted without the whole-array JSON fallback (which would coerce `NaN`, `Date` and boxed `String` inside it). `lenient` falls back to the JSON clone for an entry `structuredClone` throws on (a Proxy, or an object holding a WeakMap); if that fallback throws or yields `null` or a string (a Proxy around a `Date` or a `toJSON` object), the entry is sent as `{}`, still an object to stock. Entries are read once. 071-35 `:173` and G41-e stay accepted.
- **D3 — not divergences.** A BigInt entry: at base `JSON.stringify` throws a `TypeError` from `clone` after the hook; with the fix it reaches Alloy as given and is rejected there, as in stock. Plain numbers or objects reach Alloy and are rejected there; guards only.
- **D4 — hook order untouched** (H3); `xdm`/`data` validation out of scope (H4).
- **D5 — lightweight decision** under ADR-0060 in `docs/decisions/lightweight-decisions.md`; 071-41 D3 wording corrected to point here.

### Input classes and outcomes

| # | Case | Today | After | Pin |
|---|---|---|---|---|
| 1 | `NaN`, `Infinity`, `-Infinity` entry | `null` in payload | number in payload | R42-1 |
| 2 | `Date` entry | string | `Date` | R42-2 |
| 3 | prototype `toJSON` returning a string | string | object | R42-3 |
| 4 | boxed `String` | string | object | R42-4 |
| 5 | hook and send for such an array | run | unchanged: hook once, one send | R42-5 |
| 6 | strings, `""`, `null`, `undefined`, holes, `[]` | JSON payload | unchanged | G42-a |
| 7 | Proxy array or entry (clean) | accepted | unchanged | G42-b |
| 7b | Proxy array holding `NaN`, `Date`, boxed `String` | coerced to `null`/string | number, `Date`, object | R42-6 |
| 8 | function or Symbol entry | `DataCloneError` (071-41) | unchanged | G42-c |
| 9 | BigInt | `TypeError` after the hook | reaches Alloy as a bigint | G42-d |
| 9b | plain number, plain object | reach Alloy | unchanged | G42-d |
| 10 | `{decisionScopes:["a",""],...}` bytes | as shown | byte-identical | G42-e |

### Acceptance criteria (R fails at base by assertion)

- **R42-1.** `decisionScopes: [NaN]`, `["a", Infinity]`, `[-Infinity, "a"]` reach the handle with the numbers intact (not `null`). At base they are `null`.
- **R42-2.** `[new Date(0)]` reaches the handle as a `Date`. At base a string.
- **R42-3.** `["a", new Tagged()]` (class with prototype `toJSON` returning a string) reaches the handle with an object entry. At base a string.
- **R42-4.** `[new String("a")]` reaches the handle with an object entry. At base a string.
- **R42-5.** For `[NaN]` with a hook set, the hook runs once and one event is sent.
- **G42-a.** `["a","",null,undefined]`, `[,"a"]`, `[undefined]`, `[]` give payloads `["a","",null,null]`, `[null,"a"]`, `[null]`, `[]`.
- **R42-7.** `[new Proxy(new Tagged(), {})]`, a class instance with a `WeakMap` field and a prototype `toJSON` returning a string, and `[new Proxy(new Date(0), {})]` reach the handle as non-null objects; none throws after the hook. At base the first two are strings and the third throws.
- **R42-6.** `new Proxy([NaN], {})`, `new Proxy([new Date(0)], {})` and `new Proxy([new String("a")], {})` reach the handle as a number, a `Date` and an object. At base (and with a whole-array `lenient`) they are `null`, a string and a string.
- **G42-b.** `new Proxy(["a"], {})`, `["a", new Proxy({}, {})]` and `[NaN, new Proxy({}, {})]` resolve; the payloads are `["a"]`, `["a", {}]` and `[NaN, {}]`.
- **G42-c.** `[NaN, fn]` and `[NaN, Symbol()]` still reject `DataCloneError`.
- **G42-d.** `[1n]` reaches the handle as `1n`; `[5, {k:1}]` reaches the handle as given.
- **G42-e.** the serialized event for `{decisionScopes:["a",""], renderDecisions:true, documentUnloading:true, type:"t"}` is byte-identical to base.
- **G42-f.** the 071-35, 071-39 and 071-41 tests stay green; `core/`, the worker and the seal have no diff.

### Listed mutations (each alone, then reverted; all killed, run at the final commit)

| # | Mutation | Killed by |
|---|---|---|
| M1 | per-entry `clone` instead of `lenient` | R42-1, R42-2, R42-6 |
| M2 | `lenient` only for numbers | R42-2, R42-6, G42-d |
| M3 | `lenient` only for objects | R42-1, R42-5, R42-6 |
| M4 | `structuredClone` with no fallback (try/catch kept) | G42-b (`["a", Proxy({k:"x"})]`) |
| M4b | whole-array `lenient` | G41-a, R42-6, R42-7 |
| M5 | `undefined` entry left as `undefined` | G41-a, G42-a |
| M6 | holes kept (`slice` instead of `Array.from`) | G41-a, G42-a |
| M7 | no `null`/string to `{}` mapping | R42-7 (`Proxy(Nul)`, `Proxy(Tagged)`) |
| M8 | catch returns `null` | R42-7 (`Proxy(Date)`) |
| M9 | entries read through the original array, not the copy | G41-a, G42-a |

No equivalent mutants remain: the former "lenient only when lossy" gate was removed because an array of strings, `null` and `undefined` maps to the same bytes as the JSON clone.

### Files to change

1. `adapters/eds/alloy-bridge.js`: choose the copy near `:171` / `:190`.
2. Tests: `test/adobe-071-42-decision-scopes-json-lossy.test.js` (RED first).
3. Docs: this slice, the spec row, `CHANGELOG.md`, the lightweight-decisions entry, 071-41 D3 wording.

### Residuals (out of scope)

1. **CLOSED by 071-44** (stock's `isUnique` keys on `String(item)`, retained copies cited in slice-44; the top-level path now keeps `undefined`). Original text: **Unverified, next release live check.** The reverse case `[undefined, null]` becomes `[null, null]` through the JSON clone, which a `uniqueItems()` check may reject while stock sees `undefined` and `null` as distinct. The pinned stock source is not available locally and is not downloaded; behavior is unchanged and the G41-a payload pin stays.
2. The real-SDK rejection text is unverified offline (live hold).

### Holds

No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

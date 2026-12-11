---
status: ready
frame_review: true
dependencies: [071-45]
last_verified: 2026-12-11
---

## Slice 071-46 — a `decisionContext` stock rejects also rejects when the failing object is reached again, or sits on a non-index array key (071-45 residuals 8 and 6)

**Goal:** (Status: ready; base `922379a4a88fb2058f490dc347f311a67090411a` on `vendor-adobe`.) Source: Opus queue screen after 071-45 (`queue-screen-071-45.md`, sha256 prefix `3e278a32`), item "Slice 071-46". Authority: the spec-071 parity bar (make every rejection stock does make). Holds H1, H3, H4/H4b, H5, H6 are not touched.

**Plain summary.** Two inputs that stock rejects still resolve in the bridge. Both live in `stripOpaque` in `adapters/eds/alloy-bridge.js`.
1. **Shared object (residual 8).** A `decisionContext` such as `{a: np, b: s}` holds a null-proto object `np` that points at an object `s` with a throwing getter. Stock never reads inside `np` (it is a leaf), but it does read `s` through `b`, and rejects. We walk `s` first inside `np`, hit the throw, and `np`'s frame swallows it. The half-built copy of `s` stays in the shared `seen` map, so `b: s` reuses it and resolves. Fix: a frame that catches an error removes its half-built entry from `seen`, so a later reference walks the object again and fails as in stock. This also makes every later reference to a swallowed leaf get the same fallback copy instead of a partial one.
2. **Array extra keys (residual 6).** Stock's `flattenObject` walks `Object.keys`, which includes non-index own keys of an array. The rebuild only walks indices, so a throwing getter on `arr.x` (or on a `Proxy([])` wrapping one) is never read. Fix: after the index loop, also copy own enumerable non-index keys, with the same opaque-drop rule as object keys. `structuredClone` already keeps these keys on the success path, so only the rebuild path changes.

**Main tradeoff:** one extra `Object.keys` pass on arrays that `structuredClone` already failed on, and one `Map.delete` on a frame that already threw. The new rejections are plain rethrows of the error the read produced, so there is no new message. No new type, capability, contract or egress; `core/`, the worker, the seal and the connector have no diff.

### Stock evidence (two retained local copies, executed in node)

(N) = `probes/alloy-worker/node_modules/@adobe/alloy-core/src` (1.2.2). (O) = `~/Projects/misc/alloy/src` (2.21.1). Harness (scratch, not committed): feed `{ xdm: {}, personalization: { decisionContext } }` to each copy's `components/DataCollector/validateUserEventOptions.js` default export (called as `v({ options })`), then `{ type: "x", ...validated.personalization.decisionContext }` to its `utils/flattenObject.js`, the call RulesEngine makes through the context provider (see 071-45 "Stock evidence"). `flattenObject` is `Object.keys(obj).forEach((key) => { if (isPlainObject(obj[key]) || Array.isArray(obj[key])) flattenObject(obj[key], …) else result[…] = obj[key] })` (`utils/flattenObject.js:17-27` in both copies; `isPlainObject` is `Object.getPrototypeOf(obj) === Object.prototype`), so an array is descended over `Object.keys` (indices **and** other own enumerable keys), a null-proto object is a leaf that is never read, and a shared reference is read again at every path.

**Executed verdicts** (N = O on every row):

| Input (`decisionContext`) | Stock |
|---|---|
| `{a: np, b: s}`, `np` null-proto with `np.s = s`, `s` own throwing enumerable getter | REJECT (run: "g") |
| `{a: np, b: [s]}` | REJECT (run) |
| `{a: np, b: s, c: np2}` (`np2.s = s`) | REJECT (run) |
| `{b: s, a: np}` | REJECT (run) |
| `{a: np, b: np2}` (both only reach `s` through a leaf) | RESOLVE |
| `{a: npk, b: npk}`, `npk` null-proto `{k: 1, s}` (shared swallowed leaf) | RESOLVE |
| `{a: cyc, b: cyc}`, `cyc` a null-proto self cycle | RESOLVE |
| `{arr: A}`, `A` an array with an own enumerable throwing getter `x` | REJECT (run) |
| `{arr: Proxy(A)}` | REJECT (run) |
| `{arr: A'}` with the throwing getter under key `"4294967295"` (a non-index key) | REJECT (run) |
| `{o: {list: [1, {arr: A}]}}` | REJECT (run) |
| `{arr: [1]}` with `x: 5n` and `f(){}` non-index values, and `{arr: [1]}` with `x: 7` | RESOLVE |
| `decisionContext = A` at the root | REJECT in the validator ("Expected an object"); the bridge keeps forwarding root arrays (071-35, untouched here; residual 4) |

### Current behavior (cites at base `922379a4`, `adapters/eds/alloy-bridge.js`)

1. `:136-157` `stripOpaque` sets `seen.set(v, out)` before walking (`:146`) and never removes it, so the `catch` at `:154-158` (a leaf swallows the error and returns `clone(v)` or `{}`; a non-leaf rethrows) leaves the half-built `out` in `seen`. A later reference to that object returns the partial copy (`:138` `if (seen.has(v)) return seen.get(v);`).
2. `:147-148` the array branch only walks indices `0..length-1`; own non-index keys are ignored by the rebuild.

### Decisions

- **D1 — release the entry on error.** First statement of the `catch` in `stripOpaque`: `seen.delete(v);` (leaf and non-leaf). A cycle that is still open above the failing frame cannot be hit again in the meantime, because the error is already unwinding or swallowed at this frame.
- **D2 — walk non-index own keys of arrays.** After the index loop: `for (const k of Object.keys(v)) { if (isIndex(k)) continue; const e = v[k]; if (!opaque(e)) out[k] = stripOpaque(e, seen, st, depth + 1); }`. `isIndex` is a real array-index test, `/^(0|[1-9]\d*)$/.test(k) && Number(k) < 4294967295`, not `String(k >>> 0) === k`, which misclassifies `"4294967295"`. An opaque value (function, Symbol) at a non-index key is dropped, like an object key; at an index slot it stays `null` as today.
- **D3 — no root-array change.** A root-array `decisionContext` keeps today's forward verdict (stock rejects it in the validator; out of scope).
- **D4 — lightweight decision** under ADR-0060 appended to `docs/decisions/lightweight-decisions.md`.

### Acceptance criteria (R rows fail at base by assertion; test data uses `Object.defineProperties(Object.create(null), Object.getOwnPropertyDescriptors(props))` and `Object.defineProperty`, never `Object.assign` over a getter)

- **AC1 (R46-1, residual 8).** `decisionContext` `{a: np, b: s}`, `{a: np, b: [s]}` and `{a: np, c: np2, b: s}` each reject before the hook: the handle's `sendEvent` is not called and the hook does not run. RED at `922379a4` (all resolve).
- **AC2 (R46-2, residual 6).** An array with an own enumerable throwing non-index getter, nested in `decisionContext`, rejects before the hook: plain, wrapped in `Proxy([])`, under the key `"4294967295"`, and deeper (`{o: {list: [1, {arr: A}]}}`). RED at base.
- **AC3 (R46-3).** A shared swallowed leaf hands the same copy for every reference: `{a: npk, b: npk}` resolves with `b` equal to `a`, and `a` is `{}` (the fallback of a leaf whose JSON copy throws). RED at base (`b` is the half-built `{k: 1}`).
- **AC4 (R46-4).** An array the rebuild must copy (it holds a function slot) keeps its own non-index keys: `Object.assign([1, () => 2, 3n], {x: 5n, f(){}, y: {z: 1}})` reaches the handle with `length` 3, `[1, null, 3n]`, `x` = `5n`, `f` absent, `y` = `{z: 1}`, and own keys exactly `["0","1","2","x","y"]`. RED at base (`x` missing).
- **AC5 (guards, green before and after).**
  - **G46-a.** `{b: s, a: np}` rejects; `{a: np, b: np2}` resolves; `{a: cyc, b: cyc}` (null-proto leaf cycle) resolves.
  - **G46-c.** An array `structuredClone` can copy (`Object.assign([1, 2n], {x: 5n})`) keeps `x` and the BigInt slot.
  - All 071-35 to 071-45 tests stay green. In particular R45-2/R45-5 and G45-b/G45-f cover the depth gate (`st.at`), leaf tolerance and the 5000-deep pin.
- **AC6.** All claims are verdicts and handle payloads only; no assertion pins stock message text.

### Mutations (each alone, then reverted; run over the 071-35..46 tests in Phase B)

| # | Mutation | Expected killer |
|---|---|---|
| M1 | drop `seen.delete(v)` | R46-1, R46-3 |
| M2 | delete only in the non-leaf branch (`if (!leaf) seen.delete(v)`) | R46-3 (`npk` is the leaf; its stale entry is reused by `b`); R46-1 still passes, so the payload row is the killer |
| M3 | delete only in the leaf branch | R46-1 (`s` is the non-leaf that must release) |
| M4 | drop the non-index loop | R46-2, R46-4 |
| M5 | non-index loop reads the value but skips the opaque check (descends into functions) | R46-4 (`f` must be absent) |
| M6 | non-index loop also re-walks index keys | EQUIVALENT in verdict and payload (re-assigns the same value; opaque slots are skipped so they stay `null`); the only difference is an extra read of an index getter, which no stock-parity claim covers. Counterexample hunt in Phase B (index getter read count, sparse array, opaque slot) |
| M7 | `isIndex` replaced by `String(k >>> 0) === k` | R46-2 (`"4294967295"` row) |
| M8 | non-index loop does not run for a `Proxy([])` (checks `Array.isArray` on a copy) | R46-2 Proxy row; covered by M4 style kill, recorded if equivalent |
| M9 | non-index keys copied but errors from the read swallowed | R46-2 |

### Files to change (Phase B)

1. `adapters/eds/alloy-bridge.js` `stripOpaque` only.
2. New `test/adobe-071-46-seen-array-extra.test.js` (RED commit first).
3. Docs: this slice (mark done), slice-45 residuals 6 and 8 (already marked closed in the frame), `docs/specs/README.md` row, `docs/decisions/lightweight-decisions.md`, `CHANGELOG.md`, `adapters/eds/README.md` row if the adapter README lists parity verdicts.

### Residuals (out of scope)

1. Cycles through plain objects or arrays still resolve here and reject in stock's run stage (071-45 residual 5, coordinator decision (Option B), pending owner confirmation).
2. A swallowed leaf's own half-read state is not modelled beyond "same copy for every reference" (`{}`); stock never reads inside a leaf, so no verdict depends on it.
3. Getter read counts differ from stock (stock re-reads `obj[key]` several times in `flattenObject`); not claimed.
4. A root-array `decisionContext` is forwarded (stock rejects in the validator); unchanged since 071-35.
5. Real-SDK texts and live behavior go to the H2 release live check.

### Holds

H1, H3, H4/H4b, H5, H6 are untouched. No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

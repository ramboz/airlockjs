---
status: done
frame_review: true
dependencies: [071-45]
last_verified: 2026-12-11
---

## Slice 071-46 — a `decisionContext` stock rejects also rejects when the failing object itself is reached again, or sits on a non-index array key (071-45 residuals 8 (partly) and 6)

**Goal:** (Status: done; base `922379a4a88fb2058f490dc347f311a67090411a` on `vendor-adobe`.) Source: Opus queue screen after 071-45 (`queue-screen-071-45.md`, sha256 prefix `3e278a32`), item "Slice 071-46". Authority: the spec-071 parity bar (make every rejection stock does make). Holds H1, H3, H4/H4b, H5, H6 are not touched.

**Plain summary.** Two inputs that stock rejects still resolve in the bridge. Both live in `stripOpaque` in `adapters/eds/alloy-bridge.js`.
1. **Shared object (residual 8).** A `decisionContext` such as `{a: np, b: s}` holds a null-proto object `np` that points at an object `s` with a throwing getter. Stock never reads inside `np` (it is a leaf), but it does read `s` through `b`, and rejects. We walk `s` first inside `np`, hit the throw, and `np`'s frame swallows it. The half-built copy of `s` stays in the shared `seen` map, so `b: s` reuses it and resolves. Fix: a frame that rethrows an error removes its half-built entry from `seen` and remembers the failure, so a later reference to that same object fails as in stock. Copies of other objects cached inside a successful descendant while the failing object was still in progress are not rolled back (residual 9), and cleanup after a stack overflow is not guaranteed (residual 8). A leaf that swallows its error caches its fallback copy instead (never deletes), so every later reference gets the same fallback instead of a partial copy and is not re-walked.
2. **Array extra keys (residual 6).** Stock's `flattenObject` walks `Object.keys`, which includes non-index own keys of an array. The rebuild only walks indices, so a throwing getter on `arr.x` (or on a `Proxy([])` wrapping one) is never read. Fix: after the index loop, also copy own enumerable non-index keys, with the same opaque-drop rule as object keys. `structuredClone` already keeps these keys on the success path, so only the rebuild path changes.

**Main tradeoff:** one extra `Object.keys` pass on arrays that `structuredClone` already failed on, and one `Map` entry per failed non-leaf frame (and one cached fallback per swallowed leaf). Both memos are needed for time: a leaf that deleted its entry would re-walk on every shared reference (reviewer counterexample, delete-in-leaf: 301ms at n=12, 18.3s at n=18; stock and base about 0ms), and a failed non-leaf that only deleted its entry would be re-walked, with its `structuredClone` retry, once per leaf that shares it (reviewer: `F(i+1) = {x: F(i)}` under k leaves, base vs delete-only: n=200/k=200 8ms vs 796ms; n=800/k=400 57ms vs 13.6s). Measured cost of the non-index pass (reviewer, node): a 1e6-slot array with a function at slot 5 takes 15ms at base and 114ms with the pass (about 7.6x), only on arrays `structuredClone` already failed on; `isIndex` first rejects any key whose first character is not a digit (a cheap `charCodeAt`), then runs the regex plus the `< 4294967295` bound, so the common non-index keys never reach the regex. A "skip when `Object.keys(v).length === v.length`" fast path is NOT used: it is unsound (`[ , 1]` with an extra key `x` has keys `["1","x"]` and length 2, so `x` would be missed). Each leaf of a shared failing non-leaf now builds its own JSON fallback where base returned the stale seen entry, so the k*n^2 shape at n=800/k=400 with a plain `Error` costs about 120-390ms against base's about 57ms (reviewer, node); not exponential, and the delete-only variant is 13.6s. The new rejections are plain rethrows of the error the read produced, so there is no new message. No new type, capability, contract or egress; `core/`, the worker, the seal and the connector have no diff.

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

- **D1 — memoize a rethrow; cache the fallback on a swallow.** `st` gains `failed: new Map()`. In the `catch` of `stripOpaque`: a non-leaf frame (it rethrows) first does `seen.delete(v)` and `st.failed.set(v, { e, at: st.at, depth })` (after the existing `st.at` update; `depth` is this frame's own depth), then `throw e`; a tolerant leaf frame computes its fallback (`clone(v)`, else `{}`), does `seen.set(v, fallback)` and returns it. At the top of a frame, before the `seen` lookup: `const f = st.failed.get(v); if (f) { if (f.e instanceof RangeError && depth < f.depth) st.failed.delete(v); else { st.at = f.at; throw f.e; } }`. A stack overflow is path-dependent: an object that overflowed when reached deep may succeed when reached shallower, so a recorded `RangeError` is replayed only for a reference at the same or a greater depth; a shallower reference drops the memo and walks again. Any other error is path-independent and always replays. (A user-thrown `RangeError` reached again at a shallower depth is re-walked too; it fails again with the same verdict, at the cost of one more walk per shallower reference.) So a later reference to a failed non-leaf rethrows the stored verdict at once (a leaf above swallows it, a non-leaf path rejects, as in stock), a replayed stack-overflow `RangeError` keeps its recorded depth so the depth-gated JSON fallback still applies (replayed only for a reference at least as deep as the recorded one), and neither a swallowed leaf nor a failed object is ever walked twice.
- **D2 — walk non-index own keys of arrays.** After the index loop: `for (const k of Object.keys(v)) { if (isIndex(k)) continue; const e = v[k]; if (!opaque(e)) out[k] = stripOpaque(e, seen, st, depth + 1); }`. `isIndex` is a real array-index test: a first-character digit check, then `/^(0|[1-9]\d*)$/.test(k) && Number(k) < 4294967295`, not `String(k >>> 0) === k`, which misclassifies `"4294967295"`. An opaque value (function, Symbol) at a non-index key is dropped, like an object key; at an index slot it stays `null` as today.
- **D3 — root arrays follow the same walk.** The non-index pass runs at depth 0 too, so a root-array `decisionContext` with a throwing enumerable non-index key now rejects (stock rejects every root array in its validator; the bridge still forwards a root array that has no throwing key, as since 071-35), and a root array that needs the rebuild gains its non-index keys in the payload.
- **D4 — lightweight decision** under ADR-0060 appended to `docs/decisions/lightweight-decisions.md`.

### Acceptance criteria (R rows fail at base by assertion; test data uses `Object.defineProperties(Object.create(null), Object.getOwnPropertyDescriptors(props))` and `Object.defineProperty`, never `Object.assign` over a getter)

- **AC1 (R46-1, residual 8).** `decisionContext` `{a: np, b: s}`, `{a: np, b: [s]}` and `{a: np, c: np2, b: s}` each reject before the hook: the handle's `sendEvent` is not called and the hook does not run. RED at `922379a4` (all resolve).
- **AC2 (R46-2, residual 6).** An array with an own enumerable throwing non-index getter, nested in `decisionContext`, rejects before the hook: plain, wrapped in `Proxy([])`, under the key `"4294967295"`, and deeper (`{o: {list: [1, {arr: A}]}}`). RED at base.
- **AC3 (R46-3).** A shared swallowed leaf hands the same copy for every reference: `{a: npk, b: npk}` resolves with `b` equal to `a`, and `a` is `{}` (the fallback of a leaf whose JSON copy throws). RED at base (`b` is the half-built `{k: 1}`).
- **AC4 (R46-4).** An array the rebuild must copy (it holds a function slot) keeps its own non-index keys: `Object.assign([1, () => 2, 3n], {x: 5n, f(){}, y: {z: 1}})` reaches the handle with `length` 3, `[1, null, 3n]`, `x` = `5n`, `f` absent, `y` = `{z: 1}`, and own keys exactly `["0","1","2","x","y"]`. RED at base (`x` missing).
- **AC4b (R46-5, root array).** A root `decisionContext` array with an own enumerable throwing non-index getter rejects before the hook (stock rejects in its validator). RED at base (resolves).
- **AC4c (R46-6, R46-7; the overflow rows run first, cold).**
  - **R46-6.** `{a: np({D}), b: D}`, `D = chain(5000, 1)`: `b` is not base's stale half-built copy, depth above 1000 (cold vitest about 2800; base 0). RED at base.
  - **R46-7.** A shallower re-walk drops a memoised `RangeError`: `X` has a getter that throws a `RangeError` for its first ten reads (count tuned: every enclosing frame's `structuredClone` reads it first), `decisionContext = {a: np({p: chain(5, X)}), b: X, c: chain(12, {f(){}, x: X})}`. Resolves, `b.g` is 1 and `c` is 12 deep. RED at base (`b` is the stale half-built copy, `b.g` undefined); a memo kept on the shallow re-walk (O1) makes `c` replay the old `RangeError` and reject.
- **AC5 (guards, green before and after).**
  - **G46-a.** `{b: s, a: np}` rejects; `{a: np, b: np2}` resolves; `{a: cyc, b: cyc}` (null-proto leaf cycle) resolves.
  - **G46-c.** An array `structuredClone` can copy (`Object.assign([1, 2n], {x: 5n})`) keeps `x` and the BigInt slot.
  - **G46-d.** A DAG of shared swallowed leaves resolves quickly: `s` an own throwing getter, `o0 = np({s})`, `o(i+1) = np({a: o(i), b: o(i), s})`, `decisionContext = {top: o(18)}`. Stock resolves (executed, 0ms). The test asserts the resolve and a wall-clock bound far above the fixed code's time (about 1ms) and far below the delete-in-leaf variant's (about 18s at n=18; n=12 already 301ms), so a leaf that deletes its entry is killed.
  - **G46-e.** A failing non-leaf shared by many leaves resolves quickly: `F0 = {s}`, `F(i+1) = {x: F(i)}`, `decisionContext = {l0: np({f}), …, l199: np({f})}` with `f = F(200)`. Stock resolves (executed, 1ms; the leaves are never read). Time-bounded like G46-d (fixed code about 10-50ms; delete-only about 0.8s at this size and 13.6s at n=800/k=400, so the test uses n=800/k=400 and a bound of a few seconds).
  - **G46-f.** A stack overflow keeps the JSON fallback: `{a: np({D}), b: D}` with `D = chain(5000, 1)` resolves, asserting only the resolve (depth is R46-6) (base-preserving pin, not stock parity: executed, stock's cold `flattenObject` rejects with `RangeError` at this depth, as in the 071-45 deep-5000 pin). Here `b: D` is at depth 1, shallower than the failing frames recorded inside `a`, so it walks again rather than replaying.
  - **G46-f2.** The replay path itself: `{a: np({D}), b: {x: D}}` (`D = chain(5000, 1)`). `D` is first reached at depth 2 inside `a` and again at depth 2 under `b.x`, so the stored overflow is replayed with its stored `st.at`, which the depth gate turns into the JSON fallback. Resolves (patch and base). Without the `st.at` restore the replay throws with `st.at` unset and the call rejects.
  - **G46-g.** A memoised overflow is not replayed on a shallower path. `X = chain(800, {f(){}, b: 1n})`; `decisionContext = {a: np({p: chain(p, X)}), b: X}`, swept over `p = 1500..6500` in steps of 100 (explicit per-test timeout). The overflow window must land inside `X`: plain node about p=2300-2900, vitest about 5000-5500, so the sweep covers both. Stock resolves (executed, N = O; the leaf is never read and `X` is 800 deep). Base resolves; a patch that replays a memoised `RangeError` regardless of depth rejects ("Do not know how to serialize a BigInt" from the fallback). The test asserts the resolve at every `p` (and that `b` is present). It does not assert `b`'s depth: cold, a frame near the stack limit can overflow again inside its `catch` before `seen.delete` runs, so `b` may be truncated (residual 8; plain node base gives 800 deep, the patch 800 at p=1800, 516 at 2400, 216 at 2700).
  - **G46-h.** Stack headroom: `{c: chain(2500, {f(){}, d: new Date(0), m: new Map()})}` keeps the Date and Map. Base resolves with both intact; a version whose recursive frame carried the catch/memo and non-index work inline lost them from depth 2500 (RED at that version). Cold plain-node limits (fresh process per depth): base keeps them to 2800 and loses them at 2900; this slice to 3000 and loses at 3100; the inline version kept to 2400 only. The helpers `replayFailure`, `fail` and `walkArray` keep the frame small. Test cost of the non-index pass: about 7.6x on a 1e6 rebuilt array with a function at slot 5 (15ms to 114ms); the index test skips non-digit-led keys before the regex. The overflow rows G46-f, f2, g, h run first in the file because later rows warm the JIT, shrink frames and stop the chains overflowing.
  - All 071-35 to 071-45 tests stay green. In particular R45-2/R45-5 and G45-b/G45-f cover the depth gate (`st.at`), leaf tolerance and the 5000-deep pin.
- **AC6.** All claims are verdicts and handle payloads only; no assertion pins stock message text.

### Mutations (each alone, then reverted; run over the 071-35..46 tests in Phase B)

| # | Mutation | Expected killer |
|---|---|---|
| M1 | non-leaf frame keeps its entry (no `seen.delete`, and no failure memo) | R46-1 (`b: s` and `b: [s]` reuse the half-built copy and resolve) |
| M2 | leaf branch caches the partial `out` instead of the fallback | R46-3 (`b` is `{k: 1}`, not `{}`) |
| M2b | leaf branch also deletes its entry (first-draft D1) | G46-d (exponential: seconds at n=18) |
| M3 | non-leaf deletes but records no failure memo (the round-1 D1) | G46-e (quadratic re-walk: seconds at n=800/k=400) |
| M10 | non-leaf catch keeps the failure memo but does not `seen.delete` | R46-6 (`b` is read from the stale half-built copy: depth 0) |
| O1 | `replayFailure` keeps the memo on a shallower re-walk (`{ return; }` instead of `{ st.failed.delete(v); return; }`) | R46-7 (`c` replays the old `RangeError` and rejects) |
| M3b | failure memo without the `st.at` restore (rethrows `f.e` only) | G46-f2 (the replayed overflow rejects; G46-f never replays under the depth rule) |
| M3d | replay a memoised `RangeError` regardless of depth (no `depth < f.depth` check) | G46-g (rejects), R46-7 |
| M3e | never memoise `RangeError`s but keep memoising other errors | equivalent in verdict (it re-walks every time, as before the memo); G46-e uses a plain `Error`, so the k*n^2 bound still holds there; a `RangeError`-only shared-failure DAG stays quadratic, recorded as residual 7 |
| M3c | memo hit returns instead of rethrowing (caches `out`) | R46-1 |
| M4 | drop the non-index loop | R46-2, R46-4, R46-5 |
| M5 | non-index loop reads the value but skips the opaque check (descends into functions) | R46-4 (`f` must be absent) |
| M6 | non-index loop also re-walks index keys (no `isIndex` skip) | Verdict- and payload-equivalent for stateless values; differs only for a stateful index getter (reviewer: index 0 getter that throws from its 4th read plus a function at slot 1: patch resolves `[3, null]`, M6 rejects). No parity row claims getter read counts (residual 3), so it is a documented non-claim, not a killed mutant |
| M7 | `isIndex` replaced by `String(k >>> 0) === k` | R46-2 (`"4294967295"` row) |
| M8 | non-index loop guarded by `depth > 0` (skips the root array) | R46-5 |
| M9 | non-index keys copied but errors from the read swallowed | R46-2 |

### Files to change (Phase B)

1. `adapters/eds/alloy-bridge.js` `stripOpaque` only.
2. New `test/adobe-071-46-seen-array-extra.test.js` (RED commit first; rows R46-1..5 fail by assertion at base, G46 rows pass before and after). Phase B: every mutant above is killed alone except M6 (documented non-claim).
3. Docs: this slice (mark done), slice-45 residuals 6 and 8 (already marked closed in the frame), `docs/specs/README.md` row, `docs/decisions/lightweight-decisions.md`, `CHANGELOG.md`, `adapters/eds/README.md` row if the adapter README lists parity verdicts.

### Residuals (out of scope)

1. Cycles through plain objects or arrays still resolve here and reject in stock's run stage (071-45 residual 5). **Accepted-intentional, owner decision 2 of `owner-decisions-hold-batch-071-47.md` ("Residual 5: ACCEPT — keep resolving cyclic decisionContext; document as intentional residual"); no code change.**
2. A swallowed leaf's own half-read state is not modelled beyond "same copy for every reference" (`{}`); stock never reads inside a leaf, so no verdict depends on it. A second leaf that reaches the same failing object also gets `{}` instead of base's stale half-built copy: `{a: np({s}), b: np({k:1, s})}` sends `b = {}` where base sent `{k:1, s:{}}`. Stock resolves both. (accepted, G-edge (screen 071-46).)
3. Getter read counts differ from stock (stock re-reads `obj[key]` several times in `flattenObject`); not claimed.
4. A root-array `decisionContext` without a throwing key is still forwarded (stock rejects every root array in its validator); unchanged since 071-35. (accepted, G-edge (screen 071-46).)
5. Real-SDK texts and live behavior go to the H2 release live check.
6. A `Proxy([])` whose `ownKeys` reports keys beyond its length (for example `["length", "5"]` with a matching descriptor and a throwing `get` for `"5"`) rejects in stock (executed, N = O: REJECT run "g") but resolves at base and after this slice: the index loop goes by `length` and the non-index pass skips `"5"` as an index. No full `Object.keys` parity for Proxies is claimed. The inverse also holds: a Proxy over the holey array `[ , ]` whose `get` throws for `"0"` (or whose descriptor for `"0"` is non-enumerable) resolves in stock (executed, N = O: Object.keys omits the hole), while base and the patch reject, because the index loop reads up to `length`. This inverse gap was already true at base and is not changed. (accepted, G-edge (screen 071-46).)
7. A shared failing non-leaf whose recorded error is a `RangeError` is re-walked for every reference shallower than the recorded depth (a user-thrown `RangeError`, or an overflow reached deep first). Shapes with a user `RangeError` at the bottom of `chain(n)` and k leaves reaching it at decreasing depths are up to about 10x slower than base (reviewer, node: n=400/k=50 61ms to 711ms; n=800/k=100 397ms to 4.3s). Bounded by the number of distinct decreasing depths, so not exponential. No stock-parity claim depends on its speed. (accepted, G-edge (screen 071-46).)
8. Cleanup after a stack overflow is unreliable. Frames near the limit can overflow again inside their `catch` before `seen.delete` runs, so half-built entries can stay in `seen` and a later reference gets a truncated copy. Cold plain node, G46-g shape (`b` depth): base 800 at p=1800/2000 but 0 at p=2200/2400/2700; the patch 800/800/800/504/204, never worse than base. Cold vitest gives `b` about 390 deep ending in `{}`. G46-g therefore asserts only the resolve. A done/in-progress state in `seen` is a possible future fix. 071-45 residual 8 is therefore closed only partly. (accepted, G-edge (screen 071-46).)
9. A failing object cached inside a successful descendant: `F = {n: np({S}), get g() { throw }}`, `S = {f: F}`, `decisionContext = {a: np({F}), b: S}` (also `{b: {w: [S]}}`). Stock rejects (executed, N = O); base and the patch resolve. `S` finished while `F` was still in progress, so `S`'s cached copy holds a partial `F` and is not rolled back. The reverse order rejects everywhere. (accepted, G-edge (screen 071-46).)

### Holds

H1, H3, H4/H4b, H5, H6 are untouched. H4b was closed by 071-47. No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

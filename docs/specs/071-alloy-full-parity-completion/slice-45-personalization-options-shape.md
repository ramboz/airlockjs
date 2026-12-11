---
status: done
frame_review: true
dependencies: [071-44]
last_verified: 2026-12-11
---

## Slice 071-45 — personalization and `sendEvent` options shape verdicts as in stock (R1, R2, 071-43 residual 0a/0b, N1; 071-44 getter pin)

**Goal:** (Status: done; base `8566591012c3a2b6d807eaee6c3716d62d78ff15` on `vendor-adobe`.) Source: Opus queue screen after 071-44 (`queue-screen-071-44.md`, sha256 `cd9c1ec67bf6eefd0a0ab586226e1b795d9f93a9209272f782c4e21c4f4bf3d5`), items R1, 0a, R2, N1 and the 071-44 non-blocking getter-pin finding. Authority: the spec-071 parity bar ("never add a rejection stock does not make", and make every rejection stock does make). Holds H1, H3, H4/H4b, H5, H6 are not touched.

**Plain summary.** The bridge copies `personalization` and the `sendEvent` options in ways that differ from stock's options validator, in both directions.
1. **Too strict (R1, 0a).** An unknown nested `personalization` key holding a BigInt, a cycle, a throwing `toJSON` or a bad Proxy makes our single JSON copy throw, so the whole call rejects. Stock copies unknown keys by reference and never serializes them, so it accepts. A very deep `decisionContext` (about 2000 levels) holding a function and a BigInt also rejects, because a second `structuredClone` hits node's depth limit and the fallback JSON copy dies on the BigInt. Fix: copy unknown keys one by one and drop only the failing ones; return the opaque-stripped context copy directly.
2. **Too lenient (R2, N1).** A function, Symbol or Proxy(function) as `decisionContext` or `personalization`, and any non-object `sendEvent` options (function, Symbol, string, number, boolean, array, BigInt), are accepted by the bridge. The last case sends an empty event to the hook and to egress. Stock rejects all of them in its options validator. Fix: reject them before enqueue.
3. **Getter pin.** An own enumerable getter on `xdm.eventType` is read once and its first value is sent (already true; test-only).

**Main tradeoff:** the new rejections use a `DataCloneError` (same class as 071-35 row 3) or a bridge-written message following `adapters/eds/host-command.js:71`; the exact real-SDK rejection text is not reproduced and goes to the H2 release live check (residual 4). Claims below are about verdicts (rejects / resolves, and whether anything was enqueued), never stock message text. No new message type, capability, contract or egress; `core/`, the worker and the seal have no diff.

### Stock evidence (two retained local copies, both executed in node)

(N) = `probes/alloy-worker/node_modules/@adobe/alloy-core/src` (`@adobe/alloy-core` 1.2.2). (O) = `~/Projects/misc/alloy/src` (2.21.1). The `DataCollector` `validateUserEventOptions` of each was run on every input below; N and O agree on every verdict.

- `isObject` is `typeof value === "object"` with nil and array excluded. (N) `utils/isObject.js:20-21` `export default (value) =>` / `  !isNil(value) && !Array.isArray(value) && typeof value === "object";`; (O) `src/utils/isObject.js:20-21` identical. A function, Symbol, Proxy(function), string, number, boolean, array or BigInt is therefore not an object.
- `objectOf` asserts it first. (N) `utils/validation/createObjectOfValidator.js:18` `    assertValid(isObject(value), value, path, "an object");`; (O) same file and line.
- Schema keys are read inside a try, unknown keys are copied by reference outside it. (N) `createObjectOfValidator.js:22-34` (`Object.keys(schema).forEach((subKey) => {` … `const subValue = value[subKey];` … `try {` … `errors.push(e.message);`), `:36-41` `    // copy over unknown properties` / `    Object.keys(value).forEach((subKey) => {` / `        validatedObject[subKey] = value[subKey];`. (O) identical. So an unknown key's *value* is never inspected (BigInt, cycle, throwing `toJSON`, revoked Proxy all fine) while the *read* of an own enumerable unknown key (a throwing getter, a throwing Proxy `get`) happens outside the try and rejects the call (executed: `pzn.foo getter throws` → REJECT "g").
- The schema. (N) `components/DataCollector/validateUserEventOptions.js:41-48` `    personalization: objectOf({` … `      decisionContext: objectOf({}),` … `    }).default({ sendDisplayEvent: true }),`; `:56-57` `    .required()` / `    .noUnknownFields();` (top level only; `personalization` has no `noUnknownFields`). (O) same schema.
- The command wrapper. (N) `core/validateCommandOptions.js:22-28` `  if (optionsValidator) {` / `    try {` / `      validatedOptions = optionsValidator(options);` / `    } catch (validationError) {` / `      const invalidOptionsMessage = \`Invalid ${commandName} command options:…`; and `core/injectExecuteCommand.js:100` `  return (commandName, options = {}) => {`, so only `undefined` becomes `{}`.
- Deep context: no stock path serializes `personalization` whole (grep `JSON.stringify`/`structuredClone` in N and the 2.35.0 `@adobe/alloy` Personalization/ActivityCollector found none); the only walk is RulesEngine `flattenObject`, which is recursive and rejects with `RangeError` at 9000 levels (executed); 2000 levels pass cold. The exact limit depends on JIT warmth (a warm process goes deeper), so no assertion pins a limit between 2000 and 9000.

**Executed verdicts** (validator stage, scratch harness not committed, N = O):

| Input | Stock |
|---|---|
| `personalization.foo` = `1n` / cycle / throwing `toJSON` / revoked Proxy / Proxy with a throwing `get` trap | RESOLVE |
| `personalization.foo` throwing getter | REJECT ("g") |
| `decisionContext` = function / Symbol / Proxy(function) | REJECT ("Expected an object, but got undefined") |
| `personalization` = function / Symbol / Proxy(function) | REJECT |
| `personalization: null`, `decisionContext: {f(){}, k:1}` | RESOLVE |
| `decisionContext` with a throwing getter directly on it | REJECT in the validator ("g") |
| `decisionContext` revoked Proxy (top level) | REJECT in the validator ("Cannot perform 'IsArray'…") |
| `decisionContext` `{f(){}, r: revoked Proxy}` | validator accepts; REJECT at run (`flattenObject` → `TypeError` on `getPrototypeOf`) |
| `decisionContext` `{o: {get a(){throw}}}` (nested throwing getter) | validator accepts; REJECT at run (`flattenObject` → "g") |
| `decisionContext` `{toJSON(){return 1}, get a(){throw}}` | REJECT in the validator |
| `decisionContext` `{o:{toJSON(){return 1}, get a(){throw}}}` | validator accepts; REJECT at run (`flattenObject` ignores `toJSON` and reads `a`) |
| `decisionContext` `{o:{toJSON(){return {}}, r: revoked Proxy}}` | validator accepts; REJECT at run (`getPrototypeOf` on the revoked Proxy) |
| options = `Proxy([])` | REJECT |
| `decisionContext` `{o: Proxy with a throwing get trap and no own keys}` | validator accepts; run `flattenObject` also accepts (no keys are read) |
| options = function / Symbol / Proxy(function) / `"abc"` / `5` / `true` / `[]` / `1n` / `null` | REJECT |
| options = `undefined` (default `{}`), `Object.create(null)` | RESOLVE |

The run-stage rows were executed by feeding `{ type, ...decisionContext }` to each copy's `utils/flattenObject.js`, the call RulesEngine makes through `contextProvider.getContext` (`components/RulesEngine/index.js:105-109`, `createContextProvider.js:92` `return { ...flattenObject(context), events: … }`); `flattenObject` is recursive over plain objects and arrays (`utils/flattenObject.js:17-27`). (O) cites: `src/components/DecisioningEngine/index.js:89` and `createContextProvider.js:94` `    return { ...flattenObject(context), events: eventRegistry.toJSON() };`. N = O on every row. So 071-43 residual 0b closes as parity (non-cyclic; see residual 5): stock rejects a nested revoked Proxy, a nested throwing getter and a `toJSON`-bearing object that holds either, at run (RulesEngine `flattenObject`, which never calls `toJSON`) or in the validator (a getter directly on `decisionContext`), never by serializing, for plain-object and array paths; ours must reject the same inputs (AC3b) and still resolve the non-plain-leaf rows (AC3c).

### Current behavior (cites at base `85665910`, `adapters/eds/alloy-bridge.js`)

1. `:75` `const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));`; `:171` `const copy = clone(rest);` — one JSON copy of every unknown key, so any unserializable value rejects the call (R1).
2. `:149-152` `contextClone`: `structuredClone(stripOpaque(v, new Map()))` inside a try, with `catch { return clone(v); }`; at ~2000 levels `structuredClone` throws and the JSON fallback rejects a BigInt (0a).
3. `:156` `if (p === undefined || p === null || opaque(p)) return undefined;` and `:166` `else if (k === "decisionContext") { if (!opaque(v)) out[k] = contextClone(v); }` — a function or Symbol is silently dropped (R2).
4. `:214` `const sendEvent = async (options = {}) => {` — a function, string, number, boolean or array destructures to all-`undefined`, and `:236` `xdm: clone(xdm) || {}` sends an empty event (N1).

### Decisions

- **D1 — R1: unknown nested keys copy one by one.** For each unknown key: `JSON.stringify` then `JSON.parse` inside its own try; a key whose value serializes to `undefined` (function, Symbol) or throws is dropped, others are kept. Order of keys is unchanged. A throwing *getter* still rejects, because the key is read in the existing `Object.keys(p)` loop outside any try (stock parity, AC2). These keys never reach Alloy (`connectors/alloy/connector.js` copies a fixed key list), so dropping them matches stock's accept verdict.
- **D2 — 0a/0b: `contextClone` returns the opaque-stripped copy directly, with a depth-gated fallback and leaf tolerance.** `stripOpaque` already builds a fresh, opaque-free copy (cycles kept through its `Map`), so the extra `structuredClone` only added node's depth limit (~1958). Keep `stripOpaque` to one frame per level (no per-level closure), so its cold overflow stays near 2600-2700 levels in plain node (about 150 levels of headroom above 2500; vitest is fine to 5000). Three rules:
  1. **Classification order.** At depth > 0 a value is classified `Object.getPrototypeOf(v) === Object.prototype` first (plain), then `Array.isArray(v)`; anything else is a *leaf* that stock never reads (`utils/flattenObject.js:12-15`). Depth 0 (the root `decisionContext`) is never tolerant and has no prototype check. A classification error (a revoked Proxy, a `getPrototypeOf` trap that throws, even on a `Proxy([])`) propagates, as in stock. Executed: a `Proxy({})` or `Proxy(instance)` whose `getPrototypeOf` returns `Object.prototype` is plain and descends (its own throwing getter rejects in stock); a `Proxy([])` descends; `Map`, `Date`, `Error`, `Uint8Array`, a null-proto object and `Object.create({})` are leaves (an own throwing getter resolves in stock); a plain object with `Symbol.toStringTag` is plain (rejects).
  2. **Leaf tolerance.** At depth > 0, for a leaf (neither plain nor array) where `structuredClone` failed, an error thrown by the rebuild, including errors from its descendants' `Array.isArray`/`getPrototypeOf`, does not escape: rebuild as today, else `clone(v)`, else `{}`. Errors still propagate for plain objects and arrays at every depth and for every own key of the root (stock's validator and the `...decisionContext` spread read them regardless of prototype). So `{o: null-proto {r: revoked}}` resolves, like stock (base rejects).
  3. **Depth-gated RangeError fallback.** The innermost frame that catches an error records its depth (`if (st.at === undefined) st.at = depth;`); a tolerant frame that swallows an error resets it (`st.at = undefined`). At the top: `catch (e) { if (!(e instanceof RangeError) || st.at === undefined || st.at < 1000) throw e; return clone(v); }`. A plain value deeper than `stripOpaque` can recurse cold still resolves through the JSON copy as at base, while a user-thrown `RangeError` at a shallow depth (a getter throwing `new RangeError`, `new Array(-1)`, `new Date(NaN).toISOString()`, a Proxy `ownKeys` throwing, a self-recursive `get a(){return this.a}`) rejects, as in stock (message matching cannot tell them apart; JSON would call `toJSON` and skip the throwing key, which stock never does). A whole-walk high-water mark is not used: `{deep: chain(1200,{f(){}}), o:{toJSON(){return 1}, get a(){throw new RangeError}}}` must reject.
  Implementation shape: each `stripOpaque` frame wraps its classify-and-rebuild body in ONE `try/catch` (no closure): the catch does `if (st.at === undefined) st.at = depth;` then rethrows unless the value is a leaf at depth > 0; a leaf sets `st.at = undefined` and returns `clone(v)`, else `{}`. This is separate from the non-recording `try { return structuredClone(v); } catch {}` at the top of the frame.
  All rows below were executed (N = O, stock validator plus run-stage `flattenObject`, vs base and a scratch implementation of this rule): the 071-45 RED rows reject in stock and in the plan and resolve at base; the guards resolve in all.
- **D3 — R2: opaque `personalization` / `decisionContext` reject.** `structuredClone(value)` on a function, Symbol or Proxy(function) throws `DataCloneError` before enqueue (same class and site as the 071-35 flag-value rule). `null` and `undefined` `personalization` still pass (stock `objectOf` is nil-tolerant via `.default`); an array `decisionContext` keeps today's forward-to-chamber verdict.
- **D4 — N1: non-object top-level options reject before any hook.** At the top of `sendEvent`: (a) a function or Symbol → `structuredClone(options)` (`DataCloneError`); (b) otherwise, if (`options === null`, `typeof options !== "object"` or `Array.isArray(options)`) → `throw new Error("airlock sendEvent: options must be a plain object")`, following `adapters/eds/host-command.js:71` (`airlock command: options must be a plain object`). A BigInt falls into (b). `undefined` keeps the default `{}`; `Object.create(null)` still resolves. The message is bridge-written; the real-SDK text is residual 4. If the frame review rejects bridge-authored text, N1 splits out as a HOLD and this slice proceeds without it (the alternative, forwarding raw options to the chamber Alloy, is not pursued).
- **D5 — the getter pin is test-only.** No code change.
- **D6 — lightweight decision** under ADR-0060 in `docs/decisions/lightweight-decisions.md`.

### Acceptance criteria (R fails at base by assertion; no assertion stringifies a value that may hold a Symbol)

- **AC1 (R1) — R45-1.** An unknown `personalization` key whose value is a BigInt, a cycle, an object with a throwing `toJSON`, a revoked Proxy, or a Proxy with a throwing `get` trap does not reject the call: it resolves, the handle is called once, the key is absent from the handle's `personalization` and a known sibling key (`keep:1`) is kept.
- **AC2 (R1 guard) — G45-a.** A throwing *getter* on an unknown key still rejects and sends nothing; `{keep:1, foo(){}}` hands `{keep:1}` to the handle; a 5000-deep plain unknown value still resolves.
- **AC3 (0a) — R45-2.** A `decisionContext` nested 2000 levels deep with a function and a BigInt at the leaf resolves and the BigInt reaches the handle (the function is dropped); a `Proxy(Date)` leaf at 2000 levels resolves too (it rejects at base). A 9000-deep plain `decisionContext` still rejects (`RangeError`, as stock's `flattenObject` does). Depth note: measured in node 22 only, stock's cold `flattenObject` limit is about 2045, so 2000 is accepted there; the browser limit is unmeasured (H2) and the figure is environment-dependent, so this is not a strict parity claim. The asserted bridge behavior is: base rejects at 2000 (its `structuredClone` limit is ~1958), the plan resolves. R45-2 is RED at base reliably under vitest and can be flaky under plain node. Depths between 2050 and 9000 are base-preserving pins, JIT-dependent.
- **AC3b (0b, R45-5).** Each rejects before the hook runs and sends nothing; each resolves at base (so RED); stock rejects each (validator or run stage): `decisionContext` `{toJSON(){return 1}, get a(){throw}}`; `{o:{toJSON(){return 1}, get a(){throw}}}`; `{o:{toJSON(){return {}}, r: revoked Proxy}}`; the same shapes whose getter throws a `RangeError` (`throw new RangeError("r")`, `return new Array(-1)`, `return new Date(NaN).toISOString()`) or recurses (`get a(){return this.a}`); `{o: new Proxy({toJSON(){return 1}}, {ownKeys(){throw new RangeError}})}`; a RangeError getter under a toJSON object at depth ~500; `{deep: chain(1200,{f(){}}), o:{toJSON(){return 1}, get a(){throw new RangeError("r")}}}`; `{o: new Proxy([], {getPrototypeOf(){throw new Error}})}`; and the root-level propagation rows: `decisionContext` = a null-proto object with `toJSON(){return 1}` and an own throwing enumerable getter `a`, and `new C()` (`C.prototype.toJSON`, own throwing getter `a`) (stock rejects in its validator).
- **AC3c (guards, G45-f).** These resolve (stock and base resolve): `{o: null-proto object with toJSON and an own throwing enumerable getter a}`; `{o: new C()}` with `C.prototype.toJSON` and an own throwing getter `a`; `{o: c}` with `C.prototype.toJSON` returning `{}` and `c.r` a revoked Proxy. **G45-f4:** `{o: null-proto object holding a revoked Proxy}` resolves (stock resolves; base rejects, so RED at base).
- **AC4 (R2) — R45-3.** A function, Symbol or Proxy(function) as `decisionContext`, and as `personalization`, rejects before enqueue: the handle is never called and the hook never runs. `personalization: null` resolves; a `decisionContext` array is still forwarded to the handle.
- **AC5 (N1) — R45-4.** `sendEvent` options of a function, Symbol, `"abc"`, `5`, `true`, `[]`, `1n`, Proxy(function) or Proxy([]) reject before enqueue (handle not called, hook not run); `null` rejects. `undefined`, `{}` and `Object.create(null)` resolve.
- **AC6 (getter pin) — G45-d.** An own enumerable getter on `xdm.eventType` is read exactly once (count asserted); with `"x"` then `"y"` the handle gets `"x"`, and with `""` then `"y"` it gets `""`.
- **AC7.** All claims are verdicts only; no assertion pins stock message text.
- **AC8.** The two pins that encode the old behavior are flipped: R35-7 last loop (`test/adobe-071-35-bridge-structured-clone.test.js:177-181`) and G43-c last loop (`test/adobe-071-43-personalization-scopes.test.js:231-232`) now assert the rejection. All other 071-35/39/40/41/42/43/44 tests stay green.

### Guards (green before and after)

- **G45-a.** AC2. **G45-b.** `decisionContext` `{f(){}, k:1}` hands `{k:1}`; plain deep1500 and deep2000 resolve; plain deep5000 resolves (a base-preserving pin, not stock parity: cold stock `flattenObject` overflows there); a cyclic context is forwarded (a known-divergence pin, not parity: see residual 5). **G45-c.** options `undefined`, `{}`, `Object.create(null)` resolve. **G45-d.** AC6 (GREEN at base; pins current behavior and kills the mutant below). **G45-e.** `personalization:{}` and `personalization:null` resolve.

### Listed mutations (each alone, then reverted; run over the 071-35/39/41/42/43/44/45 tests in Phase B)

| # | Mutation | Expected killer |
|---|---|---|
| M1 | keep the outer `structuredClone` in `contextClone` | R45-2 |
| M2 | wrap the whole unknown-key copy in one try | OBSOLETE after the per-key `copy` rewrite (no shared `rest` copy remains); the per-key try is M3 |
| M3 | drop the per-key try | R45-1 |
| M4 | per-key copy keeps a key whose serialization is `undefined` | G45-a, which asserts the handle `personalization` with `toStrictEqual({ keep: 1 })` |
| M5 | R2 rejects functions only (Symbol passes) | R45-3 |
| M6 | R2 rejects Symbols only (function passes) | R45-3 |
| M7 | R2 on `decisionContext` only (not `personalization`) | R45-3 |
| M8 | R2 on `personalization` only (not `decisionContext`) | R45-3 |
| M9 | `personalization: null` becomes a reject | G45-e |
| M10 | N1 checks `typeof object` without `Array.isArray` | R45-4 (`[]`) |
| M11 | drop the `= {}` default on `sendEvent` options (undefined then rejects) | G45-c (the `options !== undefined` clause itself is dead: the default already turns `undefined` into `{}`, so it is not a mutation target) |
| M12 | N1 lets `null` through (no null check) | EQUIVALENT: `const { xdm, data, … } = options;` throws on `null` before the hook and before any send, and the R45-4 `null` row passes at base |
| M13 | N1 runs after the hook | R45-4 (hook not run); not run as a scripted mutant: the guard sits before the destructure, so the mutation needs a restructure and R45-4's hook assertion is the direct kill |
| M14 | N1 handles only function/Symbol (primitives pass) | R45-4 |
| M15 | N1 rejects `Object.create(null)` | G45-c |
| M16 | `:242` reads `xdm.eventType` even when own (double read) | G45-d (read count) |
| M17 | `contextClone` falls back to `clone` on any error | R45-5 (the `toJSON` rows resolve under the mutant) |
| M18 | fall back on any `RangeError` (no depth gate) | R45-5 (`RangeError`, `Array(-1)`, `Date(NaN)`, `this.a` and Proxy `ownKeys` rows) |
| M19 | propagate errors for non-plain nested objects (no leaf tolerance) | G45-f |
| M20 | depth gate on the wrong side (`st.at > 1000` throws) | plain 5000 resolve guard (G45-b) and R45-5 |
| M21 | tolerance also applies at depth 0 | AC3b root rows (null-proto and `new C()`) |
| M22 | leaf tolerance without the `{}` last step | G45-f4 |
| M23 | `st.at` replaced by a whole-walk high-water mark | AC3b `deep1200 + RangeError` row |
| M24 | classify `Array.isArray` before the prototype check at depth > 0 | AC3b `Proxy([])` `getPrototypeOf` row |

### Files to change

1. `adapters/eds/alloy-bridge.js`: `contextClone`, `clonePersonalization`, top of `sendEvent`.
2. Tests: new `test/adobe-071-45-personalization-options-shape.test.js` (RED first); flip the two pins above.
3. Docs: this slice, slice-35 (`:18` cycle premise, validator stage only; `:20` no rejection for a function `decisionContext`/`personalization`, row 3b at `:41`, row 15 at `:54`, and `:125`), slice-43 (`:27` end of D4 "A function or Symbol `decisionContext` itself is dropped as today", reversed by R2; `:103` residual 0a, closed by this slice; `:18`/rows 8 and 13/D4 cycle premises, validator stage only; residual 0b premise, closed as parity at run for non-cyclic inputs), `docs/specs/README.md` rows for 071-20..45 if missing, `CHANGELOG.md`, lightweight-decisions.

### Residuals (out of scope)

1. An unknown-key value that stock accepts but we drop (e.g. a BigInt) never reaches the hook-visible or handle copy; stock keeps it by reference but nothing downstream serializes it.
2. Getter double read: stock re-reads any schema key whose first validated read is `undefined` (copy loop `createObjectOfValidator.js:36-41`), so a getter yielding `null`/`undefined` then `"y"` sends `"y"` in stock and nothing here. Not fixed (imitating an unvalidated second read); recorded, to H2.
3. `postMessage` depth limits (browser) for ~3000-7000-level values: reach nil offline; to H2.
4. The real-SDK rejection texts for the new `DataCloneError` and plain-`Error` paths (R2, N1) are unverified offline; deferred to the H2 release live check.
5. **Cycles (accepted-intentional, owner decision 2 of `owner-decisions-hold-batch-071-47.md`, "Residual 5: ACCEPT — keep resolving cyclic decisionContext; document as intentional residual"; recorded in `docs/decisions/lightweight-decisions.md`; no code change).** A cycle through plain objects or arrays rejects at stock's run stage (`flattenObject` recurses forever → `RangeError`) but resolves at base and after this slice; a cycle through a class instance resolves in all three. Executed (N = O): root cycle, nested plain cycle, and a cycle through an array: stock REJECT (run), ours RESOLVE; a class-instance cycle: RESOLVE everywhere. So the slice-35 :18 and slice-43 cycle premises ("stock accepts a cycle", rows 8 and 13, D4 "keeps cycles") hold at the validator stage only; amended in Phase B, and the 0b closure is stated for non-cyclic inputs.
6. An array with an own enumerable throwing non-index key (or a `Proxy([])` wrapping one) rejects in stock (`Object.keys` reads it) and resolves here (the rebuild only walks indices). Executed: stock REJECT (run), base and plan RESOLVE. **Closed by 071-46** (a `Proxy([])` with out-of-range `ownKeys` and the inverse holey-array gap stay open: 071-46 residual 6).
7. A genuine user `RangeError` thrown from a `toJSON`-bearing object nested at least 1000 levels deep still resolves (inherent to a depth gate).
8. Shared `seen` map plus leaf tolerance: `s={get a(){throw}}`, `np` a null-proto object with `np.s=s`, `decisionContext={a: np, b: s}`: stock and base REJECT, plan RESOLVE (order `{b:s, a:np}` rejects everywhere). **Closed by 071-46, partly:** a later reference to the failing object itself now rejects; cleanup after a stack overflow and a failing object cached inside a successful descendant remain open (071-46 residuals 8 and 9).

### Holds

H1, H3, H4/H4b (non-object `data`/`xdm`), H5, H6 are untouched. H4b was closed by 071-47. No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.


### Phase B results (executed, each mutant alone)

Killed: M1 (R43-12, R45-2), M3 (R45-1), M4 (G35-l, G45-a), M5-M8 (R45-3, R35-7), M9 (G35-c, R45-3), M10, M11, M14, M15 (R45-4), M16 (G45-d), M17, M18 (R45-5), M19 (G45-f), M20 (R45-5, G45-b), M21 (R45-5), M22 (G45-f), M24 (R45-5). M23 (whole-walk high-water gate): killed by the `deep1200` row of R45-5. M25 (no `st.at` reset when a leaf swallows): killed by the R45-5 row `{a: chain(1100, null-proto {toJSON, r: revoked}), o: RangeError getter}`. M12 is equivalent (above). Residuals 1-8 stay open.

Note: at the RED commit 3bb62527 the `nullProto` helper used `Object.assign`, which ran the throwing getter, so R45-5 and G45-f failed in setup rather than by assertion. The FIX commit corrected the helper (`defineProperties` with `getOwnPropertyDescriptors`) and added the M25-killer row. With the corrected tests every R45 row fails at base by assertion, and G45-f fails only at f4.

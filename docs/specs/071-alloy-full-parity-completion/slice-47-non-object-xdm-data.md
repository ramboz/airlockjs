---
status: ready
frame_review: false
dependencies: [071-45]
last_verified: 2026-12-11
---

## Slice 071-47 — a non-object `xdm` or `data` rejects before the hook, as in stock (hold H4b)

**Goal:** (Status: ready; base `464c9d226a5b6f9dc5dbaf1e4295c15f82d21745` on `vendor-adobe`.) Source: Opus queue screen after 071-46 (`queue-screen-071-46.md`), section 1 (READY = H4b). Authority: the spec-071 parity bar (make every rejection stock does make), inside owner decision 1 post-071-34 (R-G). Template: 071-45 D4 (a non-object top-level `options` already rejects with a bridge-written `Error`). Holds H1, H3, H4, H5, H6 are not touched.

**Plain summary.** When page code passes a string, number, boolean or array as `xdm` or `data` to `sendEvent`, stock Alloy rejects the call and sends nothing. The bridge resolves it, runs `onBeforeEventSend`, and egresses an event with `xdm: {}` and `data` dropped. That inflates Analytics and Edge hits with contentless events. Fix: in `sendEvent` in `adapters/eds/alloy-bridge.js`, right after the options destructure and before any clone or hook, reject when `xdm` or `data` is non-null and not an object-type value (stock `isObject` negated).

**Main tradeoff:** a few lines in the bridge, no new type, capability, contract or egress. A call that used to egress an empty event now fails as a rejected promise, which is what stock does. `core/`, the worker, the seal, the connector, contracts and allowlists have no diff.

### Stock evidence (two retained local copies, executed in node)

(N) = `probes/alloy-worker/node_modules/@adobe/alloy-core` (1.2.2). (O) = `~/Projects/misc/alloy` (2.21.1). Local copies only; no network, browser or real SDK.

Predicate source (both copies, `src/utils/isObject.js`): `!isNil(value) && !Array.isArray(value) && typeof value === "object"`. The validator (`src/components/DataCollector/validateUserEventOptions.js`, both copies) declares `xdm: objectOf({eventType, identityMap})` and `data: objectOf({})`, so an `isObject`-false, non-nil value rejects.

Command run (scratch harness, not committed; it cannot be re-run from the repo, so the Phase B test rows are the reproducible record: AC1 and AC3 pin each verdict in this table on the bridge side, and the Phase B report lists the harness output): `node stock47.mjs`, which imports each copy's `validateUserEventOptions.js` default export and calls it as `v({ options })` with one row each:

| `options` | N | O |
|---|---|---|
| `xdm: "abc"`, `5`, `true`, `[1]`, `JSON.stringify({a:1})`, `new Proxy([], {})` | REJECT | REJECT |
| `data: "abc"`, `5`, `true`, `[1]`, `() => 1` | REJECT | REJECT |
| `xdm: null`, `xdm: undefined`, `xdm: {}`, `data: null` | RESOLVE | RESOLVE |
| `xdm: new Date()`, `Object.create(null)`, `new String("a")`, `new Proxy({}, {})` | RESOLVE | RESOLVE |
| `data: new Map()` | RESOLVE | RESOLVE |

N = O on every row.

### Current behavior (cites at base `464c9d22`, `adapters/eds/alloy-bridge.js`)

1. `sendEvent` destructures `xdm`/`data` (`:261`) and builds `content = { xdm: clone(xdm) || {}, ...(data === undefined ? {} : { data: clone(data) }) }` (`:283`). `clone` is a JSON round trip, so `clone("abc")` is `"abc"`, `clone(0)` is `0` (then `|| {}` gives `{}` for a falsy `xdm`) and `clone([1])` is `[1]`.
2. `runBeforeEventSend` (`adapters/eds/before-event-send.js:77`) takes `clone(content.xdm) || {}` and merges it with the stock context, which is where a primitive or array `xdm` becomes an object (`{}` plus context). The hook runs once. The bridge passes a non-object `data` to the handle unchanged (`:302-304`); it is lost downstream when the connector builds the Alloy call (the screen observed `xdm: {}`, `data: undefined` at Alloy).
3. Only with `type` set: a primitive `xdm` (`"abc"`, `5`, `true`, JSON string) hits `content.xdm.eventType = type` (`:294`), a TypeError in strict mode, so those calls already reject at base with hook=0 and no handle call. An array `xdm` does not throw there. Date and boxed-String `xdm` with `type` also throw that TypeError at base and after the fix, while stock resolves them (residual 2).
4. A function `data` or `xdm` already rejects by accident (the JSON copy throws).

### Decisions

- **D1 — reject before everything else.** After the destructure: `const notObject = (v) => v != null && (typeof v !== "object" || Array.isArray(v));` and `if (notObject(xdm) || notObject(data)) throw new Error("airlock sendEvent: xdm and data must be objects");`. Stock `isObject` negated. `null`/`undefined` pass (stock `objectOf` skips nil). The check runs before the clone, the hook and the handle call, so the hook runs zero times and the handle is not called.
- **D2 — text.** The message follows the 071-45 D4 convention (bridge-written; the real-SDK text is held to H2). No stock message text is pinned.
- **D3 — lightweight decision** under ADR-0060 appended to `docs/decisions/lightweight-decisions.md`.

### Acceptance criteria (R rows fail at base by assertion; rows are built without `type` unless stated; the AC1 and AC2 setups configure an `onBeforeEventSend` hook that returns the event, since the hook count and the `xdm: {}` at the handle depend on it)

1. **AC1 (R47-1).** For each `xdm` ∈ {`"abc"`, `5`, `true`, `0`, `false`, `""`, `[1]`, `JSON.stringify({...})`, `new Proxy([], {})`} and `data` ∈ {`"abc"`, `5`, `true`, `0`, `false`, `""`, `[1]`}, called without `type`, `sendEvent` rejects, `handle.sendEvent` is not called and the hook does not run. RED at `464c9d22` with the hook configured: all resolve with the hook run once and the handle called once. (Without a hook the handle would receive the primitive `xdm` as given and Alloy the connector default `{eventType: "web.webpagedetails.pageViews"}`; a no-hook row is not claimed.) The falsy primitives (`0`, `false`, `""`) pin the `!= null` test against a truthiness check.
2. **AC1b (guard, already rejects at base).** The same primitive `xdm` rows (`"abc"`, `5`, `true`, JSON string) with `type: "t"` reject at base (TypeError from `content.xdm.eventType = type`) and after the fix, hook=0, no handle call. Array `xdm` with `type` is not in this guard: it resolves at base and is covered by AC1 without `type`.
3. **AC2 (R47-2, egress).** At the connector level, the bridge event fed through `toDescriptor` and `connector.handle` with a fake Alloy makes no Alloy `sendEvent` call for an AC1 input, because the bridge rejects first. At base, with the hook configured, one call is made with `xdm: {}` and no `data`: the bridge hands the non-object `data` to the handle, and the connector's Alloy call drops it.
4. **AC3 (guards, green before and after).** All rows run without `type`.
   - `xdm`/`data` `null` and `undefined`, `{}`, a Date-valued field, null-proto `xdm`, `Proxy({})` `xdm`, `Map` `data`, `new Date()` as `xdm`, and boxed `String` `xdm` resolve.
   - `data: () => 1` and a BigInt `xdm` (`1n`) reject before and after the fix (accidental rejection, stock rejects both).
   - The 071-44 eventType precedence rows and the 071-45 non-object-options rows stay green.
5. **AC4.** All claims are verdicts and handle calls only. No stock message text is pinned.

### Mutations (each alone, then reverted; run over the 071-35..47 tests in Phase B)

| # | Mutation | Expected killer |
|---|---|---|
| M1 | drop the `Array.isArray` clause | R47-1 (`[1]`, `Proxy([])` resolve) |
| M2 | drop the `v != null &&` clause (`undefined` then rejects) | AC3 `xdm: undefined` / `data: undefined` guards |
| M3 | check `xdm` only | R47-1 `data` rows |
| M4 | check `data` only | R47-1 `xdm` rows |
| M5 | place the check after `runBeforeEventSend` | R47-1 (`hook` count 0) |
| M6 | drop the `typeof v !== "object"` clause (arrays only) | R47-1 string/number/boolean rows |
| M7 | truthiness check (`v && ...`) instead of `v != null` | R47-1 `0`, `false`, `""` rows |

### Files to change (Phase B)

1. `adapters/eds/alloy-bridge.js` `sendEvent` only.
2. New `test/adobe-071-47-non-object-xdm-data.test.js` (RED commit first; test data built without `Object.assign` over the shape under test).
3. Docs: this slice (mark done), `spec.md` slice index, `docs/specs/README.md` (regenerated), `docs/decisions/lightweight-decisions.md`, `CHANGELOG.md`, H4b note in the slice-45/46 Holds, slice-46 residuals 2, 4, 6, 7, 8, 9 tagged "accepted, G-edge (screen 071-46)".

### Residuals (out of scope)

1. Real-SDK rejection text goes to the H2 release live check.
2. A boxed `String` `xdm` copies as `{}` here and `{0:"a"}` in stock; a Date or `Map` as `xdm`/`data` resolves on both sides with different own-key copies (G-edge, screen 071-46; verdict matches). With `type` set, a Date or boxed-String `xdm` rejects here (TypeError from `content.xdm.eventType = type`, before and after this slice) while stock resolves: an out-of-scope G-edge verdict difference, doc only.
3. H3 (hook before the chamber's own validation for other invalid shapes) is unchanged.

### Holds

H1, H3, H4, H5, H6 are untouched. No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

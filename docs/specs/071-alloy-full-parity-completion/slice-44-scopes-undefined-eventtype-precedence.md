---
status: done
frame_review: false
dependencies: [071-43]
last_verified: 2026-12-11
---

## Slice 071-44 — a top-level `decisionScopes` keeps `undefined`/holes as `undefined`, and an explicit `xdm.eventType` wins over `type` (R4, R3; 071-42 residual 1, 071-43 residual 1)

**Goal:** (Status: done; base `fd6621a3c824904ce07c1a573b211a6dbead6d1b` on `vendor-adobe`.) Source: Opus queue screen R4 and R3 (`queue-screen-071-43.md`). Authority: owner decision 1 (R-G, "forwards bridge values to validation") and the spec-071 parity bar.

**Plain summary.** Two small bridge-side differences from stock, both settled offline from retained stock source.
1. A top-level `decisionScopes` entry that is `undefined` (or a hole) is sent to the handle as `null`. Stock checks uniqueness on `String(item)`, so `[undefined, null]` is accepted by stock but the bridge turns it into `[null, null]`, which the chamber rejects; `[undefined, "undefined"]` is rejected by stock but becomes `[null, "undefined"]`, which passes. Fix: keep `undefined` as `undefined`, as the nested `personalization` path already does.
2. A `type` option overwrites an explicit `xdm.eventType` of `""`, `null`, `0`, `false` or an own `undefined`. In stock the user's xdm is merged after `type`, so the user's value wins (and `0` / `false` are rejected by `string()`). Fix: seed `type` only when the original `xdm` does not carry an `eventType`.
**Main tradeoff:** none on the wire. `undefined` and `null` both serialize to `null`, so request bytes are identical; only the handle payload and the validation verdict change. No new message type, capability, contract or egress.

### Stock evidence (pinned `a175b806` is not on disk; two retained copies bracket it)

(N) = `probes/alloy-worker/node_modules/@adobe/alloy-core/src` (package `@adobe/alloy-core` 1.2.2, the alloy 2.35.0 line). (O) = `~/Projects/misc/alloy` (`src/` 2.21.1; its `node_modules/@adobe/alloy/libEs5` is a different package, 2.24.0-beta.2).

- `isUnique` keys on the string form of each item. (N) `utils/isUnique.js:21` `    if (item in storedVals) {` and `:24` `    storedVals[item] = true;`. (O) `src/utils/isUnique.js:21` and `:24` are the same text; (O) `node_modules/@adobe/alloy/libEs5/utils/isUnique.js:24` `    if (item in storedVals) {` and `:27` `    storedVals[item] = true;`. The list is validated with `arrayOf(string()).uniqueItems()` ((N) `components/DataCollector/validateUserEventOptions.js:40` `    decisionScopes: arrayOf(string()).uniqueItems(),`).
- The user xdm is set, then `type` merged, then the user xdm merged again. (N) `components/DataCollector/index.js:42` `          event.setUserXdm(xdm);`, `:45-48` `          if (type) {` / `            event.mergeXdm({` / `              eventType: type,`. (O) `src/components/DataCollector/index.js:42` `          event.setUserXdm(xdm);` and the same `if (type)` merge below it. Finalize: (N) `core/createEvent.js:114-115` `      if (userXdm) {` / `        this.mergeXdm(userXdm);`; (O) `src/core/createEvent.js:117-118` same text.
- `deepAssign` writes any non-object value over the target. (N) `utils/deepAssign.js:29` `    target[key] = source[key];`; (O) `src/utils/deepAssign.js:23` `    target[key] = source[key];`; it walks own enumerable keys only: (N) `utils/deepAssign.js:20`, (O) `:17` (`Object.keys(source)`). But the options validator runs before `run` ((N/O) `validateCommandOptions.js:24`; `validateUserEventOptions` (N) `:33-34`, (O) `:31-32`) and `createObjectOfValidator.js:23` reads `value[subKey]` with a full property read and `:28-29` writes it back as an own enumerable key. So an inherited, non-enumerable or Proxy-`get` `eventType` becomes an own key before `deepAssign` and beats `type` (run against both copies by the reviewer: each gives `{"eventType":"x"}`; an inherited `0` is rejected, "Expected a string, but got 0").
- `eventType` is validated as a string: (N) `components/DataCollector/validateUserEventOptions.js:34` `      eventType: string(),`.

### Current behavior (cites at HEAD `fd6621a3`)

1. `adapters/eds/alloy-bridge.js:103` (`scopesClone`): `    if (e === undefined) return null;`; `:250` sends `decisionScopes: scopesClone(decisionScopes)`. The connector forwards the list as given (`connectors/alloy/connector.js:460-470`).
2. `adapters/eds/alloy-bridge.js:238`: `    if (typeof type === "string" && type && !content.xdm.eventType) content.xdm.eventType = type;`, which reads the cloned xdm (the clone drops own `undefined` keys and the check is falsy-based).

### Decisions

- **D1 — `scopesClone` keeps `undefined`.** Holes become `undefined` through `Array.from`, as in `scopeListClone` (071-43 D3). Payload bytes after serialization are unchanged.
- **D2 — seed `type` from the original `xdm`, stock-faithfully.** Skip seeding when `xdm` is a non-null object and either `Object.keys(xdm).includes("eventType")` (own enumerable key, including an own `undefined`) or a single property read `xdm.eventType !== undefined` (inherited, non-enumerable, Proxy `get`). When the value came only from the read, carry its JSON-clone into `content.xdm.eventType` (the `clone` drops it otherwise), so the hook and the handle see it. A missing, null or non-object `xdm`, and an object with neither, still seed `type`. The check reads the original `xdm`, not `content.xdm`.
- **D3 — unchanged.** `type: ""` does not seed (G39-b). The xdm clone, hook order and the 071-39 rules are not touched. `core/`, the worker and the seal have no diff.
- **D4 — lightweight decision** under ADR-0060 in `docs/decisions/lightweight-decisions.md`.

### Acceptance criteria (R fails at base by assertion; no assertion stringifies a value that may hold a Symbol)

- **R44-1.** `decisionScopes:[undefined, null]` reaches the handle with length 2, `undefined` at 0, `null` at 1.
- **R44-2.** `[, null]` has `undefined` at 0; `[undefined, "undefined"]` keeps `undefined` and the string.
- **R44-3.** End to end with a fake Alloy applying `isUnique` keyed on `String(item)`: `[undefined, null]` and `["a", undefined, null]` resolve; `[undefined, "undefined"]` rejects (unique) and sends nothing.
- **R44-4.** `{type:"t", xdm:{eventType: ""|null|0|false}}` reaches the handle as `""`, `null`, `0`, `false`; an own `undefined` stays absent on the wire. (In stock an own-undefined `eventType` reaches the hook as present-undefined and is dropped at serialization; the bridge's JSON clone (H4) drops it before the hook, so the bytes are identical and the hook-visible difference is the existing H4 posture.)
- **R44-5.** End to end with a fake Alloy applying `string()`: `eventType` `0` and `false` reject and send nothing; `""` and `null` resolve with that value.
- **G44-a.** `["a","a"]` and `[null,null]` still reject; `[undefined]` resolves.
- **G44-b.** Strings, `null`, `NaN`, Proxy arrays and `[]` keep their handling; `["a", undefined, null]` serializes to `["a",null,null]`.
- **G44-c.** `{type:"t", xdm:{}}`, `{type:"t"}` (no xdm) and an xdm without `eventType` seed `"t"`; `xdm.eventType:"x"` wins.
- **G44-e.** An inherited `eventType` `"x"`, a non-enumerable own `eventType` `"x"`, and a Proxy whose `get` trap returns `"x"` (liar, `getOwnPropertyDescriptor`/`ownKeys` disagree), each with `type:"t"`, give `"x"` (stock's validator read-and-write-back). **G44-h.** The hook sees the carried inherited `"x"` (and the cloned NaN/Symbol forms).
- **G44-d.** `{type:""}` does not seed, with or without an xdm.
- **G44-g.** `eventType` `NaN` reaches the handle as `null`; a Symbol and a function leave it absent; `type` does not seed (residual 1).
- **G44-f.** The 071-35, 039, 041, 042 and 043 tests stay green (after revising the G41-a and G42-a `[null, ...]` pins in Phase B).

### Listed mutations (each alone, then reverted; run at the final commit over the 071-35/39/41/42/43/44 tests)

| # | Mutation | Expected killer | Result |
|---|---|---|---|
| M1 | `scopesClone` maps `undefined` to `null` again | R44-1, R44-3 | KILLED: R44-1, R44-2, R44-3, G41-a, G42-a |
| M2 | `scopesClone` keeps `undefined` but maps holes to `null` | R44-2 | KILLED: R44-1, R44-2, R44-3, G41-a, G42-a (this form maps every `undefined`, holes included, so it equals M1; the hole-only form `(e, i) => (i in arr ? e : null)` was run separately: KILLED by R44-2, G41-a, G42-a) |
| M3 | seeding ignores the original xdm (reads `content.xdm.eventType` falsy) | R44-4 | KILLED: R44-4, R44-5, G44-g |
| M4 | seed skipped only when `xdm.eventType !== undefined` (no own-key check) | R44-4 (own `undefined` case: the mutant seeds `"t"`, the test expects the key absent) | KILLED: R44-4 (own `undefined`), G44-e (the Proxy case and the non-enumerable case) |
| M5 | seed skipped when `xdm` is any object (drops the eventType check) | G44-c | KILLED: G44-c, G44-e, G39-b, G41-b, G42-e |
| M6 | seed skipped when `xdm` is null or absent | G44-c | KILLED: G44-c |
| Y1 | seed skipped on the read clause only (drop the own-key clause) | R44-4 | KILLED: R44-4 (own `undefined`) |
| Y2 | seed skipped on the own-key clause only (drop the read clause) | G44-e, G44-h | KILLED: G44-e, G44-h |
| Y3 | drop the carry step | G44-e, G44-h | KILLED: G44-e, G44-h |
| Y4 | carry the read value without cloning it | none | SURVIVED, equivalent only at this boundary: the carried value is re-cloned by the hook (`before-event-send.js:77`, `clone(content.xdm)`) and by the handle's JSON serialization, so for any `eventType` value the observable hook input and wire bytes are identical; it differs only in the in-memory `content.xdm` between those two steps, which no caller can observe. Pinned clone posture (inherited NaN -> null, Symbol -> absent) in G44-g/G44-h passes on both. |
| M8 | `objXdm` drops the null check (`typeof xdm === "object"` only) | G44-c | KILLED: G44-c (`Object.keys(null)` throws on `xdm:null`) |
| M7 | `type: ""` seeds | G44-d | KILLED: G44-d, G39-b |

### Files to change

1. `adapters/eds/alloy-bridge.js`: `scopesClone` and the seed line.
2. Tests: `test/adobe-071-44-scopes-undefined-eventtype.test.js` (RED first); revise G41-a and G42-a pins.
3. Docs: this slice, the spec row, `CHANGELOG.md`, lightweight-decisions, 071-42/071-43 residuals.

### Residuals (out of scope)

1. A `NaN`, Symbol or function `eventType` is changed by the JSON clone (H4 clone posture): `NaN` reaches the handle as `eventType: null` (key kept); a Symbol or function is dropped (key absent). Stock rejects all three with `string()`. **Behavior change from D2:** at base `{type:"t", xdm:{eventType: NaN|Symbol()|fn}}` gave `"t"` (the cloned xdm had no or a falsy `eventType`); after D2 the own key suppresses the seed, so the event carries `null` (NaN) or none (Symbol, function). Pinned by G44-g; not turned into a rejection, which needs the H4 clone change.
2. A non-string inherited `eventType` (e.g. inherited `0`) is carried as an own `xdm.eventType`, which `string()` rejects (R44-5), so the verdict matches stock; only the rejection site and error text differ (stock rejects in its options validator). H2/H4 class, not changed here.
3. The real-SDK rejection text is unverified offline (live hold).

### Holds

No live, browser, real-SDK, download, push or PR work. `AIRLOCK_REAL_CHROMIUM` stays unset.

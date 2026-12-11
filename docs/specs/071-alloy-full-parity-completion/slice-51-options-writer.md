---
status: done
frame_review: true
dependencies: [071-47, 071-48]
last_verified: 2026-12-11
---

## Slice 071-51 — a non-object `edgeConfigOverrides` rejects before the hook, and a valid `advertising` lets a hook-dropped call spend the grouped click, as in stock

**Goal:** (Status: done; base `f6b864bde8364d3acaca89e8a76a475cae3866a5` on `vendor-adobe`.) Source: Opus queue screen after 071-50 (`queue-screen-071-50.md`), section `READY: 071-51`. Authority: the spec-071 parity bar; the owner's hold-batch-071-47 decision that closed H4b (reject a non-object before the hook); owner decision post-071-34 item 3 (R-E: a dropped call spends the grouped click exactly when stock would). Steer: open nothing for pathological shapes (G-edge). H7 (`setConsent` identityMap) awaits the owner and is not touched.

**Plain summary.** Two small gaps in the page `sendEvent` options check. (a) `edgeConfigOverrides` of `"abc"`, `5`, `true`, `[1]`, `""`, `0` or `false` is rejected by stock before anything runs; the bridge resolves, runs the hook and sends the event. Fix: fold it into the 071-47 `notObject` throw. (b) `advertising` is a stock option key but missing from the bridge's key list, so a call carrying a valid one is treated as unknown and a hook drop keeps the grouped click that stock would spend. Fix: add the key and stock's shape check to `clickReachable`.

**Main tradeoff:** two edits in `adapters/eds/alloy-bridge.js`. The object-valued `edgeConfigOverrides` stays host-owned (warned, not carried): this slice only narrows the 071-42 queue-screen ruling ("not reopened") to object values, via a new lightweight-decisions entry. No worker, core, seal or connector diff.

### Stock evidence (two retained local copies; executed in node)

(N) = `/Users/ramboz/Projects/misc/airlock/probes/alloy-worker/node_modules` `@adobe/alloy-core` 1.2.2. (O) = `~/Projects/misc/alloy` 2.21.1. Local copies only.

- `edgeConfigOverrides: validateConfigOverride` sits inside the `objectOf({...}).required().noUnknownFields()` event validator: N `components/DataCollector/validateUserEventOptions.js:51`, O `components/DataCollector/validateUserEventOptions.js:49`. `validateConfigOverride` is `objectOf({})` (N and O `utils/validateConfigOverride.js:14`), so a non-nil non-object (a string, number, boolean or array) is rejected. Validation runs before the event is built (`injectExecuteCommand.js`: O 2.21.1 `:61-65`; N 1.2.2 `:73-77`), so the hook never runs.
- `advertising: objectOf({ handleAdvertisingData: enumOf(DISABLED, WAIT, AUTO).default(DISABLED) })`: N `validateUserEventOptions.js:52-54`, constants `constants/consentStatus.js:16-18` (`disabled`, `wait`, `auto`). O 2.21.1 has no `advertising` key (it has `initializePersonalization` instead, O `:50`), so O is not evidence for (b); N is, and the queue records 2.31.1 as carrying it.
- Executed against N's validator (`node`, scratch script, not committed): `edgeConfigOverrides` `"abc"`, `""`, `5`, `0`, `true`, `false`, `[1]` REJECT; `{}`, `{datastreamId:"x"}`, `null`, `undefined` RESOLVE. `advertising` `{handleAdvertisingData:"auto"}`, `{}`, `null`, and `{handleAdvertisingData:"wait", y:1}` RESOLVE; `{handleAdvertisingData:"bogus"}` and `"x"` REJECT.
- **Correction to the queue text.** The queue says `clickReachable` should accept an `advertising` object "with no other keys". N's inner `objectOf` has no `noUnknownFields()`, so an extra key inside `advertising` resolves in stock. This slice follows the executed result: the shape check is nil, or a plain object whose `handleAdvertisingData` is nil or one of `disabled|wait|auto`, extra keys allowed.
- Union-of-versions key policy: `STOCK_OPTION_KEYS` is the union of the keys any pinned/retained version accepts (`advertising` from N, `initializePersonalization` from O). A key one version rejects is still treated as reachable; see Residual 3.
- The click behavior on a hook drop is 071-48's evidence (stock recalls before the hook, only for a call that passed validation).

### Current behavior (cites at base `f6b864bd`, `adapters/eds/alloy-bridge.js`)

1. `sendEvent` rejects non-object `xdm`/`data` at `:302-303` (071-47). `edgeConfigOverrides` is read at `:300` and only warned about when it has keys (`:305-307`); `"abc"` has keys, so a diagnostic is emitted and the call goes on, with `5`, `true`, `""`, `0`, `false` simply passing.
2. `STOCK_OPTION_KEYS` (`:225`) has no `advertising`, so `clickReachable()` (`:343`) returns false for any call carrying it, and a hook drop keeps the click.
3. The comment at `:338` says `edgeConfigOverrides` is not checked by the click path; `:343` does check it.

### Decisions

- **D1.** Extend the 071-47 throw: `if (notObject(xdm) || notObject(data) || notObject(edgeConfigOverrides)) throw ...`, before the diagnostic, the clones and the hook. Message text updated to name the three keys; no stock text is pinned.
- **D2.** Add `advertising` to `STOCK_OPTION_KEYS`; `clickReachable` returns false when `advertising` is non-nil and (not a plain object, or `handleAdvertisingData` is non-nil and not one of `disabled|wait|auto`). `advertising` is already forwarded to the handle through `cloneUnknownOptions` (`alloy-bridge.js:263-272`; it is not in `CONSUMED_OPTIONS`), unchanged. D2b: the now-dead `edgeConfigOverrides` check in `clickReachable` (`:343`) is removed, since D1 rejects every non-object value before `clickReachable` can run; the 071-48 probe mutants M14 and M14b target only that check and are removed with it (the object-value guard R48-7 stays green).
- **D3.** Fix the stale comment at `:338` to say `edgeConfigOverrides` is rejected earlier (D1) and no longer checked here.
- **D4.** `initializePersonalization` stays in the key set (version skew, deferred to the live batch).

### Acceptance criteria (R rows fail at base by assertion; G rows pass before and after; every row goes through `createAlloyCommandBridge(handle)` and a real `bootAlloy` handle with a recording `Worker`, like the 071-47/071-48 tests)

1. **AC1 (R51-1..7).** `edgeConfigOverrides` ∈ {`"abc"`, `5`, `true`, `[1]`, `""`, `0`, `false`}: `sendEvent` rejects with an `Error`, the hook runs 0 times, the handle is not called, no event reaches the worker, and no `unsupported-option` diagnostic is emitted (the throw precedes it; this matters for `"abc"` and `[1]`, which have keys). RED at base: resolves, hook once, event sent (and a diagnostic for `"abc"`/`[1]`).
2. **AC2 (G51-1..).** `null`, `undefined`, `{}` and `{datastreamId:"x"}`: resolves, hook once, one event sent; the `unsupported-option` diagnostic fires only for a non-empty object (`{datastreamId:"x"}`), not for `{}`, `null` or `undefined`, and the override is not carried. Green at base.
3. **AC3 (R51-8).** With a dropping hook and a saved grouped click, `advertising:{handleAdvertisingData:"auto"}` (also `wait`, `disabled`, `{}`, `{handleAdvertisingData:"wait",y:1}` (extra key, stock resolves) and `{handleAdvertisingData:null}`) spends the click: the next pass-through named event carries no `webInteraction`. RED at base: click kept.
4. **AC4 (G51).** `advertising:{handleAdvertisingData:"bogus"}` and `advertising:"x"` keep the click under a dropping hook. Green at base.
5. **AC5.** The 071-47 and 071-48 suites stay green; no stock message text is pinned.

### Mutations (each alone, reverted; run in Phase B in `probes/`)

- M1: restrict the reject to truthy values (revives `""`, `0`, `false`).
- M2: move the check after `runBeforeEventSend` (revives the hook-ran rows).
- M3: drop `advertising` from `STOCK_OPTION_KEYS` (revives AC3).
- M4: accept any `handleAdvertisingData` (breaks AC4).
- M5b: reject an `advertising` object with an unknown inner key (an inner `noUnknownFields`; breaks the extra-key AC3 row).
- M5: reject object `edgeConfigOverrides` too (breaks AC2).

### Files to change (Phase B)

1. `adapters/eds/alloy-bridge.js`.
2. New `test/adobe-071-51-options-writer.test.js` (RED commit first) and `probes/options-writer-mutants.mjs`.
3. `probes/h5-hook-drop-mutants.mjs`: remove M14 and M14b (their target check is deleted by D2b).
4. Docs: this slice (mark done), `spec.md` index, `docs/specs/README.md`, `CHANGELOG.md`, and a NEW entry in `docs/decisions/lightweight-decisions.md` that narrows the 071-42 queue-screen ruling ("`edgeConfigOverrides` host-owned, not reopened", recorded in `queue-screen-071-42.md` and the 071-42 slice, not in lightweight-decisions) to object values.

### Residuals (out of scope)

1. `setConsent` with a non-object `edgeConfigOverrides` or an unknown key: stock rejects, ours applies the consent (G-edge, accepted).
2. `advertising` values the bridge resolves but the chamber's real Alloy rejects (`bogus`): only the page promise differs (G-edge).
3. `initializePersonalization`: in O, not in N; confirm against 2.31.1 or the live batch (H2) before removal. Key policy (G-edge): the union of versions is accepted, so a call carrying a key only one version accepts is click-reachable.
4. `window.__alloyMonitors` KEEP line is a separate hygiene item.

### Holds

H7 awaits the owner. H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, download, push or PR work.

### Outcome

Fixed in `2395dec4` (RED `5b96a53c`, 14 failing at base by assertion). `alloy-bridge.js`: the 071-47 `notObject` throw now covers `edgeConfigOverrides`; `advertising` joined `STOCK_OPTION_KEYS` with `advertisingRejected` in `clickReachable`; the dead `edgeConfigOverrides` check in `clickReachable` was removed (071-48 probe M14/M14b removed with it). Mutant probe: `probes/options-writer-mutants.mjs` (10/10 killed); the 071-48 probe is 34/34 killed.

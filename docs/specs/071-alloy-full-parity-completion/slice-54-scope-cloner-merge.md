---
status: done
frame_review: false
dependencies: [071-41, 071-42, 071-43, 071-53]
last_verified: 2026-12-11
---

## Slice 071-54 — one scope-list cloner instead of two near-duplicates (fresh cross-slice review finding 4)

**Goal:** (Status: done; base `348a69d6e98bda374ee2511c16841a02fd7cfdff` on `vendor-adobe`.) Source: the fresh cross-slice review of 071-36..52 (findings file sha256 `0c3f63448dcd42d55473be28db623e568a902d09b1356f9a0610ea4f26f0e362`). Findings 1, 2, 3, 5 were fixed in 071-53. This slice takes only finding 4 (NIT).

**Plain summary.** `adapters/eds/alloy-bridge.js` has two cloners for decision-scope arrays: `scopesClone` (top-level `decisionScopes`, 071-42) and `scopeListClone` (`personalization.decisionScopes` / `surfaces`, 071-43). Their per-entry copy loop is identical. Merge them into one helper with a mode flag; both call sites keep exactly the same accept/reject behavior and output. The finding's second half (the `{}` sentinel makes Alloy's message quote `{}`) cannot be aligned cheaply; see Residuals.

**Main tradeoff.** None in behavior: a pure refactor. The only risk is a call site picking the wrong mode, which the guards pin.

### Current behavior (cites at base `348a69d6`)

1. `scopesClone` (`alloy-bridge.js:116`) copies per entry only: `undefined`/`null`/string kept, other entries through `lenient`, a throwing copy or a `null`/string copy becomes `{}`. It does not walk for function/Symbol entries and does not try `structuredClone` on the whole array (071-42: the hook-level validator rejects those earlier).
2. `scopeListClone` (`:130`) first runs `rejectOpaqueEntries` (function/Symbol entry -> DataCloneError), then `structuredClone(arr)` whole, and only when that throws does the same per-entry copy as 1.
3. Call sites: `:379` (`scopesClone`, top-level `decisionScopes`) and `:254` (`scopeListClone`, personalization `decisionScopes`/`surfaces`).

### Decisions

- **D1.** One helper `scopeListClone(arr, whole)` with the per-entry copy loop inline (no separate per-entry function). `whole = false` is the 071-42 mode (per-entry only); `whole = true` is the 071-43 mode (opaque walk, whole `structuredClone`, per-entry fallback). Call sites pass the mode; no other change.
- **D1b (amendment 2026-12-11, frame review v1).** The top-level opaque walk at `alloy-bridge.js:327` (pre-hook) and the `scopeListClone(…, false)` call (post-hook) stay where they are; top-level mode does no opaque walk inside the helper (a function/Symbol entry already rejects pre-hook, guarded by G54-3).
- **D2 (error text).** Stock's validator quotes `JSON.stringify(value)` of the original (alloy-core `src/utils/validation/utils.js:163-169`; entry level, e.g. `'decisionScopes[0]': Expected a string, but got {}.` for ours versus the original JSON for stock). Ours reaches the same validator with the `{}` sentinel, so the quoted value is `{}`. Aligning it would require a sentinel whose JSON form is the original, which does not survive the worker boundary (`structuredClone` drops `toJSON`) and risks the accept/reject outcome. Not done; recorded as Residual 1. Accept/reject is unchanged.

### Acceptance criteria (all G: pass at base and after; no behavior changes)

1. **AC1 (G54-1).** Top-level mode copies per entry: hole `[, "a"]` -> `[undefined, "a"]` (not sparse), shared entry `[o, o]` -> two distinct copies.
2. **AC2 (G54-2).** Personalization mode (both keys) copies whole: hole stays sparse, shared entry stays shared (`structuredClone`). A Date does not distinguish the modes (both copy it), so holes and shared refs are the discriminators.
3. **AC3 (G54-3).** Top-level function/Symbol entry rejects `DataCloneError` before the hook, nothing sent (the walk stays pre-hook at `:327`).
4. **AC4 (G54-4, 4b).** Proxy arrays take the per-entry fallback in all three positions (`undefined`/`null` kept, Proxy entry copied); personalization Proxy entries around a Date or a `toJSON` instance are objects (`{}` for the latter).
5. **AC5 (G54-5).** Plain string arrays are identical in all positions.
6. **AC6.** The 071-41..44 suites pass unchanged (existing killers G42-a, G43-b, R44-2 also catch M1/M2); one per-entry copy loop; docs updated (this slice, spec index, README board, CHANGELOG).

### AC → test map

`test/adobe-071-54-scope-cloner-merge.test.js` (G54-1..G54-5) plus `adobe-071-41/42/43/44`. Labels: `G54-n` (guard).

### Mutations (each alone, reverted; `probes/scope-cloner-merge-mutants.mjs`; every mutant killed)

M1 top-level site in whole mode; M1b personalization site per-entry; M2 whole branch dead; M3 opaque walk skipped in whole mode; M4 `undefined` -> `null` in the fallback; M5 null/string copy no longer `{}`; M6 throwing entry copy -> `null`.

### Residuals

1. Alloy's message for a bad `decisionScopes`/`surfaces` entry quotes `{}` where stock quotes the original JSON (D2). Same outcome (reject), different text. Revisit only on an owner decision.
2. Pathological validator shapes remain nits; the union-of-versions key policy (G-edge) is not reopened.

### Holds

H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, download, push or PR work.

### Outcome

Done (impl review v1 PASS). New `test/adobe-071-54-scope-cloner-merge.test.js` (G54-1..5, all green at base and after); `probes/scope-cloner-merge-mutants.mjs` kills 7/7; 071-4* suites green; full SDK-free vitest only the accepted failures; eslint clean.

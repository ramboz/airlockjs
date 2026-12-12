---
status: ready
frame_review: false
dependencies: [071-41, 071-42, 071-43, 071-53]
last_verified: 2026-12-11
---

## Slice 071-54 — one scope-list cloner instead of two near-duplicates (fresh cross-slice review finding 4)

**Goal:** (Status: ready; base `348a69d6e98bda374ee2511c16841a02fd7cfdff` on `vendor-adobe`.) Source: the fresh cross-slice review of 071-36..52 (findings file sha256 `0c3f63448dcd42d55473be28db623e568a902d09b1356f9a0610ea4f26f0e362`). Findings 1, 2, 3, 5 were fixed in 071-53. This slice takes only finding 4 (NIT).

**Plain summary.** `adapters/eds/alloy-bridge.js` has two cloners for decision-scope arrays: `scopesClone` (top-level `decisionScopes`, 071-42) and `scopeListClone` (`personalization.decisionScopes` / `surfaces`, 071-43). Their per-entry copy loop is identical. Merge them into one helper with a mode flag; both call sites keep exactly the same accept/reject behavior and output. The finding's second half (the `{}` sentinel makes Alloy's message quote `{}`) cannot be aligned cheaply; see Residuals.

**Main tradeoff.** None in behavior: a pure refactor. The only risk is a call site picking the wrong mode, which the guards pin.

### Current behavior (cites at base `348a69d6`)

1. `scopesClone` (`alloy-bridge.js:116`) copies per entry only: `undefined`/`null`/string kept, other entries through `lenient`, a throwing copy or a `null`/string copy becomes `{}`. It does not walk for function/Symbol entries and does not try `structuredClone` on the whole array (071-42: the hook-level validator rejects those earlier).
2. `scopeListClone` (`:130`) first runs `rejectOpaqueEntries` (function/Symbol entry -> DataCloneError), then `structuredClone(arr)` whole, and only when that throws does the same per-entry copy as 1.
3. Call sites: `:379` (`scopesClone`, top-level `decisionScopes`) and `:254` (`scopeListClone`, personalization `decisionScopes`/`surfaces`).

### Decisions

- **D1.** One helper `cloneScopeList(arr, whole)`; the per-entry copy lives once (`copyScopeEntries`). `whole = false` is the 071-42 mode (per-entry only); `whole = true` is the 071-43 mode (opaque walk, whole `structuredClone`, per-entry fallback). Call sites pass the mode; no other change.
- **D2 (error text).** Stock's validator quotes `JSON.stringify(value)` of the original (`src/utils/validation/utils.js:156`, `'path': Expected an array, but got <json>.`). Ours reaches the same validator with the `{}` sentinel, so the quoted value is `{}`. Aligning it would require a sentinel whose JSON form is the original, which does not survive the worker boundary (`structuredClone` drops `toJSON`) and risks the accept/reject outcome. Not done; recorded as Residual 1. Accept/reject is unchanged.

### Acceptance criteria (G guards pass at base and must pass after; no R row because no behavior changes)

1. **AC1 (G).** Top-level `decisionScopes` mode: the 071-42 rows (per-entry JSON-lossy entries, `undefined`/holes preserved, Proxy array) give identical output.
2. **AC2 (G).** `personalization.decisionScopes` / `surfaces` mode: the 071-43 R1 rows (function/Symbol entry rejects, whole `structuredClone` keeps payload, Proxy fallback) give identical output.
3. **AC3 (G).** The two modes stay distinct: an array with a payload only `structuredClone` keeps (e.g. a `Date` entry) is copied whole in personalization mode and per entry (via `lenient`) in top-level mode, same as base.
4. **AC4 (G).** The 071-41/42/43 suites pass unchanged; source has one per-entry copy loop and no `scopeListClone`/`scopesClone` definitions beyond the one helper.
5. **AC5.** Docs: this slice, spec index, README board, CHANGELOG.

### AC → test map plan

New `test/adobe-071-54-scope-cloner-merge.test.js` (G54-1..G54-3 through real `bootAlloy`, the 071-43 harness) plus the existing `adobe-071-41/42/43` suites as the pins. Labels: `G54-n` (guard).

### Mutations (each alone, reverted; `probes/scope-cloner-merge-mutants.mjs`)

- M1: mode flag inverted at one call site. M2: whole-`structuredClone` attempted in top-level mode. M3: opaque walk skipped in personalization mode. M4: per-entry fallback drops `undefined` -> `null`. M5: `{}` mapping removed. Every mutant must be killed.

### Residuals

1. Alloy's message for a bad `decisionScopes`/`surfaces` entry quotes `{}` where stock quotes the original JSON (D2). Same outcome (reject), different text. Revisit only on an owner decision.
2. Pathological validator shapes remain nits; the union-of-versions key policy (G-edge) is not reopened.

### Holds

H2 (live batch), H3, H4, H6 untouched. No live, browser, real-SDK, download, push or PR work.

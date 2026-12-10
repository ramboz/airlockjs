---
status: DONE
frame_review: true
dependencies: [071-16, 071-15, 071-11]
last_verified: 2026-12-09
---

## Slice 071-17 — SR-09 callback-throw parity and validator residuals (C7)

**Goal:** a page callback that throws in `subscribeRulesetItems` behaves like pinned Alloy 2.31.1: validation wraps every throw like stock, a replay throw rejects the subscribe promise, and a live throw skips the later subscribers and surfaces as a deferred unhandled rejection. Status: DONE (local and unpublished).

**Owner decision:** Q1/Q2 decided in favor of stock behavior. Record `sr09-live-callback-error-owner-decision.json`, sha256 `cba397f7d487cdd71d5c4151acb24a8a5a874fb99a4212245f3ded85d5d255b8`. It makes parts A, B and C required scope. This slice supersedes the A16 expectation in `test/eds-boot-alloy.test.js`, the R3/Z4 "does not stop the next subscriber" expectations, and the d1 entry at slice-15:66. Those DONE docs are not edited.

**Boundary:** rendering and same-message consumers finish before the raw error surfaces; page listeners may observe it; there is no new capability or egress path; broader callback-policy changes are not authorized.

**Evidence (pinned stock `a175b806`, read only, `packages/core/src`):**

- A. `createObjectOfValidator.js:23` reads each known key outside the per-key try; `:26-34` wraps the rest and keeps only `e.message`; `:37-41` re-reads own keys missing from `validatedObject`. `createNoUnknownFieldsValidator.js:16` checks `!schema[subKey]` (inherited names are not unknown). `utils.js:150-155` `assertValid` stringifies the value. `validateCommandOptions.js:23-28` wraps any throw as `Invalid subscribeRulesetItems command options:\n\t - ${e} For command documentation see: https://adobe.ly/3sHgQHb`, with `[alloy] ` added by handleError. Null options throw the engine's destructuring TypeError inside `run` (rejection).
- B. `createSubscribeRulesetItems.js:131-138` adds the subscription, then `emitOne` (`createSubscription.js:64-75`, no catch): the command rejects with `[alloy] <msg>` (`utils/toError.js:19-21`, `updateErrorMessage.js:13-20`, message assignment in try/catch) and the subscription stays registered.
- C. `createSubscription.js:55-62` `emit` has no catch, so later subscribers are skipped; `createApplyResponse.js:31` calls `lifecycle.onDecision` without await; `createLifecycle.js:43` runs the callback in `new Promise(resolve => resolve(callback(...)))`, so the throw is an unhandled rejection whose reason is the raw thrown value (no `toError`, no prefix). sendEvent is unaffected.

**Test plan (RED):**

- New `test/adobe-071-17-subscribe-validator-throw.test.js` (30 tests): A1-A11 wrap tests, B1-B5 replay tests, C1-C4 and C7-C8 live-throw tests are red; A12, G1-G4, B4, C5 (diag), C6 and C9 (sendEvent unchanged) are green guards.
- Rewrites in `test/eds-boot-alloy.test.js`: A16, R3, Z4 (red).
- Shared helper `test/helpers/capture-unhandled.js` swaps vitest's `unhandledRejection` listeners for a capturing one, waits a bounded time, then restores them, so a late rejection cannot fail another test.
- Engine text (BigInt, circular, null destructuring) is derived from the running engine.

**Product delta (FIX, not in RED):** `adapters/eds/index.js` only. Validator: a real destructure for null options; one try around validation with stock's `${new Error(errors.join("\n"))}` wrapper; one per-key try after the known-key read; registered copies built from elements already read. Replay: the job rethrows with stock's toError/updateErrorMessage semantics. Live: `rulesetItems` stops at the first throwing subscriber and `deliver` surfaces the raw reason via `Promise.reject` from a `try/finally` after `personalization.decided`.

**Governance (static check, not a test):** the deferred rejection reuses the existing `unhandledrejection` capture at `adapters/eds/index.js:1412-1414` (`bootHelixRum` `:1361`), which Node vitest cannot observe. The diff adds no new push, capability or egress path; chamber, capability and governed RUM are unchanged, and the ADR-0063 five-command allowlist is unchanged.

**Non-goals / holds:** 304 required / 0 accepted, no acceptance credit; no browser, real-SDK, live, deployment or download work.

## Reconciliation record

**Commits (on `663490f7`):** `1f432250` RED, `40c434cc` test-race amendment, `16043773` FIX, `96b1b980` RED r2, `860610f2` FIX r2, `fdfebfc2` RED r3, `b21452e7` FIX r3, `04084496` RED r4, `ac8b516c` FIX r4, plus this reconciliation commit. Only `adapters/eds/index.js` changed in product code.

**Witnessed counts:** RED `1f432250`: 21 red / 9 green in the new file, plus A16/R3/Z4 red. After amendment `40c434cc` against the old product: 24 red / 172 green across the 071-17 file plus `eds-boot-alloy` only (not the four-file focused set). FIX `16043773`: 30/30. r2 RED 3 red, FIX 33/33. r3 RED 4 red, FIX 37/37. r4 RED 1 red (R4-1; only the first failing copy, the number case, was witnessed), FIX 38/38.

**Amendment `40c434cc`:** an unawaited `subscribeRulesetItems` followed by a synchronous emission made the pending subscribe job replay the callback. The replay rejection was captured, so the original reds failed for the wrong reason. The amendment settles the subscribe (`tick`/`setTimeout(0)`) in `live()`, C1, C7-C9 and R3/Z4, and was re-witnessed red for the intended reasons.

**Review history:** frame v1-v4 CHANGES, v5 PASS. Final-source r1 FAIL (uniqueness message built from the caller's array instead of the validated copy; own `map`; unstringifiable throw in `sink-threw`), r2 FAIL (own `map` returning non-arrays; iteration by index), r3 FAIL (stored filter must be `instanceof Array`), r4 PASS (27-case stock differential, no differences, including Array subclass and cross-realm arrays; owner boundary confirmed).

**Validation:** 071-17 38/38; focused (071-17, 071-16, 071-15, `eds-boot-alloy`) 241/241; SDK-free suite 3369 passing with only the 3 allowed failures (adobe-compat-report x2, dom-chamber-host-prism); eslint clean; build succeeds.

**Retained differences:** `schemas: null` vs absent, no effect. No other.

**Supersession:** this slice supersedes the A16 expectation, the R3/Z4 expectations and the slice-15:66 d1 entry; DONE docs are not edited. The d1 and the two 071-16 validator residuals are resolved here.

**Owner decision record:** `sr09-live-callback-error-owner-decision.json`, sha256 `cba397f7d487cdd71d5c4151acb24a8a5a874fb99a4212245f3ded85d5d255b8`. Governance is the static check above; 304 required / 0 accepted unchanged.

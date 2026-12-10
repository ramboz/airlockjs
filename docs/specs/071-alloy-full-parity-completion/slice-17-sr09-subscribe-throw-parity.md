---
status: IN_PROGRESS
frame_review: true
dependencies: [071-16, 071-15, 071-11]
last_verified: 2026-12-09
---

## Slice 071-17 — SR-09 callback-throw parity and validator residuals (C7)

**Goal:** a page callback that throws in `subscribeRulesetItems` behaves like pinned Alloy 2.31.1: validation wraps every throw like stock, a replay throw rejects the subscribe promise, and a live throw skips the later subscribers and surfaces as a deferred unhandled rejection. Status: RED committed; the product FIX is pending.

**Owner decision:** Q1/Q2 decided in favor of stock behavior. Record `sr09-live-callback-error-owner-decision.json`, sha256 `cba397f7d487cdd71d5c4151acb24a8a5a874fb99a4212245f3ded85d5d255b8`. It makes parts A, B and C required scope. This slice supersedes the A16 expectation in `test/eds-boot-alloy.test.js`, the R3/Z4 "does not stop the next subscriber" expectations, and the d1 entry at slice-15:66. Those DONE docs are not edited.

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

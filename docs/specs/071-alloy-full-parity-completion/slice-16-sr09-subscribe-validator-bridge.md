---
status: DONE
frame_review: true
dependencies: [071-15, 069-01, 064-20]
last_verified: 2026-12-09
---

## Slice 071-16 — SR-09 `subscribeRulesetItems` options validator and bridge route (C6)

**Goal:** `subscribeRulesetItems` validates its options like pinned Alloy 2.31.1 (error text, ordering, unknown fields, null handling, validated array copies), and `alloy("subscribeRulesetItems", options)` routes to the handle on the main thread. Closes retained difference d2 from 071-15. No acceptance credit: 304 required / 0 accepted is unchanged.

**Evidence (pinned stock `a175b806`, read only, `packages/core/src`):**

- Validator `components/RulesEngine/createSubscribeRulesetItems.js:24-32`: `objectOf({ surfaces: arrayOf(string()).uniqueItems(), schemas: same, callback: callbackType().required() }).noUnknownFields()`.
- Executor `core/injectExecuteCommand.js:73-77, 100-110`: options default `{}`, validate before run, every failure rejects (never a synchronous throw), errors go through `handleError`.
- Wrapper `core/validateCommandOptions.js:13, 26`; prefix `core/injectHandleError.js:30`, `core/index.js:202-203`. Final text: `[alloy] Invalid subscribeRulesetItems command options:\n\t - Error: <inner> For command documentation see: https://adobe.ly/3sHgQHb`.
- Inner texts: top level `'undefined': Expected an object, but got "x".`; `'surfaces': Expected an array, but got "a".`; `'surfaces[0]': Expected a string, but got 1.`; `'surfaces': Expected array values to be unique, but got ["a","a"].` (only after the array passes); `'callback' is a required option`; `'callback': Expected a function, but got "x".`; `'<key>': Unknown field.` (own-key order, only when the known keys pass). Known keys are checked in the order surfaces, schemas, callback and joined by `\n`.
- `createNoUnknownFieldsValidator.js` looks keys up on a plain object, so inherited names (`constructor`) are not flagged; the port copies that.
- null options skip validation and `run(null)` throws a TypeError inside the promise chain: a rejection. null/undefined `surfaces`/`schemas` are skipped (no filter).
- objectOf/arrayOf return copies and `run` registers those, so later mutation of the page's arrays does not change filtering.

**Product delta (FIX, not in RED):**

- `adapters/eds/index.js` `subscribeRulesetItems`: a local port of the validator above, run inside the activation microtask. Any failure, including null or non-object options, is a promise rejection with an `Error` carrying the full `[alloy] ...` text. The validated copies of `surfaces`/`schemas` are what gets registered. Valid options behave as before. The literal `[alloy]` prefix is used because the adapter treats `alloyInstanceName` as inert.
- `adapters/eds/alloy-bridge.js`: one `case "subscribeRulesetItems": return handle.subscribeRulesetItems(options)` (direct main-thread route, like `applyPropositions`) and one header line. The ADR-0063 five-command chamber allowlist (`connectors/alloy/host-commands.js`) is unchanged; its pointer text stays true for the chamber path.

**Owned paths:** `adapters/eds/index.js`, `adapters/eds/alloy-bridge.js`, tests, this slice, `spec.md`, board. NOT owned: `core/`, `connectors/`, b4/browser/real-SDK tests, DONE slices 071-11..15 and their reviews.

**Acceptance Criteria:**

1. Non-object options, non-array filters, non-string or duplicate elements, a missing or non-function callback and unknown fields each reject with the exact stock text above; multiple known-key errors join in schema order; unknown fields are reported only when the known keys pass.
2. `undefined` options reject as a missing callback; `null` options reject; no case throws synchronously.
3. A rejected call registers nothing (no replay, no later delivery).
4. Registered filters are validated copies; mutating the page's arrays after the call does not change filtering.
5. null/undefined filters, valid options and an inherited-name key such as `constructor` are accepted as before.
6. `alloy("subscribeRulesetItems", options)` resolves `{ unsubscribe }` and delivers emissions; invalid options reject with the wrapper text; `evaluateRulesets` and other non-allowlisted commands are still refused.

**Retained differences and notes:**

- d1 (page callback throw isolation): boundary not yet determined; reported later. Untouched in this slice (no behavior change, no verdict).
- d5: the `collectEvent` resolved value stays the SR-03 `sendEvent`-result alias; no new gap and no new acceptance credit.
- d6: `minimalXdm: true` is an explicitly non-stock opt-in configuration, not a default-parity blocker.
- d2 (validator parity) is marked closed only at reconciliation, after the FIX lands.

**Tests.** Witness selectors:

- `AIRLOCK_REAL_CHROMIUM= npx vitest run test/adobe-071-16-subscribe-validator.test.js`
- `AIRLOCK_REAL_CHROMIUM= npx vitest run test/adobe-071-15-collect-event.test.js test/eds-boot-alloy.test.js`

## Reconciliation record (DONE after the reconciliation review PASSED at `253baa15`)

**Commits (local, unpublished):** `2b5fb803` (docs: C4/C5 publication receipts), `0b01bef4` (RED), `23a9964b` (FIX), `7259b175` (RED for the review blocker), `2b4ecc99` (FIX for the review blocker).

**Red/green counts (071-16 test file):** 12 red / 2 green at `0b01bef4`; 4 red / 14 green at `7259b175`; 18 / 18 green at `2b4ecc99`.

**Review blocker (fixed):** stock's element `string()` is null-safe, so `null`/`undefined` elements pass, and uniqueness compares string-coerced keys (`utils/isUnique.js`), so `[null,"null"]` and `[null,null]` are duplicates while `[1,"1"]` still fails on the number. Also fixed: each known key is read once and registration uses those values; null options reject with the `[alloy] ` prefix.

**Validation:** focused trio (071-16, 071-15, `eds-boot-alloy`) 203/203; SDK-free suite 3331 passed, 2 failed, 37 skipped, the only failures being the pre-existing `adobe-compat-report` x2 and `dom-chamber-host-prism`; eslint and `node build.mjs` clean; spec_lint clean. Reviews: the first Opus final-source review FAILED (one blocker, fixed above); the second-round re-review PASSED on `2b4ecc99` as a 40-input differential against stock; the reconciliation review PASSED at `253baa15`. Commits remain local and unpublished.

**Retained, named, non-blocking differences:**

- (i) null-options TypeError wording: the engine text differs: stock (V8) says `of 'object null'`, the port says `of 'options'`; the `[alloy] ` prefix, the type and the asynchronous rejection match.
- (ii) exotic inputs (a BigInt or circular element, throwing getters) reject with the raw error instead of the wrapped stock message; they are still asynchronous and register nothing.

**Closed / unchanged:** d2 validator parity closed here (ordinary correction, no new law); bridge route added with the ADR-0063 chamber allowlist unchanged. d1 boundary not yet determined; reported later. d5 stays the SR-03 alias (no new gap, no credit). d6 `minimalXdm: true` is explicitly non-stock opt-in configuration, not a default-parity blocker. 304 required / 0 accepted unchanged; DONE slices 071-11..15 and their reviews untouched.

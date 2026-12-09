---
status: IN_PROGRESS
frame_review: true
dependencies: [071-13, 071-14, 069-01, 064-20]
last_verified: 2026-12-10
---

## Slice 071-15 — SR-09 stock `Promise<{unsubscribe}>` return and `collectEvent` (C5)

**Goal:** `subscribeRulesetItems` returns `Promise<{ unsubscribe }>` as pinned Alloy 2.31.1 does, and the callback's second argument is stock's `collectEvent(type, propositions)`. The `collectEvent` rides the existing `handle.sendEvent`/`sendOne` path. It adds no capability, bridge message, consent or ordering boundary, and claims no acceptance credit: 304 required, 0 accepted, all holds kept.

**Evidence (pinned stock `a175b806`, read only, `packages/core/src`):** `components/RulesEngine/createSubscribeRulesetItems.js`, `utils/createSubscription.js` (the subscribe returns a promise of `{ unsubscribe }`; the callback gets `(result, collectEvent)`), `utils/createCollect.js` and `utils/event.js` (the `collectEvent` xdm, dedupe, metadata-only propositions), `core/injectExecuteCommand.js`. Coordinator frame: `c5-frame-r1-k1.md` (sha256 `850909e8…5c5de`), amended by the independent review below.

**Product delta (FIX, not in RED):**

- `adapters/eds/index.js` `subscribeRulesetItems`: returns a Promise. A missing or non-function callback rejects (no synchronous throw). Activation stays one microtask (add, then replay), then it resolves `{ unsubscribe }`. `unsubscribe` is idempotent and returns `undefined`. After dispose, or dispose before activation, it still resolves exactly `{ unsubscribe }` as a no-op.
- `callRulesetSubscriber` (the single call site) passes one per-handle `collectEvent` as the second argument on every path (live, replay, zero-survivor).
- `collectEvent(type, propositions = [])`: a non-array argument or a type outside display, interact, trigger, dismiss, suppressDisplay resolves `undefined`. Metadata is `{ id, scope, scopeDetails }`. The dedupe key is `${type}-${id}`, kept per call and per handle session; interact and dismiss are exempt from the session skip only. Empty metadata resolves `undefined`. Otherwise it calls `sendOne({ xdm: { eventType: "decisioning.proposition<Type>", _experience: { decisioning: { propositions: meta, propositionEventType: { [type]: 1 } } } }, documentUnloading: true })`. After dispose it resolves `{}` with no send.
- C-A, classification-only widening: `SuppressDisplay` joins the notification regex in both `adapters/eds/index.js` `isNotificationDescriptor` and `connectors/alloy/connector.js` `isPropositionNotification`. Without it the chamber would treat a suppressDisplay collect as a query (no `{ defaultPersonalizationEnabled: false, sendDisplayEvent: false }`, boot `decisionScopes`, a possible `__view__` fetch).

**Owned paths:** `adapters/eds/index.js`, `connectors/alloy/connector.js` (the regex only), tests, this slice, `spec.md`, board. NOT owned: `core/`, bridge, harness, b4 control (never run, never edited; its `__unsub` is assigned and never called), fixtures.

**Acceptance Criteria:**

1. The return is a Promise resolving exactly `{ unsubscribe }`; a bad callback rejects without a synchronous throw.
2. `unsubscribe` stops later delivery, is idempotent and returns `undefined`.
3. The replay callback runs before the promise resolves (A3 inverted); the replay arrives once and nothing arrives after unsubscribe (A4 inverted: unreachable before the replay under R1).
4. Dispose before activation, and a subscribe after dispose, still resolve exactly `{ unsubscribe }` and never call the subscriber.
5. The callback's second argument is the same `collectEvent` function on live, replay and zero-survivor calls.
6. `collectEvent` sends the exact xdm above with `documentUnloading: true`, only `{ id, scope, scopeDetails }` per proposition, and resolves `{ propositions: [], decisions: [] }`; its params carry no `viewCacheWarm`/`viewCacheCold`; it is not held behind an in-flight `applyResponse`.
7. Dedupe per call and per handle session (interact and dismiss resend); handles are isolated; after dispose it resolves `{}` with no send; invalid input resolves `undefined` with nothing enqueued.
8. A collect while consent is held waits like a push, and the ring drop path matches push.
9. A `decisioning.propositionSuppressDisplay` xdm gets the notification personalization options and no `decisionScopes` in the connector, and a page push of that type is renderless (no view-cache hint, not gated).
10. Unchanged: snapshot fan-out, throw isolation, filters, `onDecisions` exclusion.

**Tests.** Witness selectors:

- `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js -t "SR-09"`
- `AIRLOCK_REAL_CHROMIUM= npm test -- test/adobe-071-15-collect-event.test.js`
- `AIRLOCK_REAL_CHROMIUM= npm test -- test/alloy-connector.test.js -t "071-15"`

New: `test/adobe-071-15-collect-event.test.js` (R1 and K1 describes plus the SuppressDisplay page push), and one connector test. Existing pins changed in `test/eds-boot-alloy.test.js` (all red at base):

| Pin | Change | Why |
|---|---|---|
| "explicit empty filter arrays…" (071-14) | second arg `expect.any(Function)` | K1 arity |
| "zero survivors: …each get one empty callback" | same | K1 arity |
| "unsubscribe stops later delivery…" | `await subscribe`, use `{ unsubscribe }` | R1 |
| "live-set reentrancy…" | awaits each subscribe | R1 |
| Z1, Z2 | `toHaveLength(2)` | K1 arity |
| Z5 | `{ unsubscribe }` | R1 |
| A2 | length 2 | K1 arity |
| A3 | INVERTED: the replay runs before resolve | R1 |
| A4 | INVERTED: replay once, nothing after unsubscribe | R1; unreachable earlier |
| A7, A14, A17 (`EMPTY`) and E1-E3, E6 (`EMPTY`) | `expect.any(Function)` second arg | K1 arity |
| A12 | `{ unsubscribe }` | R1 |
| A13 | re-authored: a replay call re-arms after its own subscribe resolves, `n == 1` in the pass, `LIMIT` after settle, one active subscriber | R1 |
| A16 | `{ unsubscribe }`, awaited | R1 |
| A18b | resolves exactly `{ unsubscribe }` after dispose | R1 |
| A18a2 (new) | dispose before activation resolves exactly `{ unsubscribe }` | R1 |

A18a (dispose cancels a pending activation) stays as the guard. The expected red count is the coordinator's measurement.

**Retained differences:**

- d1: a throwing callback is still caught and diagnosed (stock lets it propagate).
- d2: validator parity (message text, error type).
- d3: async main-thread timing (one microtask activation).
- d4: the `decisions` wiring precondition (no ruleset delivery without it).
- d5: the resolved value of `collectEvent` (Airlock's `sendOne` result, not stock's exact object).
- d6: `minimalXdm: true` makes the connector's `toXdm` drop the collect xdm (covered by the existing 067-08 AC5 test, named here, not changed).

**Review amendments folded in (independent Opus review, NEEDS-CHANGES):** C-A (the two regexes and the two new tests), A4 inverted, A13 option (a), d6, the extra K1 tests, and the dispose-before-activation key assertion.

**Deviation log:**

- D1 (RED test error found at the green witness, d7d79ad4): the RED test at `adobe-071-15-collect-event.test.js` expected `collect("display", [{}])` to resolve `undefined`. Stock destructures `{ id, scope, scopeDetails }` from every element and keys with `[type, id].join("-")`, so `{}` sends one event with undefined metadata fields. Corrected test-only: `[{}]` sends; an explicit `null`/`undefined` element throws a TypeError synchronously and sends nothing, while a sparse-array hole is skipped (stock iterates with `forEach`); a primitive sends with undefined fields; ids `undefined`, `null` and `""` share one dedupe key while the string `"undefined"` does not. The product fix follows (drop the non-object skip, use the join key). This refines AC7 and the product delta's "`${type}-${id}`" wording.

- D2 (final-source review): A3's `expect` ran inside the subscriber, where the adapter's try/catch swallows it, so it could not fail. It now captures the value in the callback, asserts after `await`, and asserts no sink-threw diagnostic. A sparse-array hole divergence (`for...of` visits holes) is pinned by `collect("display", [, p])` sending exactly `p`.

**Stop conditions:** a fix needing a new capability, bridge message, consent or ordering boundary; any need to run the b4 control or a real SDK.

**Reconciliation (later):** review records, deviation log, and live-doc corrections (`gap-register.md` SR-09 rows, `remaining-frontier.md`, `status.md`, `function-value-contract-options.md`).

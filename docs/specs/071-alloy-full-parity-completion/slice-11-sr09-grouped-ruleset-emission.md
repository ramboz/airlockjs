---
status: IN_PROGRESS
frame_review: true
dependencies: [071-01, 064-20]
last_verified: 2026-12-09
claimed_by: alloy-sr09-characterization
---

## Slice 071-11 — SR-09 grouped ruleset emission

**Goal:** Deliver each chamber `subscribeRulesetItems` emission to every matching page subscriber as one callback whose `propositions` array holds all surviving propositions, as pinned Alloy 2.31.1 does. This changes only how the adapter fans an already-delivered data batch out. It adds no bridge, public API, argument, return shape or option, and claims no parity.

**Process record:** the red-only characterization commit `0ade5a49e43f90af415ce508899dc33bbcfcc099` (parent `0d06b9b5`) was made by the writer **before** this slice entry existed and before explicit coordinator authorization. That order is recorded as a process deviation, not relabelled or backdated. The coordinator independently witnessed the red afterward: R1-R4 failed, 7 pins passed, 111 skipped, production `adapters/eds/index.js` unchanged from base (receipt `sr09-red-witness-0ade5a49.log` in the coordinator session files).

**Evidence:**

- Frame: `sr09-characterization-frame-v2.md`, SHA256 `93745f047f93bfc41193c1a65fea7971e4f009b8220d0259bb27e451263b63eb` (writer session files). It supersedes v1 (`97d16598…b6a9`).
- Independent frame review 1 (`sr09-frame-review-1.md`, coordinator session files): law and placement accepted; its four blockers are encoded below.
- Pinned stock (`a175b806`, `packages/core/src`): `components/RulesEngine/createSubscribeRulesetItems.js:106-126` builds one `{propositions}` per subscriber from the whole emission (surfaces filter, per-item schema filter, drop empty-item propositions); `utils/createSubscription.js:55-62` calls each subscriber once per emission.
- Adapter today: `connectors/alloy/connector.js:377-380` sends one ruleset-only batch per emission; `core/wrapped-sdk-host.js:745` passes it unchanged; `adapters/eds/index.js` `deliver` (`:1555`) and `personalization.rulesetItems` (`:1968-1974`) split it into one call per proposition.
- Law: campaign manifest `:93` (existing-route correction; no new bridge, public contract or architecture), 064-20 M3 (ruleset items are delivered as data; it does not promise one call per proposition), `function-value-contract-options.md` Option B. The gated browser test `adobe-b4-personalization.test.js:1348-1371` checks flattened content, so grouping is compatible; it is not run.

**Design:** in `deliver`, before its first `await`, partition `channel === "ruleset-items"` entries (in order) from the rest and fan the ruleset contents out once through a batch-level `rulesetItems(propositions)`. The remaining decisions use the existing loop. A ruleset-only batch (the only real emission) stays synchronous within the invocation. In a synthetic mixed batch, ruleset delivery now precedes render awaits, whereas base followed array position. That change is disclosed and is not a parity claim. Per subscriber, build a new `{propositions: [...]}` envelope and array with shallow proposition copies and the filtered `items` array; item objects stay shared as at base. Filters, the one-argument call, the `sink-threw` diagnostic and live-`Set` iteration are unchanged.

**Owned paths:** `adapters/eds/index.js`; `test/eds-boot-alloy.test.js`; `docs/specs/071-alloy-full-parity-completion/function-value-contract-options.md` (correct the stale grouping line at `:47`; record the pinned reads as source facts, no acceptance); this slice file. Broad campaign reconciliation (`status.md`, `remaining-frontier.md`) is a later separate commit.

**Acceptance Criteria:**

1. One `deliver` of N ruleset entries gives each subscriber with surviving propositions exactly one call, with all survivors in input order (R1, R2: p1 and p3 on `s1`, p2 on `s2`, subscriber `surfaces:["s1"]` gets one call with p1 and p3).
2. Filter semantics are unchanged: an empty `surfaces` or `schemas` array means no filter; items are trimmed per proposition and a proposition with no surviving item is dropped; a subscriber with no survivor gets no call (R4 plus pins).
3. Each subscriber gets a distinct envelope, propositions array and proposition copies; mutating one does not change another's. Item objects stay shared.
4. A throwing subscriber yields one `sink-threw` diagnostic per emission and later subscribers still run (R3).
5. Live-`Set` reentrancy is unchanged: removing a later subscriber during fan-out prevents its whole emission, self-unsubscribe prevents later emissions, and a subscriber added during fan-out is visited.
6. No change to the return type, callback arity, `onDecisions` content (ruleset entries never reach it), view handling in a mixed batch, the chamber, the bridge, or the no-personalization silent no-op.
7. No parity or acceptance claim: 304 required, 0 accepted, unchanged. These remain recorded differences, outside this slice: explicit `[]` matches nothing in stock, stock's callback on zero survivors, replay on registration, `Promise<{unsubscribe}>`, the second `collectEvent` argument, snapshot iteration, throw isolation, and async timing.

**Tests:** red R1-R4 and the seven current-page-contract pins are already in `0ade5a49`. The fix must turn R1-R4 green without editing those assertions, unless a receipt records why.

- `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js -t "SR-09"`
- Companion: `AIRLOCK_REAL_CHROMIUM= npm test -- test/alloy-connector.test.js`
- Never run `test/adobe-b4-personalization.test.js`; never set `AIRLOCK_REAL_CHROMIUM=1`. No SDK, browser, download or live call.

**Gates:** coordinator formal frame prompt and review, then explicit fix authorization; fix commit with the same assertions green; independent final reviewer (not the author); coordinator validation (changed-file lint, `npm run build`, `git diff --check`, `workflow.py check-board .`; the `adr.py check-index` stale-index failure and the known measured-report failures are pre-existing and untouched); coordinator guarded fast-forward to `vendor-adobe`. Stop after three consecutive non-improving attempts on one issue, or on any need for a new bridge, API shape or architecture decision.

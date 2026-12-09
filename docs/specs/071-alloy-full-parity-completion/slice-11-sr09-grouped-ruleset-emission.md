---
status: DONE
frame_review: true
dependencies: [071-01, 064-20]
last_verified: 2026-12-09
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

### Deviation log

1. **Red before authorization.** The red-only commit `0ade5a49` was made before this slice existed and before explicit coordinator authorization. The coordinator witnessed the red afterward (R1-R4 failed, 7 pins passed, 111 skipped; production `index.js` unchanged; receipt `sr09-red-witness-0ade5a49.log`, SHA256 `f7ad5a2f…dd0b`). The slice (`07fecfff`) and the formal frame-critique pass followed. Approval was not backdated.
2. **Homogeneous real vs synthetic mixed ordering.** The configured chamber sends ruleset-only batches, so real emissions are homogeneous. A synthetic mixed batch (ruleset plus render entries) now delivers ruleset items before the render awaits. This is a disclosed test-only shape, not a parity claim.
3. **Shared nested items.** Each subscriber gets its own envelope, array and shallow proposition copies, but the item objects are shared by reference across subscribers. This is a retained aliasing gap (see the options note).
4. **Source guard removed.** The first fix (`64f36ae2`) added `&& d.content` when selecting ruleset entries. Review found it silently skipped malformed content that threw at base, which is unrelated permissive behavior. `7ba6a361` removed it, so malformed content fails as before. No catch or default was added.
5. **Retained differences (unchanged, outside this slice).** Explicit `[]` matches nothing in stock (adapter: no filter); stock calls the callback with zero survivors (adapter skips); replay on registration; `Promise<{unsubscribe}>` return shape; second `collectEvent` argument; snapshot-vs-live iteration; throw isolation (intentional); async timing.
6. **Evidence.** Fix source `7ba6a361`: coordinator validation 161/161 target and connector tests, unchanged red test hash `70c12ae1…4971`, offline lint, build, spec lint and board pass; `eds-boot-onetrust` 10/10. Independent compliance and craft passes recorded under `reviews/`. Known pre-existing failures (`adr.py check-index` stale index, measured-report failures) untouched. 304 required, 0 accepted, unchanged.

### Reconciliation sweep

- Updated: `adapters/eds/index.js` (`deliver` partition, grouped `rulesetItems`); `test/eds-boot-alloy.test.js` (red R1-R4 plus pins, `0ade5a49`); `function-value-contract-options.md` (grouping line, current line refs, remaining differences); `gap-register.md` (SR-09.1 dated update); `remaining-frontier.md`, `status.md`, `campaign-manifest.md` (receipt-linked reconciliation, next candidate, holds).
- Lifecycle and evidence artifacts updated: this slice file (status, deviation log, sweep), the parent `spec.md` slice list, the generated `docs/specs/README.md` board row, and `reviews/slice-11-{frame-critique,compliance,craft,reconciliation}.md`.
- Unchanged: chamber registration, the bridge, `rulesetSubscribers` registration and unsubscribe, one-argument callback, `[]` = no filter, throw isolation; 304 required and 0 accepted.
- Open: stock comparison; registration replay and explicit-empty screening (next); zero-survivor callback; `Promise<{unsubscribe}>`; `collectEvent` argument; shared nested item objects; async timing. No parity credit.

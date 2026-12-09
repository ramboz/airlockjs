---
status: DONE
frame_review: true
dependencies: [071-11, 064-20]
last_verified: 2026-12-09
---

## Slice 071-12 — SR-09 zero-survivor callback

**Goal:** When a chamber `subscribeRulesetItems` emission is delivered and a page subscriber's filters leave no surviving proposition, call that subscriber once with `{ propositions: [] }`, as pinned Alloy 2.31.1 does. This changes only the adapter's per-subscriber fan-out of an already-delivered data batch. It adds no bridge, public API, argument, return shape or option, and claims no parity.

**Admission:** campaign manifest `:94` (existing-route correction; pinned-source discrepancy, existing contract, owned paths, local check and stop conditions recorded before dispatch). The manifest admission row `shared-gap-sr09-zero-survivor` is part of this slice's pre-red docs commit. This is an ordinary correction within existing law, not an owner-policy decision.

**Prospective supersession of 071-11 (not a rewrite):** 071-11 AC2 (`slice-11-...md:29`) preserved "a subscriber with no survivor gets no call", and its AC7 and deviation 5 listed stock's zero-survivor callback as a retained difference outside that slice. That text described 071-11 only and stays unchanged, as does its closed record. 071-12 supersedes that one clause going forward: from this slice on, the adapter calls a zero-survivor subscriber once per delivered emission. Everything else in 071-11 AC2 (empty `surfaces`/`schemas` mean no filter, per-proposition item trimming, empty-item propositions dropped) stays in force.

**Evidence:**

- Pinned stock (`a175b806`, `packages/core/src`, read only): `components/RulesEngine/createSubscribeRulesetItems.js:106-127` returns a filtered `{ propositions }` envelope, including an empty one; `utils/createSubscription.js:18,55-75` has a default always-true emission condition and invokes each subscriber's callback once per emission. Negative citation: the complete 162-line pinned `createSubscribeRulesetItems.js` (custody checkout `ft1-intake/alloy-src`, HEAD `a175b806`, clean) builds `createSubscription` at `:104`, sets only the emission preprocessor at `:129`, registers and replays at `:131-137`, replaces the emission closure at `:142-153`, and never sets an emission condition, so the always-true default applies. No other Alloy version is evidence for this pin.
- Adapter at base `0d398cc7`: `adapters/eds/index.js:1978` (`if (!matched.length) continue;`) is the only thing that suppresses the empty envelope; `:1972` builds a fresh per-subscriber array; `:1979` isolates a throwing callback; `:1554` calls `rulesetItems` only for a non-empty ruleset batch; `connectors/alloy/connector.js:379` drops empty chamber emissions before they reach the adapter.
- Law: manifest `:94`; 064-20 M3 (ruleset items delivered as data; nothing says "skip"); ADR-0063. The only pin of the skip is the self-authored characterization test at `test/eds-boot-alloy.test.js:2130` ("not a stock-parity claim").
- Frame review 1 (`c1-frame-review-1.md`, coordinator session files): NEEDS-CHANGES; B1-B3 and M1-M3 are encoded below. Frame v2 supersedes frame v1 (`d91446ea…4f33`).

**Design:** in `personalization.rulesetItems`, remove the `if (!matched.length) continue;` line. Keep the try/catch and `sink-threw` diagnostic, the one-argument call, live-`Set` iteration, filters and the per-subscriber fresh envelope and array. Change nothing else.

**Owned paths:** `adapters/eds/index.js` (`rulesetItems` only); `test/eds-boot-alloy.test.js` (new zero-survivor describe, deliberate inversion of the pin at `:2130`); docs: this slice, `spec.md` slice list, generated board row, `function-value-contract-options.md` (`:47` zero-survivor line and retained list), `gap-register.md` dated SR-09.x entry, `status.md`, `remaining-frontier.md`, `campaign-manifest.md` (admission now, outcome later), `reviews/slice-12-*`. NOT owned: `connectors/`, `core/`, bridge, `adobe-b4-personalization.test.js` and every other independent control, tooling.

**Acceptance Criteria:**

1. A delivered emission leaves a subscriber with zero surviving propositions (surfaces miss, schemas miss, or both) -> its callback is called exactly once with a one-argument `{ propositions: [] }`.
2. Exactly one call per subscriber per delivered emission. In one emission a subscriber with survivors gets them once, in input order, while a zero-survivor subscriber gets one empty call; other subscribers are unaffected.
3. Survivor emissions are unchanged: R1-R4 and all current-page pins stay green with unchanged assertions. The only existing assertion edited is the zero-survivor pin at `:2130` (deliberate inversion, in the red commit).
4. Throw isolation is unchanged: a throwing zero-survivor subscriber yields one `sink-threw` diagnostic per emission, and later subscribers still run.
5. Unchanged: an empty `surfaces` or `schemas` array means no filter (C4 untouched); live-`Set` reentrancy; unsubscribe stops delivery; ruleset entries never reach `onDecisions`; the sync closure return; one-argument callback; the no-personalization silent no-op.
6. Each subscriber's empty `propositions` array is fresh (mutating one does not change another's).
7. Adapter-side guard, kept explicit: no ruleset call happens when the delivered batch has no ruleset entries (a `decisions: []` message, or a batch of only non-ruleset `__view__` entries). This tests the adapter guard at `index.js:1554`; it does not test the connector's empty-emission drop, which stays cited from `connector.js:379` only (C2).
8. No parity or acceptance claim: 304 required, 0 accepted. Still retained and outside this slice: empty producer emissions are not delivered (C2), registration replay (C3), explicit `[]` matches nothing in stock (C4), `Promise<{unsubscribe}>` and the second `collectEvent` argument (C5), shared nested item objects, snapshot-vs-live iteration, throw isolation, async timing. (Historical frame text: 071-13 later implemented snapshot fan-out, and nested item sharing is intentional and stock-retained; this AC is superseded prospectively, not rewritten.) The gated `adobe-b4-personalization` control stays unmodified and unrun; compatibility with its flattened-content assertion is reasoned, not run.

**Tests** (real configured adapter, fake worker, SDK-free; existing `prop`, `entry`, `emit`, `ids` helpers). Single witness selector for BOTH red and green, so the inverted pin is exercised:

- `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js -t "SR-09"`

New describe `SR-09 zero-survivor callback ...` (titles prefixed `Z`) plus the inverted pin. Expected outcomes at base with production unchanged (red commit), then at fix (same assertions):

| Test | AC | Red (base) | Fix |
|---|---|---|---|
| inverted pin: surfaces-miss and schemas-miss subscribers each get one `{propositions: []}` | 1 | FAIL | pass |
| Z1 surfaces miss: one call, one arg, empty array | 1 | FAIL | pass |
| Z2 schemas miss: one call, one arg, empty array | 1 | FAIL | pass |
| Z3 one emission of two propositions, subscriber hit gets survivors once, subscriber miss gets one `[]` | 2 | FAIL | pass |
| Z4 throwing zero-survivor subscriber: exactly one `sink-threw`, later subscriber still called | 4 | FAIL (diagnostic count 0 at base) | pass |
| Z5 positive-control unsubscribe: first miss emission calls once with `[]`, `off()`, second miss emission adds no call | 5 | FAIL (no first call at base) | pass |
| Z6 two zero-survivor subscribers get distinct empty arrays; mutation does not leak | 6 | FAIL | pass |
| Z7 adapter guard: a `decisions: []` message gives no call | 7 | pass | pass |
| Z8 adapter guard: a `__view__`-only batch gives no ruleset call | 7 | pass | pass |
| R1-R4, other current-page pins, `without personalization wiring` block | 3, 5 | pass | pass |

The expected red count is therefore 7 failing (inverted pin, Z1-Z6) and the rest passing; the receipt records the actual count.

Companion and final selectors: `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js test/alloy-connector.test.js` and `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-onetrust.test.js`. Never run `test/adobe-b4-personalization.test.js`; never set `AIRLOCK_REAL_CHROMIUM=1`. No SDK, browser, download or live call.

**Evidence invariants (checked by the coordinator):**

- Red is a test-only commit. `git diff <base>..<red> -- adapters/ connectors/ core/` is empty.
- Hash the whole `test/eds-boot-alloy.test.js` at red; `git diff <red>..<fix> -- test/` is empty.
- The product fix changes only `adapters/eds/index.js`, and only `rulesetItems`.
- The R1-R4 block bytes are identical at base, red and fix.

**Gates:** independent frame PASS and real Plan approval (done only for docs/frame); explicit coordinator red-only authorization; coordinator witnesses red; fix commit with identical assertions; independent compliance and craft reviewers (not the author) scoped to base `0d398cc7`; coordinator validation (changed-file `npm exec --offline --no -- eslint`, `npm run build`, spec lint, `git diff --check`, `workflow.py check-board .`; the `adr.py check-index` stale-index failure and two measured-report failures are pre-existing and untouched); reconciliation review; coordinator guarded fast-forward to `vendor-adobe`. Stop after three consecutive non-improving attempts on one issue, or on any need for a new bridge, API shape or architecture decision.

### Status at the stop frontier (docs-only, 2026-12-09)

*Historical snapshot at `106c86a4` and the `7b9b4310` stop. It is superseded by "Review outcome" below: the slice was REVIEWED at `6541248c` (now DONE), and the craft blocker described here is cleared.*

Fresh final compliance on `106c86a4` scoped to the published base `0d398cc7` returned PASS for this slice (`reviews/slice-12-compliance.md`, replaces the `c695c3d8` record in place; the earlier record stays in git history). Z1-Z6 now run through 071-13's deferred replay rather than live fan-out; Z7 and Z8 are guard pins. 071-13 supersedes going forward the live-`Set` text in AC5 and AC8, AC8's empty-emission and replay lines (C2, C3), and AC7's statement about `connector.js:379`. The first red `1b547b01` failed for a fixture-wiring reason; `abf942f3` is the corrected red and `c695c3d8` the fix. The craft NEEDS-CHANGES at `c695c3d8` (`reviews/slice-12-craft.md`) is not cleared. Not reviewed, not reconciled, not done. 304 required, 0 accepted.

**Blocked:** no longer. The craft blocker (live-`Set` re-subscribe spin) is resolved by 071-13 and cleared by the combined craft PASS at `6541248c`. It still publishes only together with 071-13; see its "Repair outcome and review" section.

### Deviation log

Real deviations from this slice's frame, recorded as they happened (reviewed 2026-12-09):

- First red `1b547b01` failed for a fixture-wiring reason (test wiring), not the product behavior; corrected by red `abf942f3`. The fix `c695c3d8` then passed compliance.
- Craft at `c695c3d8` found the live-`Set` re-subscribe spin that a zero-survivor callback exposes (a callback that re-subscribes inside fan-out is visited again). Route (b): no standalone C1 publication; 071-13 snapshots fan-out and defers activation. 071-12 is therefore coupled to 071-13 and publishes only with it.
- AC5/AC8 live-`Set` text, AC8's "empty producer emissions are not delivered (C2)" and "registration replay (C3)" lines, and AC7's statement that `connector.js:379` only drops empty emissions are superseded prospectively by 071-13 (text left as written, not rewritten).
- Z1-Z6 now run through 071-13's deferred replay at the final source, not live fan-out; live zero-survivor fan-out is covered by A7, A8b and A13 (compliance medium note).
- Product code touched beyond this slice's own paths by the combined work: `connectors/alloy/connector.js` (071-13 only). 071-12's own product change stays in `adapters/eds/index.js` `rulesetItems`.

### Reconciliation sweep

Completed as preparation on 2026-12-09, for the fresh reconciliation review. The shared sweep is in 071-13; this is the 071-12 view.

| Surface | Disposition |
|---|---|
| Slice ACs and tests | Updated: Z1-Z8 in place; R1-R4 and the C1 Z describe are byte-identical at `c695c3d8` and `6541248c` (coordinator custody artifact `c2-c3-final-custody-6541248c.md`). |
| Delivery docs (manifest rows, status, frontier) | Updated: REVIEWED at `6541248c`, reconciliation and publication pending at sweep time; reconciliation later passed at `6033f982` and the slice is DONE. |
| Options note (`function-value-contract-options.md`) | Updated: SR-09 zero-survivor, empty producer emission and replay differences marked superseded by 071-12/13. Explicit `[]` filters (C4) stay held. |
| Campaign gap register (`docs/delivery/gap-register.md`) | Updated: SR-09.1 and SR-09.4 carry dated source-fact notes (zero-survivor call, empty marker, replay), no acceptance credit, 304 / 0 unchanged. An earlier sweep named `slice-01-gap-register.md`, which holds no SR-09 row; that was the wrong file (reconciliation finding at `4f0bd608`). |
| Inbox, refinement-todo, architecture, conventions, glossary, learnings | No-op: no new term, convention, ADR or deferred decision arose. No new policy. |
| Closed 071-11 record | Untouched; its AC2 clause is superseded prospectively here. |
| Coverage / memory-sync helpers | Run: no new learnings or terms to record. |
| Deferred | C4 explicit `[]` filters, C5 public API shape (held), 304 required / 0 accepted, the b4 control neither changed nor run, live and stock comparison. |

### Docs reconciliation corrections (2026-12-09)

Both docs reconciliation passes failed and stay on record in `reviews/slice-12-reconciliation.md` and `reviews/slice-13-reconciliation.md`: `4f0bd608` (NEEDS-CHANGES), then the one authorized recheck at `bfa708f6` (NEEDS-CHANGES), stopped at `430c4f7c`. The owner then approved one more documentation-only correction by a fresh writer and one independent recheck (summary sha256 `a47a2ab3448535a97a710e7d33985cac47e6e42ad661caed3b5ae9f8435e300e`, a faithful summary, not a native event export, not a reset). That correction fixes the `bfa708f6` findings: `status.md:70` no longer counts explicit `[]` semantics (C4) as implemented (only truly empty producer emissions are); the manifest no longer lists shared item objects as held; the options note no longer calls stock-retained sharing a remaining difference; the SR-09.1 status cell in `docs/delivery/gap-register.md` is back to its single original text; the 071-13 heading-date correction is disclosed in its deviation log. Product and test bytes are unchanged from `6541248c`. That one recheck passed for both slices at `6033f982` (2026-12-09; envelope recorded in the reconciliation reviews above the failed ones), and both slices moved to RECONCILED and then DONE. C4, C5 and 304 required / 0 accepted unchanged.

## Review outcome (2026-12-09)

Fresh independent compliance PASS and combined craft PASS (both slices, one source, scoped to the published base `0d398cc7`) at `6541248c`; the craft reviewer explicitly confirmed the C1 live-`Set` runaway is resolved. Full envelopes, with the earlier records carried verbatim, are in `reviews/slice-12-compliance.md` and `reviews/slice-12-craft.md`. `c695c3d8` was never published alone. Z1-Z6 now run through 071-13's deferred replay rather than live fan-out; live zero-survivor fan-out is witnessed through A7, A8b and A13 (compliance medium note, recorded for reconciliation, not a blocker). 071-13's supersession of AC5/AC8 live-`Set` text, AC8's C2 and C3 lines and AC7's `connector.js:379` statement carries into the combined reconciliation. The 071-12 owner-review answer remains unrecorded and is not inferred (owner review not applicable to this slice per the helper). Reviewed here; reconciled and DONE after the docs closeout PASS at `6033f982`. See 071-13 "Repair outcome and review" for the outcome, nits, limits and the accounting addendum.

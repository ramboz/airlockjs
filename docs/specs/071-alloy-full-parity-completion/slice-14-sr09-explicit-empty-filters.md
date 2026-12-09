---
status: REVIEWED
frame_review: true
dependencies: [071-13, 064-20]
last_verified: 2026-12-09
claimed_by: c4-explicit-empty-filter
---

## Slice 071-14 — SR-09 explicit-empty subscription filters (C4)

**Goal:** An explicit empty `schemas` or `surfaces` array (or both) on `subscribeRulesetItems` matches nothing, as pinned Alloy 2.31.1 does. A subscriber with such a filter is still called once per delivered emission (and once on registration replay) with `{ propositions: [] }`. Omitted filters and non-empty filters behave as today. This is an adapter-only change to filter normalization and matching. It adds no bridge, public API, return shape or `collectEvent` change (C5 stays held) and claims no parity.

**Admission:** the owner approval for the empty-filter control edit (sha256 `4f3edde7a4248c44191867badcbacf8d5bacdc15dad746d322001dcafb1c14a9`). It resolves the hold on editing the one gated b4 expectation that pinned the old match-everything result. It is not a no-filter policy. The earlier C4 classification "a contract decision" was wrong: the actual basis was b4 control-edit authority.

**Prospective supersession (not a rewrite):** 071-11 AC2, 071-12 AC5 and 071-13 AC10 kept "empty `surfaces`/`schemas` mean no filter (C4 untouched)". That text described those slices only and stays unchanged. From this slice on, an explicit empty array matches nothing.

**Evidence (pinned stock `a175b806`, read only, `packages/core/src`):**

- `components/RulesEngine/createSubscribeRulesetItems.js`: `run` maps `surfaces instanceof Array ? surfaces : undefined` (same for schemas); `emissionPreprocessor` keeps a proposition only when `surfacesFilter ? surfacesFilter.includes(scope) : true` and trims items with `schemasFilter ? … : true`, then drops empty-item propositions. `[]` is truthy, so it filters everything out.
- `utils/createSubscription.js`: the emission condition is always true, so the callback still runs once per emission with the empty list.
- Airlock base `c1620789`: `adapters/eds/index.js:2520` coerces any non-array to `[]`; `:1955-1956` treats length 0 as no filter inside `callRulesetSubscriber`, the single path shared by live fan-out (`rulesetItems`) and registration replay.

**Design:** keep `surfaces`/`schemas` as the array when given and `null` otherwise; match with the retaining predicate `!sub.schemas || sub.schemas.includes(item.schema)` (same for surfaces and scope). Change nothing else.

**Owned paths:** `adapters/eds/index.js` (`subscribeRulesetItems` normalization, `callRulesetSubscriber`); `test/eds-boot-alloy.test.js` (new describe, one inverted pin); `test/adobe-b4-personalization.test.js` (the one expectation below, never run); docs: this slice, `spec.md`, board. NOT owned: `connectors/`, `core/`, bridge, harness, fixtures, runner, every other control.

**Acceptance Criteria:**

1. Explicit `schemas: []` (surfaces omitted) -> one call per delivered emission, one argument, `{ propositions: [] }`.
2. Explicit `surfaces: []` (schemas omitted) -> same.
3. Both `[]` -> same.
4. Omitted or `undefined` filters keep no-filter behavior.
5. Non-empty filters are unchanged (positive control).
6. Registration replay applies the same rule: a later subscriber with an explicit empty array gets one `{ propositions: [] }`.
7. Unchanged: fresh per-subscriber arrays, throw isolation, snapshot fan-out, dispose, `onDecisions` exclusion, sync closure return, one-argument callback. No parity or acceptance claim: 304 required, 0 accepted.
8. The b4 control changes only the expectation below; its input, wiring and title are untouched, and it is never run (RED-BY-INSPECTION).

**Tests** (real configured adapter, fake worker, SDK-free, `onDecisions` wired so delivery is reached). Witness selector for red and green:

- `AIRLOCK_REAL_CHROMIUM= npm test -- test/eds-boot-alloy.test.js -t "SR-09"`

E1-E3 activate the subscription first (flush, assert not called) and then emit, so they test live delivery and not replay. E6 keeps replay.

| Test | AC | Red (base, production == `c1620789`) | Fix |
|---|---|---|---|
| E1 explicit `schemas: []`, live | 1 | FAIL (gets p1) | pass |
| E2 explicit `surfaces: []`, live | 2 | FAIL | pass |
| E3 both `[]`, live | 3 | FAIL | pass |
| E4 omitted and `undefined` filters | 4 | pass (guard) | pass |
| E5 non-empty filters positive control | 5 | pass (guard) | pass |
| E6 replay with explicit `[]` (surfaces, then schemas) | 6 | FAIL | pass |
| inverted pin "explicit empty filter arrays match nothing…" (was "current page contract: empty filter arrays mean no filter…") | 3 | FAIL | pass |

Expected at red: 48 existing SR-09 tests in the file (the pin edited in place) plus 6 new = 54; 5 fail, 49 pass. Expected at fix: 54 of 54.

**Inverted existing pin:** `test/eds-boot-alloy.test.js` "current page contract: empty filter arrays mean no filter and the callback receives one argument" is the adapter's own characterization of the superseded behavior (precedent: 071-12 AC3). It now expects `cb.mock.calls` to equal `[[{ propositions: [] }]]`. Coordinator ratified.

**b4 expectation (RED-BY-INSPECTION; never run, gated browser test).** File `test/adobe-b4-personalization.test.js`, "M3 and row 11/12" test "subscribeRulesetItems delivers evaluated items to the main-thread callback as data"; the call at `:1355` with `surfaces: [], schemas: []` is untouched.

Old (`:1364-1366`):

```
      // The callback got DATA only (a function never crossed the airlock) and exactly the event-time rule.
      expect(contents(run.got)).toEqual([{ fired: "event" }]);
      expect(run.got[0].propositions[0].scope).toBe(SURFACE);
```

New (`:1364-1366`):

```
      // 071-14: explicit empty `surfaces`/`schemas` arrays match nothing (pinned stock), so the callback gets only empty propositions.
      expect(contents(run.got)).toEqual([]);
      expect(run.got[0].propositions).toEqual([]);
```

`run.got[0]` stays required, so the assertion still fails if the callback is never called. File sha256 before `59d2a67a5105ab7462d048b14891da89597cf928d6b82724e2440df3d6e32e76`, after (red commit) `465f8f0ab4861d0576deadad860d3dd35763d4d5c51edcadd1f31b431fe2d731`. `test/eds-boot-alloy.test.js` before `63053061b4bf4b0ed6cb2356808dc31ee90e0aacdb813e5f2466f9d2f75592e8`, after `648f5de22160f140b80a24ef5eead487d8f1803b938a84cf5989a0e64d982274`. `adapters/eds/index.js` before and at red: `96ccf67bcb7926fb45276bd9802cfa26fe39924e0e49f28ceab61abff7d39317`.

**Stop conditions:** a fix needing `connectors/`, bridge, return-shape or `collectEvent` change; any need to run the b4 control; a non-empty-filter behavior change.

**Reconciliation (later):** deviation log, sweep, and live-doc corrections (`remaining-frontier.md` stale rows and the C4 row, `gap-register.md` SR-09.3, `function-value-contract-options.md`, `status.md`, `campaign-manifest.md` C4 mentions only).

## Outcome and reviews (2026-12-09)

**Commits.** Red `ad35bbc7` (tests, slice record, `spec.md` bullet, board row; `adapters/` byte-identical to `c1620789`). Fix `2b4f6b05` (`adapters/eds/index.js` only: `Array.isArray(x) ? x : null` at normalization and the retaining predicate in `callRulesetSubscriber`). Tests were not edited between red and fix.

**Witnessed by the coordinator.** Red at `ad35bbc7`: SR-09 5 failed / 49 passed (the inverted pin, E1, E2, E3, E6, for the right reason); focused trio 5 failed / 215 passed of 220. Green at `2b4f6b05`: SR-09 54/54, focused trio 220/220, eslint clean, build ok. The b4 expectation is RED-BY-INSPECTION only and was never run.

**Independent final-source review at `2b4f6b05`** (claude-opus-5.5, read-only; all reads UNINDEXED, impact analysis UNKNOWN; envelopes in `reviews/slice-14-compliance.md` and `reviews/slice-14-craft.md`): Compliance PASS, Craft PASS. One non-blocking finding, a stale comment at `test/eds-boot-alloy.test.js:2137`, was fixed in the reconciliation commit (comment only).

### Deviation log

- Frame correction (coordinator, ratified): the SDK-free pin at `test/eds-boot-alloy.test.js` "explicit empty filter arrays match nothing…" is inverted in place. It is the adapter's own characterization (071-12 AC3 precedent), not the b4 control.
- b4 non-vacuous form: the edit is exactly the two expectation lines and the comment at `:1364-1366`; the input at `:1355`, wiring and title are untouched, and `run.got[0]` stays required.
- E1-E3 correction: they wait for subscription activation before emitting, so they test live delivery and not replay. E6 keeps registration replay. E4/E5 stay as guards.
- Fix form: the retaining predicate `!sub.x || sub.x.includes(...)`; the rejection form is not used inside `.filter()`.
- Comment fix: the stale "Green at base…" line above the inverted pin was removed (comment line only; no assertion or code change).
- Prospective supersession only: the 071-11 AC2, 071-12 AC5 and 071-13 AC10 records are unchanged.

### Reconciliation sweep

- Live docs corrected: `remaining-frontier.md` (publication row, C4 row and its wrong "contract decision" basis, the SR-09 open-differences list, the closing publication sentence), `gap-register.md` SR-09.3 plus a changelog line, `function-value-contract-options.md`, `status.md`, `campaign-manifest.md`.
- Not edited: the 071-11, 071-12 and 071-13 slice records and reviews.
- Parity claim: none. 304 required, 0 accepted. C5 stays held. No bridge, public return-shape or `collectEvent` change.

### Reconciliation history

- Attempt 1 at `91d387bc`: independent reconciliation review returned NEEDS-CHANGES with two findings. (1) `function-value-contract-options.md:48` (Filtering bullet) still said the adapter treats empty arrays as no filter, although the sweep above claimed it was corrected. (2) `status.md:40` still listed explicit `[]` under remaining contract decisions. Both were real misses in the sweep; this record is kept, not erased.
- Correction after attempt 1 (docs only): the Filtering bullet got a dated 071-14 source-fact update (matches nothing since `2b4f6b05`; no acceptance; pending publication), and the trailing `status.md:40` sentence now lists only function values. The sweep line above is read together with this history. A fresh recheck follows.
- Attempt 2 at `426361d6`: recheck found both attempt-1 findings fixed but returned NEEDS-CHANGES on one new finding. `campaign-manifest.md:61` is the NET-01 C7 continuation boundary, where "C4" is the NET-01 SCRIPT/IFRAME over-report item (064 slice-18; gap-register NET-01), a different namespace from SR-09 C4. `91d387bc` wrongly rewrote it. The original wording is restored exactly (SR-09 C4 is covered at `campaign-manifest.md:102`).
- Correction after attempt 2 (docs only): restored `campaign-manifest.md:61`; audited every `C4`/`C5` hunk in `c1620789..HEAD`. All remaining edits are in SR-09 context (`remaining-frontier.md` C4 row and open-differences list, `status.md` rows 40, 70 and 72, `function-value-contract-options.md`, `campaign-manifest.md:102`), so no other collision exists. A fresh recheck follows.

# Acceptance map (071-55)

> Accepted on head evidence: 0 of 304 (SR 206, E 66, S 32); release closeout blockers 3 and 4 remain open.
> Baseline head 86ea0f577879f8e31e9cb1dd161da30cb49955cc (071-55); recounted by the 071-56 branch, same result. Rule and checks: [slice 071-55](../specs/071-alloy-full-parity-completion/slice-55-acceptance-count.md).
> Independent per-ID review: [acceptance-review-071-55.md](acceptance-review-071-55.md) and [acceptance-review-071-56.md](acceptance-review-071-56.md).
> Rule change (071-56): offline headless-Chromium replays of recorded fixtures count when executed and passed under the network guard; see [slice 071-56](../specs/071-alloy-full-parity-completion/slice-56-offline-replay-acceptance.md) and [the decision record](../decisions/owner-decision-offline-chromium.md) (sha256 0f2de15b9f4822c3627ecdbd90f993ad97b39de5a59294e3d83b185f9350888f).

Accepted on head evidence: 0 of 304
Open: 304 of 304

This is a qualified measure, not release acceptance. Closeout blockers 3 and 4
(`docs/releases/adobe-compatibility-closeout.md:181-187`) are not redefined or resolved here.
Compared-clean and differential results are not acceptance. Accepted rows: **0**. The 071-56 offline replays executed, but no row has an executed passed replay that asserts that row's behavior.

## Why zero
Zero rows are accepted because no row has an executed, passed, row-bound, fixture-only offline replay assertion under current evidence. The 071-55 gate reason (replays skipped by default) was lifted by the owner decision, and 071-56 built the network guard and ran the replays. In that run some fixture-only replays did pass and assert real behavior: the four s4 replays at `test/adobe-b3-commands.test.js:100-107` (decisionScopes `[SCOPE, "__view__"]`, SR-41.2) and the getLibraryInfo version check at `:82` (SR-14.1). They stay open: the tests carry no R56-6 row binding (row ID beside the anchor), and the run's evidence was superseded and deleted (guard, classifier and product hashes changed after it), so no current executed evidence exists. SR-13 was reviewed and reversed (its test checks a UUID format only). Other passes are hermetic fake-DOM tests or sit in SYNTHETIC-body tests the guard rejects. A row can be accepted only after a fresh run records new evidence and the test binds the row. Differential or compared-clean results are never acceptance.
Zero rows are accepted because no row has an executed, passed, row-bound, fixture-only offline replay assertion. The 071-55 gate reason (replays skipped by default) was lifted by the owner decision, and 071-56 built the network guard and ran the replays. The result: the only fixture-only passing tests either assert other behavior (the one candidate, SR-13, was reviewed and reversed: its test checks a UUID format, not that the id is usable as an `eventMergeId`), are hermetic fake-DOM tests rather than replays, or sit in SYNTHETIC-body tests the guard rejects. The evidence file of that run was superseded (the guard, classifier and product hashes changed after it) and was deleted; a row can be accepted only after a fresh run records new evidence. Differential or compared-clean results are never acceptance.

Categories (closed set for open rows): live-only, media, push, conversation, streaming, no-evidence, partial,
unanchored (retired by 071-56: no row is left in it), residual, plus the 071-56 categories differential (differential-owned, compared-clean is not acceptance), synthetic (only SYNTHETIC or non-fixture-body tests) and no-replay-assertion (cited, but no executed passed offline replay asserts the row).
Reviewed keyword false positives (not family rows): E-05, E-06.1, E-06.2, E-39, S-12.4, SR-03.2, SR-06, SR-25.3, SR-25.7.

| ID | Disposition | Category | Slice | Test file | Test name | Review commit | Anchor / reason |
|---|---|---|---|---|---|---|---|
| SR-01 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-02.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-02.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-03.1 | open | synthetic | - | - | - | - | Only asserted by the 069-01 chromium tests, which serve SYNTHETIC bodies; the offline guard fails them (synthetic fulfils) and they cannot accept a row. |
| SR-03.2 | open | synthetic | - | - | - | - | Only asserted by the 069-01 chromium tests, which serve SYNTHETIC bodies; the offline guard fails them (synthetic fulfils) and they cannot accept a row. |
| SR-03.3 | open | synthetic | - | - | - | - | Only asserted by the 069-01 chromium tests, which serve SYNTHETIC bodies; the offline guard fails them (synthetic fulfils) and they cannot accept a row. |
| SR-03.4 | open | synthetic | - | - | - | - | Only asserted by the 069-01 chromium tests, which serve SYNTHETIC bodies; the offline guard fails them (synthetic fulfils) and they cannot accept a row. |
| SR-04.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-04.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-04.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-04.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-04.5 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-05.1 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.2 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.3 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.4 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.5 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.6 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.7 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.8 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.9 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.10 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.11 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.12 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.13 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.14 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.15 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.16 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: hermetic b4 test "two click items of one proposition matching the same element report it once" (fake DOM, not a replay) and the SYNTHETIC "AC2 click collection" describe (b4 :486). Neither is a fixture-only replay asserting this row. |
| SR-05.17 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.18 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.19 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.20 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.21 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: hermetic b4 test "refuses customCode and non-http redirects" (asserts refusal, a different behavior, on a fake DOM) and the SYNTHETIC AC1 rendering describe (b4 :364). No fixture replay asserts the BODY > *:eq(0) retarget. |
| SR-05.22 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.23 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.24 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-05.25 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: hermetic b4 test "two click items of one proposition matching the same element report it once" (fake DOM, not a replay) and the SYNTHETIC "AC2 click collection" describe (b4 :486). Neither is a fixture-only replay asserting this row. |
| SR-05.26 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: hermetic b4 tests "prehides BODY, sends the display, then replaces, exactly once" and "a navigation that throws shows BODY again" (064-24, logged fake navigation; prehide of the redirect BODY, not an item prehidingSelector, and not a fixture replay). No replay asserts item prehidingSelector. |
| SR-05.27 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: test/adobe-b4-personalization.test.js "AC1 rendering vs pinned stock Alloy 2.31.1 (SYNTHETIC responses, no capture)" (describe at :364): serves SYNTHETIC propositions, so it cannot accept a row, and its tests did not pass in the superseded run; the hermetic "064-20 the renderer" tests (b4 :69) run a fake DOM, not a fixture replay. Neither asserts this DOM action on a recorded capture. |
| SR-06 | open | differential | - | - | - | - | Differential-owned (CMD-04): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: 069-01 "AC1: the recorded S10 interact answer resolves identically in both arms" (passed, but the answer carries no propositions or decisions, so applyResponse handle processing is not asserted) and "AC3: a throwing hook drops the event" (hook behavior). Neither asserts applyResponse. |
| SR-07 | open | differential | - | - | - | - | Differential-owned (CMD-10): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "064-28 delivery tracking (hermetic)" tests (fake delivery, not a replay) and the SYNTHETIC "064-28 applyResponse warms the host view cache" describe (b4 :711). No fixture replay asserts applyPropositions rendering. |
| SR-08.1 | open | differential | - | - | - | - | Differential-owned (CMD-11): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 SYNTHETIC "M3 and row 11/12: ruleset items as data" describe (b4 :1348, SYNTHETIC ruleset answer, failed or skipped) and 069-01 AC1 (empty answer, no rules evaluated). No fixture replay asserts the local evaluation result, renderDecisions or decisionContext merge. |
| SR-08.2 | open | differential | - | - | - | - | Differential-owned (CMD-11): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 SYNTHETIC "M3 and row 11/12: ruleset items as data" describe (b4 :1348, SYNTHETIC ruleset answer, failed or skipped) and 069-01 AC1 (empty answer, no rules evaluated). No fixture replay asserts the local evaluation result, renderDecisions or decisionContext merge. |
| SR-08.3 | open | differential | - | - | - | - | Differential-owned (CMD-11): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 SYNTHETIC "M3 and row 11/12: ruleset items as data" describe (b4 :1348, SYNTHETIC ruleset answer, failed or skipped) and 069-01 AC1 (empty answer, no rules evaluated). No fixture replay asserts the local evaluation result, renderDecisions or decisionContext merge. |
| SR-09.1 | open | differential | - | - | - | - | Differential-owned (CMD-12): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "settled waits for every tracked delivery" hermetic tests and b5 "sendEvent maps to push ... onBeforeEventSend" (hermetic adapter). None subscribes to propositions on a replayed capture; no executed offline replay asserts this row. |
| SR-09.2 | open | differential | - | - | - | - | Differential-owned (CMD-12): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "settled waits for every tracked delivery" hermetic tests and b5 "sendEvent maps to push ... onBeforeEventSend" (hermetic adapter). None subscribes to propositions on a replayed capture; no executed offline replay asserts this row. |
| SR-09.3 | open | differential | - | - | - | - | Differential-owned (CMD-12): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "settled waits for every tracked delivery" hermetic tests and b5 "sendEvent maps to push ... onBeforeEventSend" (hermetic adapter). None subscribes to propositions on a replayed capture; no executed offline replay asserts this row. |
| SR-09.4 | open | differential | - | - | - | - | Differential-owned (CMD-12): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "settled waits for every tracked delivery" hermetic tests and b5 "sendEvent maps to push ... onBeforeEventSend" (hermetic adapter). None subscribes to propositions on a replayed capture; no executed offline replay asserts this row. |
| SR-09.5 | open | differential | - | - | - | - | Differential-owned (CMD-12): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "settled waits for every tracked delivery" hermetic tests and b5 "sendEvent maps to push ... onBeforeEventSend" (hermetic adapter). None subscribes to propositions on a replayed capture; no executed offline replay asserts this row. |
| SR-09.6 | open | differential | - | - | - | - | Differential-owned (CMD-12): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "settled waits for every tracked delivery" hermetic tests and b5 "sendEvent maps to push ... onBeforeEventSend" (hermetic adapter). None subscribes to propositions on a replayed capture; no executed offline replay asserts this row. |
| SR-10.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-10.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-10.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-11.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-11.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-11.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-12.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-12.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-12.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-12.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-12.5 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-12.6 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-13 | open | no-replay-assertion | - | - | - | - | createEventMergeId usability as an eventMergeId is not asserted: test/adobe-b3-commands.test.js only checks a UUID format (line 80) and its event uses the hardcoded id "airlock064-merge-1" (line 69); the version assertion at line 82 belongs to SR-14.1. |
| SR-14.1 | open | asserted-in-superseded-evidence | - | - | - | - | Asserted in superseded evidence: test/adobe-b3-commands.test.js:82 checks getLibraryInfo version "2.31.1" in a fixture-only replay that passed, but the test has no R56-6 row binding and no current executed evidence exists. Not separately reviewed (outside the 84). |
| SR-14.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-14.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-14.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-15 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-15.1 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-15.2 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.1 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.2 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.3 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.4 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.5 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.6 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.7 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.8 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.9 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.10 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.11 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.12 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.13 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.14 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.15 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.16 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.17 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.18 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.19 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.20 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.21 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.22 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.23 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.24 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.25 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-16.26 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.1 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.2 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.3 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.4 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.5 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.6 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.7 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.8 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.9 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.10 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.11 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.12 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.13 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.14 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.15 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.16 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.17 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.18 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.19 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.20 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.21 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.22 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.23 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.24 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.25 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.26 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.27 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-17.28 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-18 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-19.1 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-19.2 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-19.3 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-20 | open | streaming | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-21.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-21.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-21.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-21.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-22.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-22.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-22.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-23.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-23.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-23.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-23.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-24.1 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-24.2 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-25.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-25.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-25.3 | open | no-replay-assertion | - | - | - | - | no test or slice cites this ID by name; no replay asserts it. |
| SR-25.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-25.5 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-25.6 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-25.7 | open | no-replay-assertion | - | - | - | - | only the outcome crosswalk cites it; no replay test asserts it. |
| SR-26.1 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "clickCollectionEnabled:false collects no link clicks" (:504). It passed in the superseded run but sits inside the SYNTHETIC "AC2 click collection" describe and serves SYNTHETIC bodies (the evidence also mis-classified its empty body as fixture), and it asserts only the off half. Cannot accept. |
| SR-26.2 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC "AC2 click collection and notifications" describe (b4 :486, SYNTHETIC page, no capture); its tests did not pass under the guard. No fixture replay asserts this option or classification. |
| SR-26.3 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC "AC2 click collection and notifications" describe (b4 :486, SYNTHETIC page, no capture); its tests did not pass under the guard. No fixture replay asserts this option or classification. |
| SR-26.4 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC "AC2 click collection and notifications" describe (b4 :486, SYNTHETIC page, no capture); its tests did not pass under the guard. No fixture replay asserts this option or classification. |
| SR-26.5 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC "AC2 click collection and notifications" describe (b4 :486, SYNTHETIC page, no capture); its tests did not pass under the guard. No fixture replay asserts this option or classification. |
| SR-26.6 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC "AC2 click collection and notifications" describe (b4 :486, SYNTHETIC page, no capture); its tests did not pass under the guard. No fixture replay asserts this option or classification. |
| SR-26.7 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC "AC2 click collection and notifications" describe (b4 :486, SYNTHETIC page, no capture); its tests did not pass under the guard. No fixture replay asserts this option or classification. |
| SR-26.8 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC "AC2 click collection and notifications" describe (b4 :486, SYNTHETIC page, no capture); its tests did not pass under the guard. No fixture replay asserts this option or classification. |
| SR-27.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-27.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-28.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-28.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-28.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-28.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-29.1 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: b4 "prehides BODY, sends the display, then replaces" (hermetic; the redirect prehide, not the prehidingStyle option) and the SYNTHETIC AC1 rendering describe. No replay asserts prehidingStyle. |
| SR-29.2 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: none cites targetMigrationEnabled in an executed offline replay; the b4 and b5 passed tests do not assert Target migration handling. |
| SR-29.3 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC "AC2 click collection" describe (b4 :486; propositionInteract merge per provider). SYNTHETIC bodies, not passed under the guard; no fixture replay asserts autoCollectPropositionInteractions. |
| SR-29.4 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC "AC2 click collection" describe (b4 :486; propositionInteract merge per provider). SYNTHETIC bodies, not passed under the guard; no fixture replay asserts autoCollectPropositionInteractions. |
| SR-29.5 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC "AC2 click collection" describe (b4 :486; propositionInteract merge per provider). SYNTHETIC bodies, not passed under the guard; no fixture replay asserts autoCollectPropositionInteractions. |
| SR-29.6 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC "AC2 click collection" describe (b4 :486; propositionInteract merge per provider). SYNTHETIC bodies, not passed under the guard; no fixture replay asserts autoCollectPropositionInteractions. |
| SR-29.7 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC "AC2 click collection" describe (b4 :486; propositionInteract merge per provider). SYNTHETIC bodies, not passed under the guard; no fixture replay asserts autoCollectPropositionInteractions. |
| SR-30.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-30.2 | open | no-replay-assertion | - | - | - | - | cited by test/stock-context.test.js, a non-Chromium unit test of the stock context; no executed offline replay asserts it. |
| SR-30.3 | open | no-replay-assertion | - | - | - | - | cited by test/stock-context.test.js, a non-Chromium unit test; no executed offline replay asserts it. |
| SR-30.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-30.5 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-30.6 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-30.7 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-30.8 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-31.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-31.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-31.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-32.1 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-32.2 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-32.3 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-32.4 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-33.1 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-33.2 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-33.3 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-34.1 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-34.2 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-34.3 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| SR-35.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-35.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-35.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-36 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-37 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-38 | open | live-only | - | - | - | - | Live-only (A-13/A-11/DS-12): no live grant; required and open. |
| SR-39 | open | live-only | - | - | - | - | Live-only (A-13/A-11/DS-12): no live grant; required and open. |
| SR-40 | open | live-only | - | - | - | - | Live-only (A-13/A-11/DS-12): no live grant; required and open. |
| SR-41.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-41.2 | open | asserted-in-superseded-evidence | - | - | - | - | Asserted in superseded evidence: the four s4 replays at test/adobe-b3-commands.test.js:100-107 passed fixture-only and assert decisionScopes [SCOPE, "__view__"], but the tests have no R56-6 row binding and no current executed evidence exists. Not separately reviewed (outside the 84). |
| SR-41.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-41.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-41.5 | open | no-replay-assertion | - | - | - | - | cited by test/adobe-071-24-decision-context.test.js, a non-Chromium unit test of per-call decision context; no executed offline replay asserts it. |
| SR-41.6 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| SR-41.7 | open | no-replay-assertion | - | - | - | - | cited by test/adobe-071-25-failed-query-cache-warmth.test.js, a non-Chromium unit test; no executed offline replay asserts it. |
| E-01 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-02 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-03 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-04.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-04.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-04.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-04.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-04.5 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-04.6 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-04.7 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-04.8 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-05 | open | no-replay-assertion | - | - | - | - | cited only by the crosswalk and slice 03 (config-forwarding proof, non-replay); no executed offline replay asserts it. |
| E-06.1 | open | no-replay-assertion | - | - | - | - | no test or slice cites this ID; no replay asserts it. |
| E-06.2 | open | no-replay-assertion | - | - | - | - | no test or slice cites this ID; no replay asserts it. |
| E-06.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-06.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-06.5 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-06.6 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-06.7 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-06.8 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-06.9 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-06.10 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-07 | open | no-replay-assertion | - | - | - | - | cited only by the crosswalk and slice 03 (config-forwarding proof, non-replay); no executed offline replay asserts it. |
| E-10 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-11 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-12 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-13 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-14 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-15 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-16 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-17.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-17.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-18 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-19.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-19.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-19.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-19.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-20 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-21 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-22 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-25 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-26 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-27.1 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-27.2 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-27.3 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-27.4 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-27.5 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-28.1 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-28.2 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-28.3 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-28.4 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-28.5 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-29 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-30 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-31.1 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-31.2 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-32 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| E-33 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-34 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-35 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC "AC2 click collection" describe (b4 :486). No executed offline replay asserts that a click-collection failure is logged and not rejected. |
| E-36.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-36.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-37 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: hermetic b4 "a navigation that throws shows BODY again and lets later renders proceed" and "an immediate navigation that throws ... is not reported as redirected" (064-24, fake navigation, not a replay) and the SYNTHETIC redirect describe (b4 :622). Related behavior, but not a fixture replay. |
| E-39 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-41 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| E-42 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-01 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-02 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-03 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-04.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-04.3 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-04.4 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-04.5 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-05 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-06 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-07 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-08.1 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC ruleset describe (b4 :1348). No executed offline replay asserts rules-engine storage writes or clearing. |
| S-08.2 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: the SYNTHETIC ruleset describe (b4 :1348). No executed offline replay asserts rules-engine storage writes or clearing. |
| S-09 | open | differential | - | - | - | - | Differential-owned (LIFE-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC "AC2 click collection" describe (b4 :486). No executed offline replay asserts click activity being stored then removed. |
| S-10 | open | push | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| S-12.1 | open | partial | - | - | - | - | Mixed row, forced open as R-02/WIRE-02 lineage (safe side). 071-56: no replay assertion. |
| S-12.2 | open | partial | - | - | - | - | Mixed row, forced open as R-02/WIRE-02 lineage (safe side). 071-56: no replay assertion. |
| S-12.3 | open | partial | - | - | - | - | Mixed row, forced open as R-02/WIRE-02 lineage (safe side). 071-56: no replay assertion. |
| S-12.4 | open | no-replay-assertion | - | - | - | - | no test cites this ID; the sibling rows S-12.1-3 are partial, this one has no replay assertion. |
| S-13 | open | no-replay-assertion | - | - | - | - | cited only by the compat report row table and its test (report arithmetic, not a replay); no executed offline replay asserts it. |
| S-14 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-15.1 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: hermetic b4 064-24 redirect-ordering tests (log "replace:<url>" on a fake navigator; not a replay, and they do not exercise location.href or the never-resolving promise) and the SYNTHETIC redirect describe (b4 :622). No fixture replay asserts this redirect detail. |
| S-15.2 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: hermetic b4 064-24 redirect-ordering tests (log "replace:<url>" on a fake navigator; not a replay, and they do not exercise location.href or the never-resolving promise) and the SYNTHETIC redirect describe (b4 :622). No fixture replay asserts this redirect detail. |
| S-15.3 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: hermetic b4 064-24 redirect-ordering tests (log "replace:<url>" on a fake navigator; not a replay, and they do not exercise location.href or the never-resolving promise) and the SYNTHETIC redirect describe (b4 :622). No fixture replay asserts this redirect detail. |
| S-16.1 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC AC1 rendering describe (b4 :364). No executed offline replay asserts script-action injection. |
| S-16.2 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: SYNTHETIC AC1 rendering describe (b4 :364). No executed offline replay asserts script-action injection. |
| S-17 | open | differential | - | - | - | - | Differential-owned (PERS-01): compared-clean/differential results are not acceptance. 071-56 per-ID review: Candidates checked: none. No executed offline replay asserts in-app message iframe insertion. |
| S-18 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-19.1 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-19.2 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |
| S-20 | open | media | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| S-21 | open | conversation | - | - | - | - | Media/push/conversation/streaming family: required and open. |
| S-22 | open | no-evidence | - | - | - | - | Residual: no test cites this ID; behavior-level check not done. |

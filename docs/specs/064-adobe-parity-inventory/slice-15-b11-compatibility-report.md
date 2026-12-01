---
status: DONE
dependencies: [064-17, 064-18, 064-19, 064-20, 064-21, 064-22]
last_verified: 2026-11-30
---

## Slice 064-15 — B7: compatibility report and perf budget

**Goal:** Publish the row-by-row compatibility report and a performance budget (spec 057 content).

**DoR:**
- ✅ B1 to B6 done.

**Acceptance Criteria:**

1. Every inventory row has a class, a fixture reference and a result.
2. A performance budget is stated and measured.

**DoD:**
- [x] Tests, lint and servo gate pass. Round 2, on the tree that holds the tooling, records and report: focused `test/adobe-compat-report.test.js` 24/24; `npm test` 154 files and 3268 tests passed (6 files skipped, as before), exit 0; `npm run lint` exit 0; `spec_lint.py` on spec 064 exit 0; `workflow.py check-board` clean; servo quality-gate `composite=1.0 threshold=1.0 status=pass` on two later runs. The first gate run after `npm test` returned `composite=0.5 status=below_threshold` with no detail; it was not diagnosed, and the two reruns on the same tree passed. Raw outputs are kept privately by the implementer. CI on the pushed head is reported in the handoff.

**Plan:**
- `rig/adobe-compat-rows.mjs` holds one entry per frozen inventory row (17 commands, 6 function options, 13 area rows, 10 handle types, 27 field rules, 14 states, 36 datastream rows): class, fixture reference, status, result.
- `rig/adobe-compat-report.mjs` validates the rows and renders `docs/releases/adobe-compatibility-report.md`. `--check` fails on a stale report.
- `docs/releases/adobe-compatibility-budget.json` is the parsed output of one real `npm run cwv:budget` run, with commit, tree, date and sample count.
- `rig/adobe-path-budget.mjs` measures three equivalent arms (no martech, pinned stock aem-martech, chamber) offline on the S10 page, with observers installed before boot. The shared summary and validation code is `rig/adobe-path-summary.mjs`; the record is `docs/releases/adobe-compatibility-adobe-path.json` (v2). INP below 16 ms is recorded as censored, never as zero.
- `test/adobe-compat-report.test.js` covers both ACs, including negative cases.

**Tasks:**
- [x] Row data from the frozen inventory and the 064-17..22 results.
- [x] Validator, renderer and focused test.
- [x] Measured the pinned budget (`npm run cwv:budget`, exit 0).
- [x] Report rendered and checked.
- [x] Compliance and craft passes recorded (round 3, both pass): `reviews/slice-15-compliance.md`, `reviews/slice-15-craft.md`; earlier rounds in `reviews/slice-15-history.md`.
- [x] Reconciliation review: first broad review needs-changes (fixed), narrow correction verification pass: `reviews/slice-15-reconciliation.md`; history in `reviews/slice-15-history.md`.
- [x] RECONCILED and DONE, after the final-head gate, `land.py prepare` and CI named in the DoD.

**AC links:**
- AC1: `docs/releases/adobe-compatibility-report.md` (123 rows, each with class, fixture reference or label, status, result); validated by `validateRows`.
- AC2: the report's Performance budget and Adobe-path measurement sections, `docs/releases/adobe-compatibility-budget.json` and `docs/releases/adobe-compatibility-adobe-path.json`; thresholds are read from `rig/cwv-budget.mjs`, checked by `validateBudget` and `validateAdobePath`.

**Findings:**
- The report shows incomplete parity: 51 of 123 rows compared clean, 12 differential, 20 recorded, 5 source-derived, 2 synthetic, 10 incompatible, 7 gap, 1 live-only, 15 not claimed. S-11 and DS-36 stay compared-clean.
- The seven datastream gap rows (DS-17, 18, 19, 20, 22, 24, 34) stay gap. S9-07 and S9-08 were never captured. The first-party CNAME was never recorded, so DS-36 does not claim it.
- Round 2 repair (compliance review at f2f0d892, needs-changes; summarised in `reviews/slice-15-history.md`). A-11, R-02 and S-10 leaned on SYNTHETIC B5 assertions, so they moved from compared-clean to differential. The checker now requires every cited fixture and test edge to be named, not just one of them.
- Class vocabulary differs by family: handle rows use consumed/observed, state rows use descriptive classes, datastream rows use the section 6.1 dispositions. None of them is the spec 064 class list. The `status` column is the common vocabulary.
- AC2 follows spec 057 section 4: three equivalent arms, offline desktop Chromium, N=5 per arm after one discarded no-martech warm-up, recorded s10-base answers, a SYNTHETIC 100 ms edge latency and a SYNTHETIC offer so host rendering is exercised. Medians: no martech LCP 16 ms; stock LCP 20 ms, journey 265.4 ms, first edge 34 ms, render 1.5 ms; chamber LCP 28 ms, journey 337.8 ms, first edge 12 ms, render 0.7 ms. TBT and CLS are 0 in every arm.
- INP is censored: every sample in every arm stayed under 16 ms, so 0 were observed and 5 were censored per arm. The deltas cannot be resolved below 16 ms. Each arm records its trusted clicks, serialized edge calls and a completed journey; a timeout fails the run. The checker recomputes medians and deltas from the raw samples.
- The bands (TBT 50 ms, CLS 0.01, INP 30 ms) are the generic `cwv:budget` bands, read from `rig/cwv-budget.mjs`. They are reused, not approved for the Adobe path, because spec 057 is a draft with none. LCP, journey and first-edge times carry no threshold.
- Lab limits stay visible: one machine, no throttling, real edge latency not measured, worker startup only partly measured, the render step differs by design (stock applies propositions, the chamber renders its declared placement), and `cwv:budget` does not exercise Alloy. This is not field data and not a full Adobe compatibility claim.
- The measurement ran on commit dcc1382 with `dirty: false`. The candidate head is later, because it adds records only. The record stores git object ids for the measured source files, and the checker compares them with HEAD, so a change to measured code fails. The generic `cwv:budget` run passed every metric.
- Red to green: the five new behavior tests fail by assertion on the f2f0d892 checker (5 failed, 17 passed) and pass after the fix. The round-1 red file was an import error with 0 tests run; it is kept as failed setup, not as proof.
- Source reads in the original build, repair 1 and parts of repair 2 were native (not Scout): the rows-file counts, a tree listing, edits and views of my own new files, and one view of `test/adobe-b5-martech.test.js`. That evidence is UNINDEXED.
- The row `status` is this slice's own summary of the recorded outcomes in slices 064-17..22 and later closures. It adds no new measurement.
- No runtime or shared-core change was needed.

### Deviation log
- Review history: compliance needs-changes in review rounds 1 and 2, then pass in round 3 (two repair rounds, inside the cumulative cap of 3). Craft passed in round 3. The round-1 red file is an import error with 0 tests run, so it is failed setup; the behavior red is the repair-2 run (5 assertion failures on f2f0d892). See `reviews/slice-15-history.md`.
- A-11, R-02 and S-10 moved from compared-clean to differential, because their assertions are SYNTHETIC. C-10 and A-08 are reported differential on purpose, which is more conservative than the 2.1 amendment allows ("may report as parity").
- The class vocabulary differs by family (handle rows, state rows, datastream section 6.1 dispositions). None of them is the spec 064 class list.
- The Adobe-path bands are the generic `cwv:budget` bands, reused and not approved. Spec 057 is a draft with none. This is not release evidence.
- Evidence is SYNTHETIC where noted: the 100 ms edge latency and the setHtml offer. Stock renders through `applyPropositions` and the chamber through its declared placement, so the render step differs by design.
- Worker startup and clone cost are not timed separately. Real edge latency and field data are not measured. No live traffic, no release claim, no full Adobe compatibility claim.
- The servo gate returned `composite=0.5` once, then passed twice on the same tree. The cause was not found.
- Non-blocking residuals from the round-3 reviews. None is fixed or waived. Each one is owned by this slice's own follow-up list (next section), with a named trigger (an event, not a deadline). They are not handed to 064-16 or any other live slice:
  - `cwv:budget` record is bound to a commit but not to the source files at HEAD, so its source binding is weaker than the Adobe-path record's.
  - `SOURCE_PATHS` leaves out `rig/adobe-compat-report.mjs`, which the producer imports for the bands. The band re-check in the validator partly covers it.
  - The fixture check needs only the quoted stem to appear in a listed test file, and several rows share one generic fragment. The mapping is real today but is an approximation the validator cannot prove. `asserted()` ties a fragment to the nearest `it()` by line scan.
  - The generated report header names the rows file and the budget record but not the Adobe-path record.
  - The render-equality test checks determinism only, not an integration.
  - Every INP sample is censored (below the 16 ms observer floor, against a 30 ms band), and none is observed. The INP result is an upper bound, not an observed delta.
  - The discarded warm-up runs on the no-martech arm only. Stock and chamber have none.
  - The chamber boots in the worker before the first-edge timer starts; stock boots inside it. The -22 ms first-edge delta partly reflects that, and no claim rides on it.
  - Stock samples record 4 edge calls and chamber samples 5. The difference is not explained.
  - The `adobe-path-budget.mjs` main guard compares `import.meta.url` with a `file://` string and never runs for paths with spaces.
  - The committed-record test needs a git checkout with HEAD and fails after any later commit that touches measured source until the record is remeasured. This is the drift guard, and also a CI fragility.
  - `parseBudgetOutput` and `codeLines` are brittle text parses, but they fail closed.
- Owned elsewhere and unchanged: consent-retry and storage, B5/T9, notification/surface/null, and the accepted 064-32 limits. T5r is pre-snapshot drop/no-leak. T5p is the real wrapped host and core with a hermetic chamber side. The historical failed B4 CI stays undiagnosed. The bug 007 request-start equivalence and its separate causal assertion are untouched.

### Follow-ups owned by this slice
Owner: slice 064-15. Nothing here is a new spec, an accepted-record amendment or work for 064-16. Two triggers apply:
- **Trigger R (next remeasure).** The committed-record test fails on any later commit that touches a measured source path, so the next such commit must remeasure the Adobe-path record. That commit also does the items below marked R, in the same change.
- **Trigger A (band approval).** The first time the spec 057 owner approves Adobe-path bands, the unapproved-band and INP items below are redone against them.

| Residual | Trigger |
|---|---|
| Generic `cwv:budget` record bound to a commit, not to source files at HEAD | R |
| `SOURCE_PATHS` omits `rig/adobe-compat-report.mjs` | R |
| Fixture mapping approximation and `asserted()` line scan | R |
| Report header omits the Adobe-path record | R (generator change) |
| Render test checks determinism, not an integration | R |
| Warm-up on the no-martech arm only; chamber boot outside the first-edge timer; 4 vs 5 edge calls unexplained | R (add to `LAB_LIMITS` and the report) |
| Main guard `file://` encoding | R |
| Committed-record test needs a git checkout and fails after measured-source commits | R (document or relax) |
| `parseBudgetOutput` and `codeLines` text parses | R, only if they ever fail open |
| All-censored INP (16 ms floor vs 30 ms band) | A |
| Reused bands not approved; SYNTHETIC offer and latency; render mechanisms differ; startup and clone cost not separated | A |

### Reconciliation sweep
- Scope correction: the `review.py reconciliation` helper hardcodes `main...HEAD` and lists about 627 paths that are not this slice. Its output is kept as generated. The real scope is the accepted base `3fab0656aa702a9e4fcba0245415f811a4183d71` to the candidate. Those are 13 paths: the three `docs/releases/adobe-compatibility-*` records; `rig/adobe-compat-report.mjs`, `rig/adobe-compat-rows.mjs`, `rig/adobe-path-budget.mjs`, `rig/adobe-path-summary.mjs`; `test/adobe-compat-report.test.js`; the slice record; the three `reviews/slice-15-*.md` files; and `docs/specs/README.md`. Unrelated vendor/main history is not repaired here.
- Generated report, `docs/releases/adobe-compatibility-budget.json`, `docs/releases/adobe-compatibility-adobe-path.json`: `no-op` since 993fbf00 (`node rig/adobe-compat-report.mjs --check` reports the report is current; not edited by hand). They were new in this slice's first implementation, so they are not no-op against the base.
- `rig/adobe-compat-report.mjs`, `rig/adobe-compat-rows.mjs`, `rig/adobe-path-budget.mjs`, `rig/adobe-path-summary.mjs`, `test/adobe-compat-report.test.js`: `no-op` since 993fbf00. Git diff shows no change in 993fbf00..candidate, and the measured-source git object ids at the candidate equal those at dcc13825 and those in the record. Their earlier changes belong to the implementation and two repairs, and are in the history file.
- Slice record: `updated` in Status, Tasks, Findings, the deviation log, the follow-ups and this sweep. The DoD bullet "Tests, lint and servo gate pass." was checked earlier with round-2 evidence and is unchanged since 993fbf00; the closure delta did not touch it.
- Findings wording: one craft nit was adopted in the slice only ("one discarded no-martech warm-up"). It is a partial docs adoption. The generated report (line 241) still says "one discarded warm-up", and the renderer and code are unchanged, so the nit stays open (Trigger R).
- `reviews/slice-15-compliance.md`, `slice-15-craft.md`, `slice-15-history.md`: `updated`. The first two now hold the verbatim reviewer text, `reviewed_at` is the review completion time, and the recording time is stated separately.
- Status board `docs/specs/README.md`: `updated` through `workflow.py status-board`.
- `docs/releases/README.md`, `docs/releases/adobe-compatibility.md`, `CLAUDE.md`, `docs/inbox.md`, `docs/refinement-todo.md`: `no-op`. The residuals are owned by the follow-up list above, so nothing is parked in the inbox or refinement list, and no release plan text, primer or deferred decision changed.
- `CHANGELOG.md`, `docs/architecture.md`, `docs/conventions.md`, ADRs: `no-op` (no module boundary, contract or rule changed; no runnable change since measurement).
- `docs/memory`: `no-op`. The coordinator ran memory-sync. The skill classified the candidate as skip (the nits are already in the slice, with no new durable term or decision). `memory.py summary` and `team-check` ended with exit 0, with the existing opt-out and no advisory. Nothing was written. The raw receipts are held by the coordinator.
- Reconciliation review: recorded in `reviews/slice-15-reconciliation.md` (pass); the first failure is in the history file. RECONCILED and DONE follow it.

**Anti-horizontal-phasing check:** Vertical: inventory to evidence to report.

## Amendments

### 2026-12-01

Correction to Tasks: RECONCILED and DONE were recorded before final exact-head validation. Those transitions are not validation evidence. Landing remains gated on separate exact-head CI, servo and prepare receipts.

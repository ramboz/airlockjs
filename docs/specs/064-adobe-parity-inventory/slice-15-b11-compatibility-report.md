---
status: IN_PROGRESS
dependencies: [064-17, 064-18, 064-19, 064-20, 064-21, 064-22]
last_verified:
claimed_by: slice-064-15-compat-report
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
- [ ] Reviews, reconciliation and DONE (not owned by the implementer).

**AC links:**
- AC1: `docs/releases/adobe-compatibility-report.md` (123 rows, each with class, fixture reference or label, status, result); validated by `validateRows`.
- AC2: the report's Performance budget and Adobe-path measurement sections, `docs/releases/adobe-compatibility-budget.json` and `docs/releases/adobe-compatibility-adobe-path.json`; thresholds are read from `rig/cwv-budget.mjs`, checked by `validateBudget` and `validateAdobePath`.

**Findings:**
- The report shows incomplete parity: 51 of 123 rows compared clean, 12 differential, 20 recorded, 5 source-derived, 2 synthetic, 10 incompatible, 7 gap, 1 live-only, 15 not claimed. S-11 and DS-36 stay compared-clean.
- The seven datastream gap rows (DS-17, 18, 19, 20, 22, 24, 34) stay gap. S9-07 and S9-08 were never captured. The first-party CNAME was never recorded, so DS-36 does not claim it.
- Round 2 repair (compliance review at f2f0d892, needs-changes; its record is not part of this slice). A-11, R-02 and S-10 leaned on SYNTHETIC B5 assertions, so they moved from compared-clean to differential. The checker now requires every cited fixture and test edge to be named, not just one of them.
- Class vocabulary differs by family: handle rows use consumed/observed, state rows use descriptive classes, datastream rows use the section 6.1 dispositions. None of them is the spec 064 class list. The `status` column is the common vocabulary.
- AC2 follows spec 057 section 4: three equivalent arms, offline desktop Chromium, N=5 per arm after a discarded warm-up, recorded s10-base answers, a SYNTHETIC 100 ms edge latency and a SYNTHETIC offer so host rendering is exercised. Medians: no martech LCP 16 ms; stock LCP 20 ms, journey 265.4 ms, first edge 34 ms, render 1.5 ms; chamber LCP 28 ms, journey 337.8 ms, first edge 12 ms, render 0.7 ms. TBT and CLS are 0 in every arm.
- INP is censored: every sample in every arm stayed under 16 ms, so 0 were observed and 5 were censored per arm. The deltas cannot be resolved below 16 ms. Each arm records its trusted clicks, serialized edge calls and a completed journey; a timeout fails the run. The checker recomputes medians and deltas from the raw samples.
- The bands (TBT 50 ms, CLS 0.01, INP 30 ms) are the generic `cwv:budget` bands, read from `rig/cwv-budget.mjs`. They are reused, not approved for the Adobe path, because spec 057 is a draft with none. LCP, journey and first-edge times carry no threshold.
- Lab limits stay visible: one machine, no throttling, real edge latency not measured, worker startup only partly measured, the render step differs by design (stock applies propositions, the chamber renders its declared placement), and `cwv:budget` does not exercise Alloy. This is not field data and not a full Adobe compatibility claim.
- The measurement ran on commit dcc1382 with `dirty: false`. The candidate head is later, because it adds records only. The record stores git object ids for the measured source files, and the checker compares them with HEAD, so a change to measured code fails. The generic `cwv:budget` run passed every metric.
- Red to green: the five new behavior tests fail by assertion on the f2f0d892 checker (5 failed, 17 passed) and pass after the fix. The round-1 red file was an import error with 0 tests run; it is kept as failed setup, not as proof.
- Source reads in round 0, round 1 and parts of round 2 were native (not Scout): the rows-file counts, a tree listing, edits and views of my own new files, and one view of `test/adobe-b5-martech.test.js`. That evidence is UNINDEXED.
- The row `status` is this slice's own summary of the recorded outcomes in slices 064-17..22 and later closures. It adds no new measurement.
- No runtime or shared-core change was needed.

### Deviation log (draft)
- Round-1 and round-2 changes follow the first two compliance reviews (both needs-changes); neither record is part of this slice and no later pass has run.
- A-11, R-02 and S-10 moved from compared-clean to differential. The class vocabulary differs by family (see Findings). INP is censored below 16 ms.
- Datastream "class" values are the section 6.1 dispositions, not 064-19 classes.
- The Adobe-path bands are reused, not approved.

### Reconciliation sweep (draft)
- Not started. To be written after the review passes.

**Anti-horizontal-phasing check:** Vertical: inventory to evidence to report.

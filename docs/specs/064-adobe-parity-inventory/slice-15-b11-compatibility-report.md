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
- [x] Tests, lint and servo gate pass. Round 1, on the tree of the commit that holds the report and records: focused `test/adobe-compat-report.test.js` 17/17; `npm test` 154 files and 3261 tests passed (6 files skipped, as before), exit 0; `npm run lint` exit 0; `spec_lint.py` on spec 064 exit 0; `workflow.py check-board` clean; servo quality-gate `composite=1.0 threshold=1.0 status=pass`. Raw outputs are kept privately by the implementer. CI on the pushed head is reported in the handoff.

**Plan:**
- `rig/adobe-compat-rows.mjs` holds one entry per frozen inventory row (17 commands, 6 function options, 13 area rows, 10 handle types, 27 field rules, 14 states, 36 datastream rows): class, fixture reference, status, result.
- `rig/adobe-compat-report.mjs` validates the rows and renders `docs/releases/adobe-compatibility-report.md`. `--check` fails on a stale report.
- `docs/releases/adobe-compatibility-budget.json` is the parsed output of one real `npm run cwv:budget` run, with commit, tree, date and sample count.
- `rig/adobe-path-budget.mjs` measures three arms (no martech, pinned stock aem-martech, chamber) offline on the S10 page; its record is `docs/releases/adobe-compatibility-adobe-path.json`.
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
- The report shows incomplete parity: 54 of 123 rows compared clean (round 1 moved S-11, DS-36 and A-03 to compared-clean with qualified results), 20 recorded, 9 differential, 5 source-derived, 2 synthetic, 10 incompatible, 7 gap, 1 live-only, 15 not claimed.
- The seven datastream gap rows (DS-17, 18, 19, 20, 22, 24, 34) stay gap. S9-07 and S9-08 were never captured. The first-party CNAME was never recorded, so DS-36 does not claim it.
- Round 1 repair of the first compliance review (needs-changes): the checker now parses the observed budget column, rejects FAIL, a non-zero exit, values outside the governing thresholds read from `rig/cwv-budget.mjs`, and records without commit, tree, date or sample count. Every compared-clean row names the test assertion that backs it, and label paths must exist. Classes for A-04, A-07, A-13, C-05 and C-08 follow the inventory and the 064-19 amendment. New regressions fail against the old checker (the pre-fix run is kept privately).
- AC2 now includes the Adobe-path measurement from spec 057 section 4: three arms, offline desktop Chromium, N=5 per arm after a discarded warm-up, recorded s10-base answers plus a SYNTHETIC 100 ms edge latency. All three deltas sit inside the reused generic bands. Those bands are not approved for the Adobe path, because spec 057 is a draft with none; the report says so. LCP, journey time and first-edge time are shown without a threshold.
- Lab limits stay visible: one machine, no throttling, an INP proxy at 8 ms resolution, recorded answers carry no offer so host rendering is not measured, and real edge latency is not measured. This is not field data and not a full Adobe compatibility claim.
- The measurement ran on a clean committed tree (`dirty: false`, commit and tree in the record). The generic `cwv:budget` run passed every metric on the same tree.
- Source reads in the original round-0 session and part of round 1 were native (not Scout); that evidence is UNINDEXED.
- The row `status` is this slice's own summary of the recorded outcomes in slices 064-17..22 and later closures. It adds no new measurement.
- No runtime or shared-core change was needed.

### Deviation log (draft)
- Round-1 changes follow the first compliance review (needs-changes); the review record is not part of this slice yet and no later pass has run.
- Datastream "class" values are the section 6.1 dispositions, not 064-19 classes.
- The Adobe-path bands are reused, not approved.

### Reconciliation sweep (draft)
- Not started. To be written after the review passes.

**Anti-horizontal-phasing check:** Vertical: inventory to evidence to report.

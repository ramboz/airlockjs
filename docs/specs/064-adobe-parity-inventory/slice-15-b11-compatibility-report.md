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
- [x] Tests, lint and servo gate pass. On the candidate tree: focused `test/adobe-compat-report.test.js` 9/9; `npm test` 154 files passed, 3253 tests passed, exit 0 (a first run failed on a missing `prismjs` install; after `npm ci` the full run was clean); `npm run lint` exit 0; `spec_lint.py` on spec 064 exit 0; `workflow.py check-board` clean; servo quality-gate `composite=1.0 threshold=1.0 status=pass`. Raw outputs are kept privately by the implementer. CI on the pushed head is reported in the handoff.

**Plan:**
- `rig/adobe-compat-rows.mjs` holds one entry per frozen inventory row (17 commands, 6 function options, 13 area rows, 10 handle types, 27 field rules, 14 states, 36 datastream rows): class, fixture reference, status, result.
- `rig/adobe-compat-report.mjs` validates the rows and renders `docs/releases/adobe-compatibility-report.md`. `--check` fails on a stale report.
- `docs/releases/adobe-compatibility-budget.json` is the parsed output of one real `npm run cwv:budget` run.
- `test/adobe-compat-report.test.js` covers both ACs, including negative cases.

**Tasks:**
- [x] Row data from the frozen inventory and the 064-17..22 results.
- [x] Validator, renderer and focused test.
- [x] Measured the pinned budget (`npm run cwv:budget`, exit 0).
- [x] Report rendered and checked.
- [ ] Reviews, reconciliation and DONE (not owned by the implementer).

**AC links:**
- AC1: `docs/releases/adobe-compatibility-report.md` (123 rows, each with class, fixture reference or label, status, result); validated by `validateRows`.
- AC2: the report's Performance budget section and `docs/releases/adobe-compatibility-budget.json`; thresholds are the ones in `rig/cwv-budget.mjs`, checked by `validateBudget`.

**Findings:**
- The report shows incomplete parity: 52 rows compared clean, and the rest are differential, recorded, source-derived, synthetic, incompatible, gap, live-only or not claimed.
- The seven datastream gap rows (DS-17, 18, 19, 20, 22, 24, 34) stay gap. S9-07 and S9-08 were never captured.
- `cwv:budget` passed every metric, but it measures the generic worker path against the deferred control. It is not an Alloy/Adobe-path budget, and spec 057 has no approved Adobe bands. The Adobe-path TBT and INP against stock Alloy remain unmeasured.
- The row `status` is this slice's own summary of the recorded outcomes in slices 064-17..22 and later closures. It adds no new measurement.
- No runtime or shared-core change was needed.

### Deviation log (draft)
- None known yet. Review passes have not run.

### Reconciliation sweep (draft)
- Not started. To be written after the review passes.

**Anti-horizontal-phasing check:** Vertical: inventory to evidence to report.

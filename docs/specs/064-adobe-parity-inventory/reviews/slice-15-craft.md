---
slice: 064-15 — B7: compatibility report and perf budget
pass: craft
verdict: pass
reviewer: Claude Opus 5.5 (claude-opus-5.5), native Scout reviewer session d2ee738f applying scout-pr-review directly (not a nested jig task), round 3 final, on 993fbf00
reviewed_at: 2026-12-01T01:54:14Z
prompt_source: scout-pr-review skill applied by the reviewer; no review.py helper prompt was built
substrate: not-shown
applied_skill: none
---

# 064-15 craft, round 3 (final), independent and read-only

Candidate head 993fbf002298ca3cfe26d43e99d478ac5845db76, tree b537b83430f88abf3595244df61bce6464bbe8b6, base 3fab0656aa70. 8 commits, 10 files, +1904/-3. No PR, so review threads do not apply. Exact-head CI run 46550233481: hermetic-oracle and browser-oracle both success.

Reviewer: Claude Opus 5.5 (claude-opus-5.5), a native Scout reviewer session `d2ee738f` applying the `scout-pr-review` skill directly. It is not a nested jig task. Source was read through native Scout `investigate_expand`.

Clocks, kept as they happened: review started 2026-12-01T01:28:52Z. The original PASS was recorded 2026-12-01T01:42:34Z. That pass had not yet read adobe-compatibility-adobe-path.json lines 121-279 or adobe-compatibility-report.md lines 61-199. The reviewer read them afterwards, 2026-12-01T01:49:24Z to 01:49:28Z, in the same pass at the same head, and recorded the completion note at 01:49:50Z. The verdict did not change. Earlier coverage is not claimed retroactively.

Prompt source: the `scout-pr-review` skill applied by the reviewer; no `review.py` helper prompt was built for this pass.

## Report as returned

VERDICT: PASS

REASONING:
The checker and harness fail loudly where it matters. They recompute medians, deltas and band results from raw samples. They reject censored INP that carries a value, and reject observed INP under 16 ms. Missing trusted clicks, incomplete journeys, too few edge calls, a dirty tree, recorded errors and source-identity drift all fail too. Thresholds are read from rig/cwv-budget.mjs, not copied. The report is regenerated and diffed against the committed file. Tests mutate clones and assert specific messages, so none are vacuous. Report scope is honest: incomplete parity, SYNTHETIC labels, reused unapproved bands, censored INP, and lab limits are all visible. The issues below are wording and robustness nits, and none makes a claim wrong.

SPECIFIC ISSUES:
- [nit][impl] rig/adobe-path-budget.mjs:182 runs the discarded warm-up on the `none` arm only. The report and slice Findings say "N=5 per arm after one discarded warm-up". That is literally true, but stock and chamber get no warm-up of their own. Say "one discarded no-martech warm-up".
- [nit][impl] First-edge asymmetry is not disclosed. `startedAt` (budget.mjs:141) is set when the journey starts. The chamber arm booted Alloy in the Worker during page load (boot: arm==="chamber", replay.mjs:192), while stock imports and boots aem-martech/Alloy inside the timed journey. So the chamber-stock first-edge delta of -22 ms partly reflects boot moved outside the timer, not a faster path. No threshold or claim rides on it, but LAB_LIMITS (budget.mjs:35-43) should say so.
- [nit][impl] `asserted()` (report.mjs:75-85) ties a fragment to the nearest enclosing it()/test() slice by line scan. A fragment on a module-scope line after a test lands inside the previous test's slice and passes. Weak but acceptable for repo-owned fragments.
- [nit][impl] budget.mjs:216 main guard compares import.meta.url to `file://${argv[1]}`. It silently never runs main for paths with spaces or encoded characters. report.mjs:289 uses fileURLToPath; use the same here.
- [nit][impl] test/adobe-compat-report.test.js reads the committed docs by cwd-relative paths while ROOT exists. It also needs a git checkout with HEAD (`sourceIdentity`), which contradicts the "Hermetic" header. Any later commit touching adapters/connectors/core/drivers or the listed rig files fails the committed-record test until re-measured. The coupling is intentional (it is the drift guard), but it is a CI fragility the next person will hit without warning.
- [nit][impl] `parseBudgetOutput` splits on two or more spaces and `codeLines` skips any line starting with `*`. These are brittle text parses, but they fail closed.
- [strength][impl] validateSamples/summarise: raw-sample recomputation, censored-INP semantics, MIN_EDGE_CALLS and timeout-to-error turn silent lab failures into run failures (summary.mjs:57-85, budget.mjs:146-148).
- [strength][impl] Source-identity binding of the measurement record to git object ids of every measured path (summary.mjs:13-30, report.mjs:166-181).
- [strength][spec] The report states incomplete parity, keeps SYNTHETIC rows out of compared-clean (A-11, R-02, S-10), and keeps the generic cwv:budget scope separate from the Adobe-path arms.
- [strength][impl] The render-equality test and the --check CLI prevent a hand-edited or stale report.

RECONCILIATION NOTES:
- Optional follow-ups for the nits above: warm-up wording, first-edge boot-asymmetry limit, main-guard parity. None blocks DONE.
- Rows-file statuses are a summary of 064-17..22 outcomes; craft did not re-verify individual row truth (that is compliance scope, already PASS).
- Coverage gaps (original pass): adobe-path.json lines 121-279 and report.md lines 61-199 were not read line by line; both are machine-checked by the test. The docs/specs/README.md one-line diff was not read via Scout. Scout derived views were unverified (derived_views_verified=false); `review_pr` status was INCOMPLETE because of conservative roots on two files.

Validation by the reviewer: tree clean before and after (HEAD 993fbf00, tree b537b834); `npm run lint` exit 0 on Node v22.23.5; `npx vitest run test/adobe-compat-report.test.js` 24/24 passed; full `npm test` not run; CI 46550233481 success. No live traffic, no remeasurement, no repo edits.

Source-read completion note (appended 2026-12-01T01:49:50Z; the verdict and report above are unchanged): adobe-path.json 121-279 and report.md 61-199 were read in full afterwards, so both files are now fully read. The README diff was read through git: one line, 064-15 from READY_FOR_IMPLEMENTATION to IN_PROGRESS, matching the slice frontmatter. The reviewer recomputed the medians by hand from the raw samples and they match (stock first edge 34, journey 265.4; chamber first edge 12, journey 337.8; LCP 20 and 28). Every martech sample is complete and rendered, with censored INP and a null value. The rendered tables match the rows file, and no SYNTHETIC row is compared-clean. One new nit: chamber samples record 5 edge calls and stock samples record 4. The report shows the minimum of 4 but does not say why the arms differ. Verdict: still PASS, no new blockers.

## Disposition (implementer, not part of the reviewer's report)

The verdict is PASS. All issues are non-blocking nits. None is fixed in this candidate; no runnable change is allowed after the measurement. They are carried as residuals in the slice Deviation log and Reconciliation sweep.

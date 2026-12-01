---
slice: 064-15 — B7: compatibility report and perf budget
pass: craft
verdict: pass
reviewer: Claude Opus 5.5 (claude-opus-5.5), native Scout reviewer session d2ee738f applying scout-pr-review directly (not a nested jig task), round 3 final, on 993fbf00
reviewed_at: 2026-12-01T01:42:34Z
prompt_source: scout-pr-review skill applied by the reviewer; no review.py helper prompt was built
substrate: not-shown
applied_skill: none
---

# 064-15 craft, round 3 (final), independent and read-only

Candidate head 993fbf002298ca3cfe26d43e99d478ac5845db76, tree b537b83430f88abf3595244df61bce6464bbe8b6, base 3fab0656aa70. 8 commits, 10 files, +1904/-3. No PR, so review threads do not apply. Exact-head CI run 46550233481: hermetic-oracle and browser-oracle both success.

Reviewer: Claude Opus 5.5 (claude-opus-5.5), a native Scout reviewer session `d2ee738f` applying the `scout-pr-review` skill directly. It is not a nested jig task. Source was read through native Scout `investigate_expand`.

Clocks, kept as they happened: review started 2026-12-01T01:28:52Z. The original PASS was returned at 2026-12-01T01:42:34Z, which is `reviewed_at`. That pass had not yet read adobe-compatibility-adobe-path.json lines 121-279 or adobe-compatibility-report.md lines 61-199. The reviewer read them afterwards, at about 01:49Z, in the same pass at the same head, and gave the completion note at 01:49:50Z. The verdict did not change. Earlier coverage is not claimed retroactively.

Native audit: the coordinator checked the original reviewer journal. It shows the bounded source deliveries at 2026-12-01T01:49:24.933Z, 01:49:24.940Z and 01:49:28.054Z. Those exact times come from that audit. The reviewer's own clock file says only "~01:49Z".

Recording: this record was written by `review.py record-review` at about 2026-12-01T01:54Z, after the review.

Prompt source: the `scout-pr-review` skill applied by the reviewer; no `review.py` helper prompt was built for this pass.

## Original report, verbatim

The text below is the reviewer's returned text, unedited. It sits in a fence so that nothing here reads as new review text.

~~~~
# Craft review 064-15, round 3 (final cumulative)

Head 993fbf002298ca3cfe26d43e99d478ac5845db76, tree b537b83430f88abf3595244df61bce6464bbe8b6, base 3fab0656aa70. 8 commits, 10 files, +1904/-3. No PR, so review threads don't apply.
Reviewer: Claude Opus 5.5 (claude-opus-5.5), native session, scout-pr-review skill applied directly, no delegation.

VERDICT: PASS

REASONING:
The checker and harness fail loudly where it matters. They recompute medians, deltas and band results from raw samples. They reject censored INP that carries a value, and reject observed INP under 16 ms. Missing trusted clicks, incomplete journeys, too few edge calls, a dirty tree, recorded errors and source-identity drift all fail too. Thresholds are read from rig/cwv-budget.mjs, not copied. The report is regenerated and diffed against the committed file. Tests mutate clones and assert specific messages, so none are vacuous. Report scope is honest: incomplete parity, SYNTHETIC labels, reused unapproved bands, censored INP, and lab limits are all visible. The issues below are wording and robustness nits, and none makes a claim wrong.

SPECIFIC ISSUES:
- [nit][impl] rig/adobe-path-budget.mjs:182 runs the discarded warm-up on the `none` arm only. Report line 241 (renderer report.mjs:238) and slice Findings say "N=5 per arm after one discarded warm-up". That's literally true, but stock and chamber get no warm-up of their own. Say "one discarded no-martech warm-up".
- [nit][impl] First-edge asymmetry isn't disclosed. startedAt (budget.mjs:141) is set when the journey starts. The chamber arm booted Alloy in the Worker during page load (boot: arm==="chamber", replay.mjs:192), while stock imports and boots aem-martech/Alloy inside the timed journey. So the chamber-stock first-edge delta of -22 ms partly reflects boot moved outside the timer, not a faster path. No threshold or claim rides on it, but LAB_LIMITS (budget.mjs:35-43) should say so.
- [nit][impl] asserted() (report.mjs:75-85) ties a fragment to the nearest enclosing it()/test() slice by line scan. A fragment on a module-scope line after a test lands inside the previous test's slice and passes. It's weak but acceptable for repo-owned fragments.
- [nit][impl] budget.mjs:216 main guard compares import.meta.url to `file://${argv[1]}`. It silently never runs main for paths with spaces or encoded characters. report.mjs:289 uses fileURLToPath; use the same here.
- [nit][impl] test/adobe-compat-report.test.js reads the committed docs by cwd-relative paths while ROOT exists. It also needs a git checkout with HEAD (sourceIdentity), which contradicts the "Hermetic" header. Any later commit touching adapters/connectors/core/drivers or the listed rig files fails the committed-record test until re-measured. This coupling is intentional (it is the drift guard), but it's a CI fragility the next person will hit without warning.
- [nit][impl] parseBudgetOutput splits on two or more spaces and codeLines skips any line starting with `*`. These are brittle text parses, but they fail closed.
- [strength][impl] validateSamples/summarise: raw-sample recomputation, censored-INP semantics, MIN_EDGE_CALLS and timeout-to-error turn silent lab failures into run failures (summary.mjs:57-85, budget.mjs:146-148).
- [strength][impl] Source-identity binding of the measurement record to git object ids of every measured path (summary.mjs:13-30, report.mjs:166-181).
- [strength][spec] The report states incomplete parity, keeps SYNTHETIC rows out of compared-clean (A-11, R-02, S-10), and keeps the generic cwv:budget scope separate from the Adobe-path arms.
- [strength][impl] The render-equality test and the --check CLI prevent a hand-edited or stale report.

RECONCILIATION NOTES:
- Optional follow-ups for the nits above: warm-up wording, first-edge boot-asymmetry limit, main-guard parity. None blocks DONE.
- Rows-file statuses are a summary of 064-17..22 outcomes (slice Findings line 53); craft didn't re-verify individual row truth (that's compliance scope, already PASS).
- Coverage gaps (honest): adobe-path.json lines 121-279 (raw stock/chamber samples) and report.md lines 61-199 (rendered tables) weren't read line by line. Both are machine-checked by the test (recompute + render-equality), which passed locally. The docs/specs/README.md 1-line diff wasn't read via Scout. Scout derived views are unverified (derived_views_verified=false); review_pr status was INCOMPLETE because of conservative roots on 2 files.

## Validation
- Clean before and after: HEAD 993fbf00, tree b537b834, `git status --porcelain` empty.
- `npm run lint` (eslint .) exit 0. Node v22.23.5.
- `npx vitest run test/adobe-compat-report.test.js`: 1 file, 24/24 passed, exit 0. Full `npm test` not run (not required by the skill for this scope).
- CI run 46550233481: headSha 993fbf00, conclusion success. hermetic-oracle success (12/12 steps), browser-oracle success (29/29 steps). I didn't separately enumerate the "18 gating" checks.
- No live traffic, no browser remeasurement, no repo edits.

## Commit walk
44952af5 report+budget; f9ab639e three-arm harness + stricter checker; e1720c57 regressions; b5693ff2/f2f0d892 slice records; 5a6d50d0 censored INP, complete journey, source binding; dcc13825 per-path SYNTHETIC offer render; 993fbf00 round-2 records. All are Conventional Commits, each one cohesive. Every commit is in the span and was covered via the file reads above.

---

## Source-read completion note (appended 2026-12-01T01:49:50Z; original verdict and report above unchanged)

The coordinator asked for this follow-up in the same unchanged pass at 993fbf00 (HEAD re-verified, tree clean, no new reviewer, no suites). The lines below were NOT covered when the PASS above was first recorded at 2026-12-01T01:42Z. They were read afterwards, between about 01:49Z and 2026-12-01T01:49:50Z. Earlier coverage isn't being claimed retroactively.

Chunks returned (native Scout investigate_expand, Claude Opus 5.5):
- docs/releases/adobe-compatibility-adobe-path.json 121-279: one chunk, complete. Combined with the earlier 1-120 and 280-377 reads, the file is now fully read (1-377).
- docs/releases/adobe-compatibility-report.md 61-199: two pages (61-190, then continuation 87478d3e:133 for 191-199), pagination exhausted. Combined with the earlier 1-60 and 200-270 reads, the file is now fully read (1-270).
- docs/specs/README.md: exact diff via git (3fab065..HEAD), one line at L200. 064-15 goes from READY_FOR_IMPLEMENTATION to "IN_PROGRESS (slice-064-15-compat-report)", which matches the slice frontmatter.
- No other changed lines remain unread. The code files, rows.mjs (1-354), the test (1-213), budget.json (1-54) and the slice doc (1-65) were already full reads.

Effect on findings:
- Raw samples: I recomputed the medians by hand. Stock first edge [49,30,34,76,31] gives 34 and journey gives 265.4. Chamber first edge [20,10,11,13,12] gives 12 and journey [342.2,331.8,366.4,337.8,333.9] gives 337.8. The LCP medians (20 and 28) match too. Every martech sample has complete=true, rendered=true and censored INP with a null value. Every first_edge_ms is positive, so no chamber boot-time edge call landed before the timer started.
- These samples support the existing first-edge nit: the chamber's first edge request starts 10-20 ms after the timer, stock's 30-76 ms, which fits stock booting aem-martech/Alloy inside the timed journey.
- New observation, nit level, no change to the verdict: chamber samples record 5 edge calls and stock samples record 4. The report shows the minimum of 4 but doesn't say why the arms differ. The journeys are meant to be equivalent, so a one-line explanation would help.
- The rendered tables (61-199) match the rows.mjs entries I read in full: same IDs, classes, fixture references, labels, statuses and result text. A-11, R-02 and S-10 show differential with SYNTHETIC labels, and no SYNTHETIC row is compared-clean.
- Verdict: still PASS. No new blockers. The existing nits stand, plus the edge-call-count observation.
~~~~

## Disposition (implementer, not part of the reviewer's report)

The verdict is PASS. All issues are non-blocking nits. None is fixed in this candidate; no runnable change is allowed after the measurement. They are carried as residuals in the slice Deviation log and Reconciliation sweep.

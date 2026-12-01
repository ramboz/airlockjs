---
slice: 064-15 — B7: compatibility report and perf budget
pass: compliance
verdict: pass
reviewer: jig:reviewer, Claude Opus 5.5 (claude-opus-5.5), jig task toolu_01KLKS51reoHmvoJrwwCcWFE, round 3 final, on 993fbf00
reviewed_at: 2026-12-01T01:54:14Z
prompt_source: review.py implementation helper prompt (sha256 a182d38cf64783c51eb48c598b4a24f5c2aa7ecd07c6cc299e0abc3a55729de2), embedded verbatim in the task prompt
---

# 064-15 compliance, round 3 (final), independent and read-only

Candidate head 993fbf002298ca3cfe26d43e99d478ac5845db76, tree b537b83430f88abf3595244df61bce6464bbe8b6, base 3fab0656aa702a9e4fcba0245415f811a4183d71. 8 commits, 10 files, +1904/-3. Exact-head CI run 46550233481: hermetic-oracle and browser-oracle both success.

Reviewer: `jig:reviewer` on Claude Opus 5.5, default context, synchronous jig task `toolu_01KLKS51reoHmvoJrwwCcWFE`. Task clocks: started 2026-12-01T01:18:22.309Z, completed 2026-12-01T01:20:54.336Z. The reviewer had no shell and no Scout; it read a prepared source packet (6506 lines, 36 windows). All 6506 lines were delivered, none truncated. The packet had no copy of `test/adobe-b6-surface.test.js` or `test/adobe-b4-*.test.js`. The reviewer relied on the validator's file-existence check for those label paths. They back only source-derived and differential rows, never a compared-clean one.

Prompt source: the `review.py implementation` helper prompt (sha256 a182d38cf64783c51eb48c598b4a24f5c2aa7ecd07c6cc299e0abc3a55729de2), embedded verbatim in the task prompt.

## History this pass follows

- Compliance review round 1 (Opus `jig:reviewer` aaeb296c, on 44952af5): needs-changes. Round 2 (at f2f0d892): needs-changes. Their findings were repaired in repair rounds 1 and 2. Full list in `slice-15-history.md`.
- The retained round-1 red file is an import error with 0 tests run. It is failed setup, not behavior proof. The behavior red is the round-2 run: 5 assertion failures and 17 passes on the unchanged f2f0d892 checker, then green after the fix.
- This is review round 3 of the cumulative 3. It is the final pass, not a fourth repair.

## Report as returned

VERDICT: pass

REASONING:
Both acceptance criteria are met. AC1: all 123 rows have a class, a fixture reference or label, and a result. `validateRows` (rig/adobe-compat-report.mjs:87-128) enforces this, checks that every referenced file exists, and requires each compared-clean row to name an assertion that sits inside an `it` block with an `expect`. The named fragments checked in B1, B2, B3 and B5 are real assertions. For example, R-11 and R-23 map to the recorded-S10 body diffs at test/adobe-b5-martech.test.js:190-201, which are not the SYNTHETIC ones. AC2: the generic budget thresholds are read from the live comparisons in rig/cwv-budget.mjs (40, 94, 100-101) and agree with `TIGHT_BAND` (rig/lh-core.mjs:49). The Adobe-path record is tied to the source files at HEAD, recomputed from raw samples by `validateSamples`, and the bands are labelled "not approved", which respects spec 057's ban on invented thresholds. The issues below make the evidence weaker but do not break either AC.

SPECIFIC ISSUES:
- rig/adobe-compat-report.mjs:140-162 (Medium): `validateBudget` never checks the commit in docs/releases/adobe-compatibility-budget.json (dcc13825) against HEAD or the source files. The Adobe-path record has that check (166-181); the generic budget record does not, so it could go stale without the test noticing.
- rig/adobe-path-summary.mjs:13-16 (Medium): `SOURCE_PATHS` leaves out rig/adobe-compat-report.mjs, even though the producer (rig/adobe-path-budget.mjs) imports `governing` from it. A change to how bands are read would not invalidate the recorded measurement. The band re-check in `validateAdobePath` partly covers this.
- rig/adobe-path-summary.mjs:45-47 (Medium): every Adobe-path INP sample is censored (0 observed, 5 censored per arm), so the INP result rests on the 16 ms observer floor being within the 30 ms band. That is a valid upper bound, but it is not an observed INP delta, and the report should say so next to the PASS.
- rig/adobe-compat-report.mjs:87-128 (Medium, test quality, not a signal): the fixture check only needs the quoted stem to appear somewhere in a listed test file. Several rows share one generic fragment: "the chamber's request equals the recorded stock request" at test/adobe-b1-replay.test.js:51 backs C-01, H-01, R-14/15/16/18, S-01, S-02, DS-36 and A-07. The coverage is real today, because that test loops over the s1 variants and s2, but the validator would not catch a wrong mapping.
- rig/adobe-compat-report.mjs:203-250 (Low): the generated report header names its sources as rows and budget.json, but not adobe-compatibility-adobe-path.json.
- test/adobe-compat-report.test.js (Low): "matches the committed report" calls `render` without validating first. Other tests do validate, so it is not vacuous, but this one only proves the rendering is deterministic.

RECONCILIATION NOTES:
- The bands are reused from cwv-budget and labelled "not approved", not approved Adobe bands (spec 057 is still DRAFT; docs/releases/adobe-compatibility.md:110 and 185 say bands must be pinned and approved). The deviation log should state that this is not release evidence.
- Worker startup and clone cost are not timed separately (spec 057 and adobe-compatibility.md section 4 ask for them). The 100 ms delay and the setHtml offer are SYNTHETIC. The two arms render differently: stock uses the page's `applyPropositions`, while the chamber renders its declared placement itself. All of this is disclosed, and should be carried into the deviation log as open residuals.
- The handle, state and datastream rows use "class" values outside spec 064's class list (disclosed in the slice Findings).
- C-10 and A-08 are reported as differential, which is more conservative than the spec 2.1 amendment allows ("may report as parity"). Record this as a deliberate choice.
- Keep the disclosure that some source reads were native (UNINDEXED).
- Keep the disclosure of the servo composite=0.5 run, later rerun to pass.
- The slice is still IN_PROGRESS with `last_verified` empty, and the "Reviews, reconciliation and DONE" task is correctly left unticked.
- Follow-ups: bind budget.json to the source files at HEAD, and add rig/adobe-compat-report.mjs to `SOURCE_PATHS`.

SOURCE DELIVERY COVERAGE:
- All 36 windows received in full: [1,200] through [6414,6506]. None truncated, no re-reads. All 6506 lines delivered.
- Material the packet lacked: test/adobe-b6-surface.test.js and test/adobe-b4-*.test.js (see above).

## Disposition (implementer, not part of the reviewer's report)

The verdict is pass. The Medium and Low items are non-blocking. None is fixed in this candidate; no runnable change is allowed after the measurement. All are carried as residuals in the slice Deviation log and Reconciliation sweep.

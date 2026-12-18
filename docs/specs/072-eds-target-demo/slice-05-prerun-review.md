# 072-05 pre-run review receipt

Independent reviewers: fresh Claude Opus 5.5 code-review sub-agents. Each read only the diff from base `48942dd3`, the slice and ADR-0039. None of them had the session history. All checks were offline: no `--run`, no env file, no network.

| Pass | Reviewed | Verdict | Result |
|---|---|---|---|
| 1 | `48942dd3..05e61397` | FAIL | 1 blocking finding: HAR `cookies[]` values and the backslash-escaped Edge JSON in HAR bodies (event tokens, identity cookies) got past both the redactor and the leak check. 2 non-blocking: the run could be marked spent by a build or browser failure; AC6 overclaimed "Target's own reporting". All three fixed in `df4ef309`. |
| 2 | `48942dd3..df4ef309` | PASS | Tested the redactor and the leak check against adversarial Playwright-shaped HARs; on the unredacted HAR the leak check flags all 7 leak kinds, and after redaction it finds nothing. 2 non-blocking findings (Edge 207 with `errors[]` counted as success; go-ahead SHA and clean worktree not enforced). Both fixed in `9f7bee00`. |
| 3 | `df4ef309..9f7bee00` | PASS | Both fixes are correct. The refusal happens before any marker is written and before any traffic. `edgeErrors` reaches the summary only through the redactor. |

Not covered by the reviewers: they didn't run the real-Chromium tests. The author ran them: `AIRLOCK_REAL_CHROMIUM=1 npx vitest run test/adobe-072-*.test.js` passed 46/46, `npx eslint .` is clean, `bash oracle.sh` gives composite 1.0000, and the zero-outbound `--dry-run` is clean.

## Run 2 pre-run review (2026-12-18)

Fresh independent Opus reviewer, read-only, on the delta `cd02547a..f6dee5db` (the 204-on-`/v1/collect` rule, attempt 2, the dry-run identity cookies, the AC2 and plan wording) against the slice, the plan, run 1's record and ADR-0039: **PASS**.

- `edgeStatusOk` accepts 204 only on `/ee/[region/]v1/collect`. It applies only to Edge responses, and the `errors[]` check still runs on every Edge body.
- Attempt guards: unknown attempts are refused, a malformed or space-separated flag falls back to spent attempt 1, and there is no attempt 3. Run-2 outputs are git-ignored.
- Red→green re-verified by the reviewer: with the old rule the dry run halts with "HTTP 204 from edge" after 3 Edge requests, like run 1; with the new rule it completes with ten `/collect` 204s.
- Non-blocking notes, not acted on (they don't touch the live path):
  - the `AIRLOCK_072_SHARED_MARKER` override replaces rather than adds a check (pre-existing);
  - the dry-run 204 assertion runs only with `AIRLOCK_REAL_CHROMIUM`;
  - the marker test's temp folder isn't removed.

## Rebase onto vendor-adobe bbcddd6b (2026-12-18)

A fresh, read-only Opus review of `bbcddd6b..c50443e2`, routed by 96fe, which rejected an unreviewed carry-forward trailer: **PASS**, with no blocking findings.
- `git range-diff 48942dd3..ed8e0cc0 bbcddd6b..HEAD`: all 10 commits patch-identical.
- Only two files overlap with 071-125. In `CHANGELOG.md`, both 071-125 entries are kept, and this branch's 072-02 and 072-05 entries sit at the top of `[Unreleased]` with no loss or duplication. In `docs/specs/README.md`, the 071-55 count and the 071-125 row are kept; the 072-05 row label is the only change, and the 072 rows match the slice frontmatter.
- `npx eslint .` is clean, and the offline 072 vitest run passes (33 passed, 15 real-Chromium tests skipped). The coordinator separately ran the 072 suite in real Chromium: 48/48.
- Non-blocking: the 072-02 CHANGELOG entry ships in a 072-05 branch, as it did before the rebase.

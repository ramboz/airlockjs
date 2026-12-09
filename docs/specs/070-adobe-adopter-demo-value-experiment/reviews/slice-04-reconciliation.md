---
slice: 070-04 — Preflight input check (checkout and fixture)
pass: reconciliation
verdict: needs-changes
reviewer: jig:reviewer (Claude Opus 5.5)
reviewed_at: 2026-12-09T00:19:16Z
prompt_source: review.py reconciliation 070-04; round 1
---

VERDICT: needs-changes

REASONING:
The deviation log and the sweep match the other docs. The run card §12.9 gives the right command, Git requirement, local-ignore policy, replace-ref and transport hardening, and `launchAuthority: false`. The status row, manifest row and specs board are consistent. The receipts back up the counts: 17 failures out of 100 in the test-first run, 1 out of 100 in the initial run, 101/101 in the final run, and the clean receipt is at commit 8591d610. One gap blocks a pass. All three review records reviewed 2fdc517a, but the final commit is 8591d610, and the log never says what changed between them or that the change was test-only. I couldn't run git, so I can't confirm it myself. Review limit: Scout wasn't available, so these findings are UNINDEXED and diff and affected-test analysis is unknown, not negative.

SPECIFIC ISSUES:
- docs/specs/070-adobe-adopter-demo-value-experiment/slice-04-preflight-input-check.md:79 — The log says 8591d610 added "stronger import and marker checks" but doesn't say which files changed after the reviewed revision 2fdc517a (reviews/slice-04-compliance.md:7, slice-04-craft.md:7). Add a line that says the 2fdc517a→8591d610 change touched only `test/adobe-demo-preflight.test.js` and left `rig/adobe-demo-preflight-check.mjs` byte-identical, so the reviews still cover the shipped CLI. If the CLI did change, the reviews need re-pointing. The hardcoded strings at test:787-788 are consistent with a test-only change, but that is not proof.
- slice-04-preflight-input-check.md:78-79 — The order of commits is unclear. The 2fdc517a entry comes before the earlier e8e254e4 and 5de2b165 runs, and the `.git/info` fix ("initializes without templates", test:744/876) has no commit named. The read-only receipt `070-04-remediated-vitest.log` (101 passed, which suggests 2fdc517a) is not cited. Either list the commits in order (e8e254e4 → 5de2b165 → fix commit → 2fdc517a → 8591d610) or name the commit for each step.
- slice-04-preflight-input-check.md:79 — "scoped ESLint" passing at 8591d610 has no receipt among the coordinator files (only vitest logs and the clean receipt). Cite where the lint result is recorded, or say it was observed by the coordinator.

RECONCILIATION NOTES:
- Spec deviation is recorded correctly: AC2's Git arguments and environment add `--no-replace-objects` and `GIT_ALLOW_PROTOCOL=""` (CLI:15,17). The run card mentions both, and the compliance review's request is met. AC2's own wording still lists the original set, so the log entry is the only record of the change.
- `disk-differs` is tested as a real child-process case using assume-unchanged, not the pure-unit fallback in the spec. This answers a frame-critique suggestion and makes the test stronger, so it doesn't need a log entry, but a one-line mention would help.
- delivery/status.md:29 says "done" while the slice front-matter and board say REVIEWED with `last_verified` empty. That fits this pre-DONE stage, but both should change together once reconciliation closes.
- Not exercised and correctly not claimed: the unsafe-ownership `wrong-root` case.
- Base 0794abd0 is cited correctly at slice:17. No scope creep in the doc updates.

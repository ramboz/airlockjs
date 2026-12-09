---
slice: 070-04 — Preflight input check (checkout and fixture)
pass: frame-critique
verdict: needs-changes
reviewer: jig:reviewer (Claude Opus 5.5)
reviewed_at: 2026-12-09T00:05:13Z
prompt_source: review.py frame-critique 070-04
---

VERDICT: needs-changes

REASONING:
The assumption most likely to be wrong is that the clamped Git environment checks the same tree state the operator actually has. Line 28 treats which files count as "ignored" as fixed. But line 33 sets `HOME` to the null device and `GIT_CONFIG_GLOBAL=<null device>`, which turns off the operator's global ignore rules (`core.excludesFile` and the default `~/.config/git/ignore`). It also turns off any global `safe.directory` setting. So on a supported macOS checkout, a file such as `.DS_Store` that is normally ignored only by a global rule shows up as untracked and non-ignored. The checker then reports `tree-dirty` while the operator's own `git status` is clean. In a checkout owned by a different user, it reports `git-error` instead. Every test runs in a fresh temporary repository with no global ignore file, so the tests can never show this gap. The slice would then ship a check that blocks honest operators or gets bypassed, and the "clean" it reports no longer matches the "clean" the runner's 12.5 check 2 expects from the actual checkout.

SPECIFIC ISSUES:
- docs/specs/070-adobe-adopter-demo-value-experiment/slice-04-preflight-input-check.md:28 (with :33 and :40). "Untracked files that are not ignored count as dirty. Ignored files are out of scope" assumes the meaning of "ignored" survives the clamp, but turning off global config also removes global ignore rules and `safe.directory`. The slice should pick one rule and make it explicit. Option 1: only in-repo ignore rules count, meaning `.gitignore` and `.git/info/exclude`, which stays active because it is not config. Under this option the operator is told that files hidden only by global ignores now count as dirty, and a test plants such a file to pin the behaviour. Option 2: pass an explicitly trusted excludes file. Either way, the slice should say how a checkout with mismatched ownership should behave (`git-error` is fine if stated). Without this, the operator's version of "clean" can disagree with the checker's (UNINDEXED; I did not run `git status` or read the operator's global ignore file, so whether this checkout is affected right now is unknown).

RECONCILIATION NOTES:
- The slice never names the fixture path. The run card §12.9 grounds it as `test/fixtures/adobe-capture/s10-base.json`. The slice should state that path so step 5 and `fixture-missing` are concrete.
- The existing `checkGit` re-checks revision against `runnerRevision` before it checks porcelain. So step 3 (`commit-mismatch`) and step 4 (via `checkGit`) need an explicit mapping that does not rely on the `checkGit` detail strings. This is minor.
- The slice itself says `disk-differs` may be unreachable with a clean tree, and its claim limits (shared trust root, not authority) are stated honestly.
- Scout was not used: no Scout tool was available here. This was a source-only review, and Scout impact/affected-test analysis is unknown, not negative.

---
slice: 070-04 — Preflight input check (checkout and fixture)
pass: frame-critique
verdict: pass
reviewer: jig:reviewer (Claude Opus 5.5)
reviewed_at: 2026-12-09T00:08:07Z
prompt_source: review.py frame-critique 070-04; reviewed 39af2217
---

VERDICT: pass

REASONING:
The riskiest assumption is that the slice can bind real Git state and committed fixture bytes to a receipt without trusting the inherited environment. The spec handles this soundly. Git runs with an environment built from scratch, `-c` overrides that beat local config, an ordered set of checks that each give one reason, and a single source for the bytes that are hashed and parsed. This matches the manual §12.9 procedure (whole-file hash, then `.manifest` from the same bytes) and the real validator contracts. In `rig/adobe-demo-preflight.mjs:432-447`, `checkGit` checks revision equality before cleanliness, so routing HEAD as both arguments correctly leaves it only clean or dirty. `checkFixture` expects `manifest.input_state` and returns `contextOptions`, as the receipt schema needs. The runner's only imports are `node:crypto`, `node:fs` and `node:url`, its entry guard is keyed to `argv[1]`, and its existing source-scan test (`test/adobe-demo-preflight.test.js:413-420`) reads only the runner file. So adding the new file and copying it into a temporary repository are both workable. The one weak spot below is a wrong statement inside the requirements text. The "shared trust root" claim limit already covers its security effect, so it does not block.

SPECIFIC ISSUES:
- slice-04-preflight-input-check.md "Requirements and limits" bullet 1 and bullet 4, plus AC2/AC4 — The spec says "No Git minimum is enforced, because nothing here needs a newer feature". But two behaviours it relies on only exist in newer Git:
  - AC4 says unsafe ownership is "decided by the failed root query alone". Git only refuses a repository for unsafe ownership from 2.35.2. On older Git, a checkout owned by someone else passes the root check and the receipt says `ok: true`, despite the requirement that "the repository must be owned by the operator".
  - `GIT_CONFIG_GLOBAL` only works from Git 2.32. On older Git, global config stays disabled only because `HOME` is set to the null device.

  Fix in one of two ways: state that ownership enforcement and the `GIT_CONFIG_GLOBAL` allowlist entry assume Git ≥ 2.35.2 (operator requirement, not checked), or add a `git --version` floor that fails with `git-error`. Either way, remove the "nothing here needs a newer feature" justification. (UNINDEXED: found from the source alone, without Scout; the minimum Git versions above come from general knowledge, not repository evidence.)

RECONCILIATION NOTES:
- Scout was not available in this session. The whole review is source-only (UNINDEXED), and Scout's impact and affected-test analyses were not run, so their results are unknown rather than clean.
- The test plan's `disk-differs` case ("only if reachable with a clean tree") can be reached reliably: a local `git update-index --skip-worktree` or `--assume-unchanged` on the fixture hides an on-disk edit from `status`. The implementer should use that real child-process case rather than drop back to a unit test only. If they don't, log it as a deviation.
- The `git-error` real child-process case needs a deliberately broken Git state after the root check passes (for example an unborn HEAD with the files left untracked, or a corrupt index). A deleted blob or tree object makes `cat-file --batch-check` answer `missing`, which gives `fixture-missing`, not `git-error`. The implementer should not count that case as covering `git-error`.
- The temporary repositories need author and committer identity set in the test's own Git environment (not in the CLI's allowlist) so the test commits succeed with `GIT_CONFIG_GLOBAL` cleared.

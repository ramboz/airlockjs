---
slice: 070-04 — Preflight input check (checkout and fixture)
pass: compliance
verdict: pass
reviewer: jig:reviewer (Claude Opus 5.5)
reviewed_at: 2026-12-09T00:16:08Z
prompt_source: review.py implementation 070-04; reviewed 2fdc517a
---

VERDICT: pass

REASONING:
I found no blockers. All ten ACs are met: the checks run in the required order and each stops with one reason, `checkGit` and `checkFixture` are reused with HEAD passed as both revision and runner revision, the same committed buffer is compared, hashed and parsed, and the receipt is built from a fixed set of fields. The 070-04 tests run the real CLI in temporary repositories and would catch regressions. They cover hostile inherited GIT_* values, a global-only ignore still reported dirty, disk-differs through assume-unchanged, a replace-ref substitution, a non-blob at the fixture path and an unborn HEAD. The CLI has no SDK, browser, network, dynamic-import or `main` path, and the no-argument runner test still expects exit 2. This review is UNINDEXED: Scout was not available, so source impact and affected-test analysis are unknown, not negative. I did not run a diff of aada8421..2fdc517a, so "runner unchanged" and "existing runner source-scan test not edited" rest on the coordinator's run plus the `not.toMatch(/child_process/)` check, not on a diff I checked myself.

SPECIFIC ISSUES:
(All minor, none blocking)
- rig/adobe-demo-preflight-check.mjs:15,17 — `--no-replace-objects` and `GIT_ALLOW_PROTOCOL: ""` go beyond AC2's argument list and environment allowlist. Both tighten security and both are set, not inherited, so AC2's "nothing else inherited" still holds. Record them as a deviation, not a defect.
- rig/adobe-demo-preflight-check.mjs:49 — the root is `dirname(cli)/..` with no check that the parent directory is named `rig/`. This matters only if someone relocates the file. The `rev-parse --show-toplevel` equality check (l.61) still binds the root.
- rig/adobe-demo-preflight-check.mjs:91-95 — the JSON.parse catch mapping to `shape-invalid` can never run after a hash match, which is consistent with AC5. Harmless.
- test/adobe-demo-preflight.test.js:913-924 — the receipt-safety test plants a marker only in an untracked file and checks paths. Two planted markers the coordinator's checks list are missing: one in fixture content (for example on the hash-differs repo) and one in Git stderr. Leaking either is structurally impossible: stderr is `"ignore"` (CLI l.25) and the receipt has fixed fields (l.101-109). Still, the listed check is only partly evidenced.
- test/adobe-demo-preflight.test.js:927-931 — the "main ignores receipt" test calls `main` without a probe, so it would block either way. The assertion meets AC9 but is weak evidence that a receipt is ignored next to otherwise valid inputs.
- test/adobe-demo-preflight.test.js:776-788 — the import scan does not reject `require(`/`createRequire`. The source has neither today.
- test/adobe-demo-preflight.test.js:747 — the `if (existsSync(CLI_URL))` guard looks left over from the failing-first test phase. Cosmetic.

RECONCILIATION NOTES:
- Deviation: AC2 Git arguments now also include `--no-replace-objects`, and the child environment allowlist also includes `GIT_ALLOW_PROTOCOL=""`. These enforce the existing exact-commit and no-transport requirements, and a dedicated replace-ref test covers the first. The run card or AC2 wording should list both.
- Unsafe-ownership `wrong-root` is not tested, and nothing claims it was exercised. This is consistent with the spec's "otherwise it is not claimed". The handling is the failed `rev-parse --show-toplevel`, which maps to `wrong-root` (l.58-62). Keep any run-card wording from implying this path was tested.
- `disk-differs` is reachable with a clean status via assume-unchanged and is tested as a real child-process case, not a pure unit case.
- A checkout with a globally ignored untracked file (like the coordinator's MCP log) correctly reports `tree-dirty`. That is intended behaviour, not a defect. The run card should tell operators to remove the file or add it to `.git/info/exclude` before running.
- Windows is unsupported (hard-coded `/dev/null`), as the spec says.

---
status: ready
frame_review: false
dependencies: [071-49, 071-58]
---

## Slice 071-59: S4 cold notification, one live rerun

**Plain summary.** The 071-58 run of the S4 cold notification item failed on a missing observation: the runner compared propositions and decisions as whole JSON, which can never be equal because the adapter strips `renderAttempted` from decisions, and it recorded no IDs. This slice fixes the runner's comparison to match by ID, then runs that one item once more, live, with no retries. Any failure is final.

**Main tradeoff.** The owner granted exactly one run. An infrastructure hiccup spends it, and there is no further grant.

**Authority.** Owner decision (verbatim, sha256 `e2d1f322a63f08ba3e1d7f5a76ac2a58c20fe85dfaf2792d28d18016f578018d`, kept outside the repo): "S4 cold: RERUN authorized. Fix the runner's equality defect, get a fresh Opus review of the fix, then do exactly ONE live S4 run with no retries, under the same rules as 071-58: The owner places the .env in the step-3 worktree; agents never touch the main checkout. No values printed, logged or committed. Delete the .env afterwards. If that run fails for any reason, stop and report; there's no further grant."

### Rules reused from slice-58 by reference

`slice-58-step3-live-batch.md` governs everything not restated here: AC4 and AC5 (redaction and the staged scans, `--verify-staged`), AC6 (credentials via `--env-file=.env` only), AC8 (pinned Alloy, one runner, request allow-list), AC11 (commit hygiene), AC12 (gate order), AC13 (raw-capture directory, here `rig/out/071-59/`), AC15 (retro scan, range from `9ef4bd57a4b233c94e22661ca050f0499300498d`), AC17 (hash neutrality) and AC18 (post-run scan hit procedure). Slice-58's `evidence-58/` stays untouched.

### Pass condition

Source: `slice-49-cold-display-returns-propositions.md:60` (AC1: the cold `handle.sendEvent` display resolves the query's propositions, each `renderAttempted:false`, "with `decisions` equal to them") and its stock table at `:28` (`propositions` and `decisions` list the same IDs `pv,ph,ps`; the adapter drops `renderAttempted` from decisions, `adapters/eds/index.js` around `:2547`). "Equal" is therefore **by ID**: the same count and the same sorted multiset of IDs (one ID may repeat under several scopes, because the adapter dedupes by `id|scope`, `adapters/eds/index.js:2546`). Scenario: slice-58 AC14 item 2 (cold page, default-options display notification, no `decisionScopes`).

Pass only if all hold: `sendEvent` resolves; propositions >= 1; every proposition has `renderAttempted === false`; decisions match propositions by ID. Otherwise `fail`.

### Acceptance criteria

1. **Runner fix, test-first.** `idsMatch` (exported) compares by ID; a failing test in `test/alloy-step3-live-batch-checker.test.js` is added before the fix. A `--rerun 59` flag is valid for `--item 2` only and moves evidence to `evidence-59/` and raw captures to `rig/out/071-59/`. Every other item's behavior and every output and redaction rule stays as reviewed at `f83c8c32`.
2. **In-page comparison, counts and booleans only.** The ID comparison runs in the page. The record holds counts and booleans (`propositions`, `decisions`, `renderAttemptedAllFalse`, `decisionsMatchById`) and diagnostic kinds; never raw IDs, scopes or scope details.
3. **Fresh review.** A fresh Opus review of the fix passes before any live call (slice-58 AC12). Changing the runner afterwards voids it.
4. **Exactly one run, no retries.** The command is the slice-58 AC8 command for item 2 plus `--rerun 59`. The attempt is spent when it starts. Any failure, including infrastructure or "evidence not committable", is final: the item stays open under slice-58 AC3 and nothing is accepted as parity evidence.
5. **Evidence.** `evidence-59/item-2-run-record.md`, `evidence-59/item-2-evidence.json` and `evidence-59/ledger.md` (states that no other live call happened), redacted per slice-58 AC4 and AC5, with scans run before each commit.
6. **`.env` handling.** The owner places `.env` in this worktree before the run. It is never read, printed or copied by an agent, and is deleted after the run.
7. **Fast-forward only, no push.** Commits use Conventional Commits and no Jig trailers until the final review; this session does not push.
8. **Retro scan before the live call (ordered).** The fix commits were made with scan (b) unrun, because no `.env` was present. After the owner places `.env` and **before** the live call, run `git diff -U0 9ef4bd57a4b233c94e22661ca050f0499300498d..HEAD | node --env-file=.env probes/alloy-step3-live-batch.mjs --verify-diff` and `gitleaks git --redact --no-banner --log-level error --exit-code 1 --log-opts="9ef4bd57a4b233c94e22661ca050f0499300498d..HEAD"`. Record pass or fail only in `evidence-59/ledger.md`. Any hit blocks the run under slice-58 AC18.

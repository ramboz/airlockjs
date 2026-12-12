# Slice 071-59 ledger

## Run at commit `1a4fdff1fcb1ab9987b7304598cc9516c0cb3d76` (tree `241aacf80314fb2d9520c04e092ff3cd3c0fe2d8`), 2026-12-12 UTC

Pre-run gate (AC8): `--verify-diff` over `9ef4bd57..HEAD` **pass**; gitleaks retro over `9ef4bd57..HEAD` **pass** (exit 0).

The S4 cold notification ran once with the slice-58 AC8 command plus `--rerun 59` (see `item-2-run-record.md`). No other live call happened: no rerun, no recovery call, no alternate scenario. Only `edge.adobedc.net/ee/` and loopback were contacted; no request was blocked. The pinned bundle was served and verified by the runner.

| Item | Outcome | Non-sensitive note |
|---|---|---|
| S4 cold notification | **pass** | `sendEvent` resolved with 2 propositions and 2 decisions; every proposition has `renderAttempted:false`; decisions match propositions by ID (same count, same sorted ID multiset), compared in-page. Counts and booleans only; no IDs recorded. |

Slice-58's evidence is untouched; its item 2 record stays as the earlier failed attempt.

## Post-run checks

- `--verify-staged` (with `.env`) on the evidence commit `e04a5e4c`: exit 0, **pass** (scans (a) to (d) and the TCF literal check).
- Staged gitleaks on the evidence commit: exit 0, **pass**.
- AC17 (no product, guard or fixture file changed): checked by `git diff --name-only 9ef4bd57..e04a5e4c`, which lists only `docs/specs/**`, `probes/alloy-step3-live-batch.mjs` and `test/alloy-step3-live-batch-checker.test.js`; none is under `PRODUCT_DIRS`, `GUARD_FILES` or `test/fixtures`. `computeBindings` and the 071-55/071-56 checker tests were not re-run here.
- AC18 (no scan hit): no scan hit on any pre-run or post-run scan, so no re-redaction happened.

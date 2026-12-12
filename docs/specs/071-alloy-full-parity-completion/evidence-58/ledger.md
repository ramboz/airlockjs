# Slice 071-58 ledger

Owner authority: the five items, once each, with secrets and identity redacted. A-11, A-13 and DS-12 are excluded and are neither run nor accepted.

## Pre-run checks (all before any live call)

- Runner commit under review and used: `f83c8c3273d9342964ee3ff9172cf321558cfb14` (fresh Opus review v3 passed; `7b8e17b06c6bd7ef3db27c55a6811fd69f32f54d` is an ancestor).
- AC15 retro scan of `7b8e17b0..f83c8c32`: `--verify-diff` scans (b) env values, (c) raw-capture identity values, (d) ECID and IP patterns and the TCF literal check all **pass** (exit 0); gitleaks over the range with `--log-opts` **passes** (exit 0). No hit.
- AC13: `rig/out/071-58/` created; `git check-ignore rig/out/071-58/` exits 0.
- AC8 pin: the pinned Alloy file's sha256 equals `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8` (verified 2026-12-12T16:35:14Z). The runner re-verifies it before every item.

## Excluded

A-11, A-13, DS-12.

## Run at commit `d79aacb4473f2f04718c2d27f00f594daa5c0c64` (tree `33c29a934528aec4545ac2d64ae46ef8bc263fd4`), 2026-12-12 UTC

Each item ran once with the AC8 command (see its run record). No other live call happened: no rerun, no recovery call, no alternate scenario. Only `edge.adobedc.net/ee/` and loopback were contacted; no request was blocked.

| # | Item | Outcome | Non-sensitive note |
|---|---|---|---|
| 1 | H2 | pass | All five calls rejected with a plain `Error` (unknown-field or expected-object text); no `DataCloneError` was observed, because the SDK validates before cloning. |
| 2 | S4 cold notification | **fail** | The page-visible result had 2 propositions (scope `__view__`) and 2 decisions, all `renderAttempted:false`. Cause: the runner's equality test (JSON.stringify of propositions equals JSON.stringify of decisions) cannot be satisfied, because the adapter strips renderAttempted from decisions; the AC14 condition (decisions match propositions by ID, per slice-49) was not observed because no IDs were recorded, so this is a missing observation under AC3, not a product mismatch. Any future rerun needs a runner fix and a fresh review first. The item stays open; nothing from it is accepted as parity evidence. |
| 3 | 071-47 bridge text | pass | Real Alloy rejects `xdm:"abc"` and `data:5` with its own `Expected an object` text, which differs from the bridge text. Recorded, not pinned. |
| 4 | ADR-0070 TCF round trip | pass | Edge returned 200; verdict `in`; only the `kndctr_<org>_consent` entry was relayed; no identity write-back reached the chamber. The verdict-before-relay order is observed only as "relay after the Edge response with a verdict present" (the write is internal to the adapter). |
| 5 | `initializePersonalization` | pass | Pinned Alloy 2.31.1 rejects the option as an unknown field; the union-of-versions key may now be judged against this. |

Pinned bundle: every item logged a serve event with sha256 `7dd09409...32e8` and the pinned path.

Excluded and not run: A-11, A-13, DS-12.

The slice is done. The batch is not all-pass: four of five items passed, and item 2 stays open as fail under AC3 (a missing observation, not a product mismatch).

## Post-run checks

- `--verify-staged` over the evidence and ledger: PASS (gitleaks staged, env values, raw-capture identity values, ECID/IP patterns, TCF literal).
- AC17: `productSha256`, `guardSha256` and `fixturesSha256` recomputed with `computeBindings` all equal the committed `docs/delivery/offline-replay-evidence/evidence.json`. No product, guard or fixture file changed.
- `test/adobe-071-55-acceptance-map.test.js` passes. `test/adobe-071-56-acceptance-checker.test.js` has one failure ("the committed map and evidence pass"). Cause: `rel()` in `test/helpers/offline-evidence.js:39` strips only the current checkout's root, while the committed `vitest-report.json` holds absolute `.worktrees/ideal-giggle` paths, so the test fails in any other checkout. It fails identically at base `7b8e17b0` in a clean archive, so it is pre-existing. In this checkout the test clause is unmet because of that bug; the three hashes do match. Disclosed, not fixed here. AC17's test clause holds: the AC17 tests pass 26/26 when run from the checkout root the committed report was recorded at (a temporary detached worktree at `.worktrees/ideal-giggle` on `dbc6b975`, tree `fbbb49df`; record `c28-ac17-ideal-giggle-check.md`, sha256 `f572d551…`, held by the coordinator). Other checkouts fail only because of the pre-existing `rel()` bug, also present at `7b8e17b0`.
- AC18: no scan hit, so no re-redaction was needed.

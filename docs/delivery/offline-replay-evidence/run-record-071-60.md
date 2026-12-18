# 071-60 guarded offline run record

- Executed at commit `e68725e04193b2e30670e7b63cfaec93393f415e`, tree `169219aa22ccacb30808a4ae4a7f70050c18c3ee` (committed tree, no tracked changes at run time).
- Start 2026-12-12T23:06:25Z, end 2026-12-12T23:13:43Z (UTC, wall clock around the runner).
- Command (full): `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy, sha256 7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8> node rig/offline-replay-run.mjs`, which runs `npx vitest run <13 replay files> --config vitest.offline.config.js --reporter=json --outputFile=docs/delivery/offline-replay-evidence/vitest-report.json`. The bundle hash was verified before the run; nothing was downloaded.
- Totals: 157 passed, 103 failed, 42 skipped (the 071-57 run had 146 passed; the 11 new passes are the 071-60 tests; the 103 failures are the same synthetic and b5 tests as before). Runner exit 0; vitest exit code 1 is recorded in `evidence.json`, as the pre-existing failures cause.
- The 11 rows (SR-25.3, SR-27.1, SR-28.3, SR-30.1, SR-30.2, SR-30.3, SR-30.4, SR-30.7, SR-14.2, SR-14.3, SR-14.4): executed, passed, nonFixtureRequests 0, syntheticFulfils 0. The ledger for `test/adobe-071-60-row-replays.test.js` has no `<hook>` entry.
- No other guarded run occurred for 071-60. Before the run, the new test file was run directly through `vitest` under `AIRLOCK_OFFLINE=1` (no network) while it was written; those development runs wrote no evidence.
- The runner wipes the evidence directory; `run-record-071-57.md` was restored from git afterwards.

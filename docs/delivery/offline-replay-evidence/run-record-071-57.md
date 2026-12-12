# 071-57 guarded offline run record

- Head: `7e03f80d426677a37d0978979c991aa37a923d59`; tree: `25ec222501f1faaefdca3d17c40b19d280b39beb` (committed tree, no tracked changes at run time).
- Vitest report `startTime` 2026-12-12T14:58:26.628Z, last result end 2026-12-12T14:58:40.961Z; report and `evidence.json` files written 2026-12-12T15:05:55Z (file mtimes). The two clocks differ by about 7 minutes and were not reconciled.
- Command (full): `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy, sha256 7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8> node rig/offline-replay-run.mjs`, which runs `npx vitest run <12 replay files> --config vitest.offline.config.js --reporter=json --outputFile=docs/delivery/offline-replay-evidence/vitest-report.json`. `AIRLOCK_OFFLINE=1` is set by the runner's environment and by `vitest.offline.config.js:9`.
- Totals: 146 passed, 103 failed, 42 skipped (same as 071-56's run 2). Runner exit 0.
- SR-14.1 and SR-41.2: executed, passed, nonFixtureRequests 0, syntheticFulfils 0. Re-confirmed; count 2/304.
- No other guarded run occurred for 071-57. (The 071-56 runs are disclosed in slice 56 and were accepted by the owner.)
- Disclosures: (1) the runner writes `evidence.json.command` without `AIRLOCK_OFFLINE=1`; after the run that field was edited by hand to add it (the runner env did set it). The runner was not changed, because `rig/` is hashed and a change would have made `productSha256` stale. (2) The slice-57 frame was amended after the run, at coordinator C27's request, to add the run record, failure outcome and review ACs; the run output was not affected.

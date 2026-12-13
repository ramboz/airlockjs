# 071-64 guarded offline run record

- One guarded run, executed at commit `02bce2c4cf2ef094b811572c3dcde1007f3c355e` (the test commit; an ancestor of the evidence head), tree `8cd08ab191bec9e76a191fa89708d2b9fd6ee41e` (committed tree, no tracked changes at run time), 2026-12-13T04:38Z to 04:45Z (UTC).
- Command (full): `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy, sha256 7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8> node rig/offline-replay-run.mjs`, which runs `npx vitest run <16 replay files> --config vitest.offline.config.js --reporter=json --outputFile=docs/delivery/offline-replay-evidence/vitest-report.json`. The bundle hash was verified before the run; nothing was downloaded.
- Totals: 180 passed, 103 failed, 42 skipped. Baseline (071-62) was 177/103/42: the delta is exactly +3 passed, the three new 071-64 tests; the 103 failures and 42 skips are the same synthetic and b5 tests as before. Runner exit 0; vitest exit code 1 is recorded in `evidence.json`, as the pre-existing failures cause.
- The 3 tried rows (SR-14.2, S-01, SR-04.5): executed, passed, nonFixtureRequests 0, syntheticFulfils 0.
- Development runs (not evidence, no network, `AIRLOCK_OFFLINE=1`): two runs of the new test file; the first failed on a wrong assertion in my own test (the recording has no `onBeforeLinkClickSend`), which I removed before the test commit. These wrote no evidence.
- The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.

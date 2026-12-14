# 071-71 guarded offline run record

- Guarded run executed at commit `36e182bcb183c411c5988e2ff8604aedd222085b`, tree `746cf13126bf15cc207c9a1bd8ad3849fed21d05` (committed tree, no tracked changes at run time), 2026-12-14. One guarded run; it is the evidence of record.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 223 passed, 103 failed, 42 skipped. Baseline (071-66) was 216/103/42: the delta is exactly +7 passed, the 7 tests of the 071-71 file; the 103 failures and 42 skips are the same synthetic and b5 tests as before. Runner exit 0; vitest exit 1 is recorded in `evidence.json`, caused by the pre-existing failures.
- The 7 tests: the guard-binding test, 4 accepted candidates (SR-04.2, SR-04.3, SR-12.3, SR-30.8) and 2 pins of open rows (SR-04.4, S-04.3). Every 071-71 entry in the per-test ledger shows `syntheticFulfils` 0, no violations and `nonFixtureRequests` 0.
- Sink: `sink-ledger-071-71.json` (sha256 `6da188d24685a9dc317ec1867401e267fb3bca8cde3700833c4e1b73736ceaec`): sinkBoundAddress `127.0.0.1`, sinkReceived 11, relayed 11, served 11, refused 0. Both the `stock` and the `chamber` request of each row are in the ledger, labelled by arm and tagged with the row; the S-04.3 pin has one request because the chamber sent none, which is the divergence. Chromium launched with `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`. Outbound 0; unmatched 0.
- `test/helpers/airlock-sink.js` is in `GUARD_FILES`, so this run's `guardSha256` covers the sink.
- No new recording was made; the served bodies are the recorded bodies of `s1-base` and `s6-in`.
- The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards. Direct runs of the test file under the offline config during development are not evidence.

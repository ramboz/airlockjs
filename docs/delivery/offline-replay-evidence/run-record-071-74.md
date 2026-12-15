# 071-74 guarded offline run record

- Guarded run executed at commit `26bfeb953662872c157899ebd6d484dfceca756d`, tree `c79ae88425d37969d964061ccae44a3b9b35f49b` (the rebased interim stamp commit, 26bfeb95, superseded by the final stamp that comes later; committed tree, no tracked changes at run time), 2026-12-14, after the rebase onto vendor-adobe `bb61307a` (071-81 published); the 071-74 code is unchanged. One guarded run; it is the evidence of record, and it matches `evidence.json` and `vitest-report.json`. The commit after it changes docs and evidence only, no code.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 249 passed, 103 failed, 42 skipped. Baseline (071-73, and unchanged by 071-81) was 246/103/42: the delta is exactly +3 passed, the 3 tests of the 071-74 file; the 103 failures and 42 skips are the same synthetic and b5 tests as before.
- The 3 tests: the guard-binding test, the S-04.1 acceptance test and the S-14 pin (open, no-evidence). The S-04.1 entry in the per-test ledger shows `syntheticFulfils` 0, no violations and `nonFixtureRequests` 0.
- Sink: `sink-ledger-071-74.json` (sha256 `b2f42ce8206fbbe062c165d472404ae28bf84ddc434e1413798962657d1d80b9`): received 2, relayed 2, served 2, refused 0 (one interact per arm, from fixture `s1-base`; the identity-present control sends no request). Outbound 0; unmatched 0.
- `test/helpers/airlock-sink.js` is in `GUARD_FILES`, so this run's `guardSha256` covers the sink.
- No new recording was made.
- Oracle: `bash oracle.sh` printed `oracle: composite=1.0000 threshold=1.0` on the code tree `c79ae88425d37969d964061ccae44a3b9b35f49b` at commit `26bfeb953662872c157899ebd6d484dfceca756d` plus this evidence (docs and evidence only).
- The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.

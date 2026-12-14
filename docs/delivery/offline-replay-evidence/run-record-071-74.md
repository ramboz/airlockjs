# 071-74 guarded offline run record

- Guarded run executed at commit `c0d2284b687e59cebe91f24fce8635543abe424c`, tree `6a56cc3e77f94b4114e8a0c07e18169a19461229` (committed tree, no tracked changes at run time), 2026-12-14. One guarded run; it is the evidence of record. The commit after it changes docs and evidence only, no code.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 249 passed, 103 failed, 42 skipped. Baseline (071-73) was 246/103/42: the delta is exactly +3 passed, the 3 tests of the 071-74 file; the 103 failures and 42 skips are the same synthetic and b5 tests as before.
- The 3 tests: the guard-binding test, the S-04.1 acceptance test and the S-14 pin (open, no-evidence). The S-04.1 entry in the per-test ledger shows `syntheticFulfils` 0, no violations and `nonFixtureRequests` 0.
- Sink: `sink-ledger-071-74.json` (sha256 `b2f42ce8206fbbe062c165d472404ae28bf84ddc434e1413798962657d1d80b9`): received 2, relayed 2, served 2, refused 0 (one interact per arm, from fixture `s1-base`; the identity-present control sends no request). Outbound 0; unmatched 0.
- `test/helpers/airlock-sink.js` is in `GUARD_FILES`, so this run's `guardSha256` covers the sink.
- No new recording was made.
- Oracle: `bash oracle.sh` printed `oracle: composite=1.0000 threshold=1.0` on the code tree `6a56cc3e77f94b4114e8a0c07e18169a19461229` at commit `c0d2284b687e59cebe91f24fce8635543abe424c` plus this evidence (docs and evidence only).
- The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.

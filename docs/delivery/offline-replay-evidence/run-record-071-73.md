# 071-73 guarded offline run record

- Guarded run executed at commit `b1958aced028bbb7020c728bd6719abfa4e43cf9`, tree `0ade608f315c1e3279eef237ab994a0dba603623` (committed tree, no tracked changes at run time), 2026-12-14. One guarded run; it is the evidence of record.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 246 passed, 103 failed, 42 skipped. Baseline (071-72) was 235/103/42: the delta is exactly +11 passed, the 11 tests of the 071-73 file; the 103 failures and 42 skips are the same synthetic and b5 tests as before.
- The 11 tests: the guard-binding test and 10 pins of open rows (E-12, SR-41.7, SR-25.7, E-17.1, E-17.2, SR-03.4, SR-03.3, S-13, SR-41.5, E-19.4). No row is accepted. Every 071-73 entry in the per-test ledger shows `syntheticFulfils` 0, no violations and `nonFixtureRequests` 0.
- Sink: `sink-ledger-071-73.json` (sha256 `c2441faf26bad9ba30ce891667a8b89758da723ee48bf3771a67fb0ba49defd7`): sinkReceived 13, relayed 13, served 9, recorded-failure 4 (the recorded blocked interact requests of s8-blocked, served as an abort), refused 0. Both arms' requests are in the ledger, labelled by arm and tagged with the row. Outbound 0; unmatched 0.
- `test/helpers/airlock-sink.js` is in `GUARD_FILES`, so this run's `guardSha256` covers the sink.
- No new recording was made; the served bodies are the recorded bodies of `s6-in`, `s6-out` and `s8-non200` and the recorded failures of `s8-blocked`.
- The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.
- Oracle: `bash oracle.sh` composite 1.0000 (threshold 1.0) on that same code tree `0ade608f315c1e3279eef237ab994a0dba603623` (commit `b1958aced028bbb7020c728bd6719abfa4e43cf9`) with this regenerated evidence in the working tree; `eslint .` clean. The commit that carries this record changes only the evidence directory and slice text, no code.

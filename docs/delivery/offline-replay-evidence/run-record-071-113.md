# 071-113 guarded offline run record

- Guarded run executed at commit `8043c7fda6fa54590c9f9076f0d8131b0b56471f` (on vendor-adobe, 071-114 published, `e79c0ffa`), tree `31b4e90fbf00dfd15dded25eb92721c619b48307` (committed tree, no tracked changes at run time), with `AIRLOCK_MARTECH_DIR` unset and the gitignored rig/out/b5 martech cache absent, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 390 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103, `e79c0ffa`) by test id; the passed set differs only by the 4 new 071-113 tests (386 to 390).
- Why rerun: 071-113 added a replay test to the registered list (the hashed rig runner), so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture, no new recording. On each arm load 1 is answered by the ADR-0073 sink from the recorded s1-base interact body (`sink-ledger-071-113.json`: received 2, relayed 2, served 2, refused 0) and load 2 is a held request that is never answered. The 071-113 entries have nonFixtureRequests 0 and syntheticFulfils 0.
- The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards, so the evidence directory shows only additions and modifications and the old records are blob-identical.
- Tested at commit `8043c7fda6fa54590c9f9076f0d8131b0b56471f`. Later changes are this record and the regenerated evidence only; the 071-56 checker count pins and the count docs are already in the tested commit.

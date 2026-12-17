# 071-118 guarded offline run record

- Guarded run executed at commit `2964a61ec02ff61d521c1fd4baf92b91c15649d3` (on vendor-adobe `226fb2d54daec743856adac94ff787ed2d396dec`), tree `e44069b59c22dcb07017136074e971be52f7fe1c` (committed tree, no tracked changes at run time), with `AIRLOCK_MARTECH_DIR` unset and the martech cache (`rig/out/b5`) absent, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 378 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs only by the 1 new 071-118 test and the 071-104 S-09 pin's title (same test, passed both times, now asserting parity) (377 to 378).
- Why rerun: 071-118 added a replay test to the registered list (the hashed rig runner) and changed `adapters/eds/link-click.js` (owner decision OD-8), so the evidence hashes changed. `test/helpers/offline-guard.js` is untouched (blob `cead6249…`).
- Outbound 0; no network, no downloads, no live capture, no new recording (the stock arm is `local-recording-071-104.json`). The 071-118 entry has nonFixtureRequests 0 and syntheticFulfils 0. The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.
- Tested at commit `2964a61ec02ff61d521c1fd4baf92b91c15649d3`; this record, the regenerated evidence and the docs commits are the only later changes.

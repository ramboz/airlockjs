# 071-100 guarded offline run record

- Guarded run executed at commit `c0d1fdf8c9977f6d19f9bffdb50c123ceb170c28` (on vendor-adobe `46cbac7e209a5e1e7b8ef06b9309a9bb84b132e7`), tree `935fd3d19aa685976cb31b1f8b965bb772252f41` (committed tree, no tracked changes at run time), with the gitignored rig/out/b5 martech cache absent, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 327 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs only by the 2 new 071-100 tests.
- Why rerun: 071-100 added a replay test to the registered list (the hashed rig runner) and a new local recording, so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture. SR-25.1 serves no response: the custom-edgeDomain interact is held and recorded as a request only, on stock and on the chamber arm, so no sink ledger is needed. The runner wipes the evidence directory; the earlier `run-record-*.md` files and sink ledgers were restored from git afterwards.
- Tested at commit `c0d1fdf8c9977f6d19f9bffdb50c123ceb170c28`; this record and the regenerated evidence are the only later changes.

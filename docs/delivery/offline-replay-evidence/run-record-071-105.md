# 071-105 guarded offline run record

- Guarded run executed at commit `880ea72e135014d440ec7c4c283e1a35b1025499` (on vendor-adobe `ef5a2408146aa15da328775c9c0cb26d1fb24b12`), tree `4f47cb56b582d960c156de199ed0ed3e2ea8a708` (committed tree, no tracked changes at run time), with `AIRLOCK_MARTECH_DIR` unset and the gitignored rig/out/b5 martech cache absent, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 377 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs only by the 5 new 071-105 tests (372 to 377).
- Why rerun: 071-105 added a replay test to the registered list (the hashed rig runner) and a new local recording, so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture. The interact requests are held and recorded as requests only (owner decision OD-3 = (b) / OD-4 = (a), sha256 e11d2cdb…), on stock and on the chamber arm; the SR-06 `applyResponse` makes no request. The 071-105 entries have nonFixtureRequests 0 and syntheticFulfils 0. The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.
- Tested at commit `880ea72e135014d440ec7c4c283e1a35b1025499`; this record, the regenerated evidence and the docs commit are the only later changes.
- The recording's harness commit `f8cd97f6` is the pre-rebase sha; the 071-105 scenarios are unchanged since.

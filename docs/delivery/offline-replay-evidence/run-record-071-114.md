# 071-114 guarded offline run record

- Guarded run executed at commit `5b412220a9796b4d925fe776cd42a93f9c034314` (on vendor-adobe `f1a9ea2850791f334acfcc9611ecebe607600cd9`), tree `a065b267e5d79601464aef509ac584ab9a586a8e` (committed tree, no tracked changes at run time), with `AIRLOCK_MARTECH_DIR` unset and the gitignored rig/out/b5 martech cache absent, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 386 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs only by the 4 new 071-114 tests (base 382 passed, now 386).
- Why rerun: 071-114 added a replay test to the registered list (the hashed rig runner) and a rig hook helper, so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture. The recorded s1-base and s2-base interact requests are served by the local sink (6 served, 0 refused) from the committed fixtures. The 071-114 entries have nonFixtureRequests 0 and syntheticFulfils 0. The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.
- Tested at commit `5b412220a9796b4d925fe776cd42a93f9c034314`; this record, the regenerated evidence and the docs commit are the only later changes.

# 071-121 guarded offline run record

- Guarded run executed at commit `271fd24141a6f7cecbbd3b1b3993abbf3f8cf709`, tree `3973af13f749e83599aa881d693eb53b07ff0a50` (committed tree, no tracked changes at run time), rebased onto the published 071-120 tip b0962618, with `AIRLOCK_MARTECH_DIR` unset and no rig/out martech cache present, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 410 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id (base 407 passed); the three added passes are the 071-121 tests.
- Why rerun: 071-121 registered a new replay test in the hashed runner. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched (blob `cead6249`).
- Outbound 0; no network, no downloads, no live capture. Each new test entry shows 0 non-fixture requests and 0 synthetic fulfils; the sink ledger records 12 received, 12 relayed, 12 served, 0 refused. The runner wipes the evidence directory; earlier `run-record-*.md` files were restored from git afterwards.
- Test-side only: no Tier A change, no product change; the Adobe-path report is current.
- Discrimination: the test asserts per-arm arrival and serve order (`recv1, serve1, recv2, serve2`, first answer held 300 ms). A mutant of the pinned stock bundle that removes the queueing (`nowait`) fails it; the real bundle passes. A mutant that does not release the queued request fails both arms (reviewer run).
- Disclosed limit: only the response trigger is shown; the request-failure trigger is not.

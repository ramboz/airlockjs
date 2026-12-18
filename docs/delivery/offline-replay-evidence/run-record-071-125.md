# 071-125 guarded offline run record

- Guarded run executed at commit `ef1f2f9a38276619491275d6bad69749ee319220`, tree `8d4bc2978961c0c63bfc6f7247a80757ec773ed2` (committed tree, no tracked changes at run time), on top of the published 071-124 tip `7dedcaa7`.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, with `AIRLOCK_MARTECH_DIR` unset. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 419 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103); the only difference from base (418 passed) is the one new 071-125 test.
- `guardSha256` is unchanged (`c2cbc20a…`); no guard or helper change; the one Tier A change is the OD-C57-7 grant.
- Outbound 0; no network, no downloads, no live capture. The 071-125 sink ledger shows 4 received, 4 served, 0 refused, 0 recorded failures (stock and chamber, 2 requests each, host `edge.adobedc.net` only).
- S-04.4 is flipped (113/304) under OD-C57-7 (Tier A): the connector storage grant now lists `Adobe.1.0` beside `Adobe.2.0`, and both arms write {Adobe.2.0} then {Adobe.1.0, Adobe.2.0}. Review commit is PENDING-REVIEW-COMMIT in the map.
- The runner wipes the evidence directory; earlier `run-record-*.md` files were restored from git afterwards.

# 071-125 guarded offline run record

- Guarded run executed at commit `afda35a5589880215ae7653c6fd1f6b8a897da9e`, tree `80c3b22350db348164dca630d987e936052e7e16` (committed tree, no tracked changes at run time), on top of the published 071-124 tip `7dedcaa7`.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, with `AIRLOCK_MARTECH_DIR` unset. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 419 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103); the only difference from base (418 passed) is the one new 071-125 test.
- `guardSha256` is unchanged (`c2cbc20a…`); no Tier A or helper change.
- Outbound 0; no network, no downloads, no live capture. The 071-125 sink ledger shows 4 received, 4 served, 0 refused, 0 recorded failures (stock and chamber, 2 requests each, host `edge.adobedc.net` only).
- S-04.4 is NOT flipped: the stock arm passes the whole clause, but the chamber's storage seal drops the `Adobe.1.0` consent-hash key (the connector storage grant lists only `Adobe.2.0`), so the count stays 112/304. The test pins that gap.
- The runner wipes the evidence directory; earlier `run-record-*.md` files were restored from git afterwards.

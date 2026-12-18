# 072-02 guarded offline run record

- Guarded run executed at commit `1236eb0a6017c91993d1482a1bb738362a7a3d1c`, tree `e8d0a409cabbc59bfefa0d3dc83b46a995a5c7b7` (committed tree, no tracked changes at run time), with `AIRLOCK_MARTECH_DIR` unset.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Why rerun: `adapters/eds/martech.js` changed (reservedPlacements pass-through), so the product hash moved.
- Totals: 418 passed, 103 failed, 44 skipped. The failure set is identical to the base's (071-123) by test id.
- Outbound 0; no network, no downloads, no live capture. Test-side evidence only; no replay test was added.
- Tested at commit `1236eb0a`; this record and the regenerated evidence are the only later changes. The runner wipes the evidence directory; earlier files were restored from git afterwards.

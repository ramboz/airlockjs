# 071-110 guarded offline run record

- Guarded run executed at commit `369d106e632e2d35f19e3eb26ede01e33b1eabef` (on origin/vendor-adobe `9089c979477d018846aebd9d600446d0d47d2c93`), tree `28c7132fd35ed8d26eb90b9d4d8205b58ecbe27f` (committed tree, no tracked changes at run time), 2026-12-16.
- Environment: macOS, Playwright headless Chromium, `AIRLOCK_MARTECH_DIR` unset (`rig/out/b5` absent), no network.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 343 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs from the base only by the 7 new 071-110 ids (336 to 343).
- Why rerun: 071-110 added a replay test to the registered list (the hashed rig runner), so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched (blob `cead6249`).
- Outbound 0; no network, no downloads, no live capture. Both arms of every 071-110 scenario run against the ADR-0073 loopback sink on recorded `s1-base` bytes (12 received, 12 served, 0 refused; see `sink-ledger-071-110.json`). The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards, blob-identical.
- Tested at commit `369d106e632e2d35f19e3eb26ede01e33b1eabef`; this record and the regenerated evidence are the only later changes.

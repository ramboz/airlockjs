# 071-102 guarded offline run record

- Guarded run executed at commit `a0eea68d02da38724eb173abfe5a4e728c7e55a5` (on vendor-adobe base `b52fa23c8d01fc02f10e11f5b2a29b312f3f584f`), tree `57a07321aacb2346a750a753d2a1d00463cfe919` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 330 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by (file, test name) id; the base had 327 passed, so the passed set differs only by the 3 new 071-102 tests. `AIRLOCK_MARTECH_DIR` was unset.
- Why rerun: 071-102 registered a replay test in the hashed rig runner and changed the connector and adapter, so the evidence hashes changed. `guardSha256` is unchanged; `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture, no new recording. SR-30.6 runs both arms against the ADR-0073 loopback sink on the recorded `s1-referrer` fixture (10 received, 10 served, 0 refused; see `sink-ledger-071-102.json`). The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from the base commit unchanged.
- Tested at commit `a0eea68d02da38724eb173abfe5a4e728c7e55a5` (the last non-docs change, the retitled test and the checker count pins, is inside it); this record and the regenerated evidence are the only later changes.

# 071-102 guarded offline run record

- Guarded run executed at commit `2eb518f8e5c380ef7bab261b54ef1f6b9103e19c` (on vendor-adobe base `b85c6effa469dff38b60a91532f3210deb821e1f`), tree `199850d1be60e64173b5afc5d98e4edca1b206d3` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 363 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by (file, test name) id; the base had 360 passed, so the passed set differs only by the 3 new 071-102 tests. `AIRLOCK_MARTECH_DIR` was unset for the run.
- Why rerun: 071-102 registered a replay test in the hashed rig runner and changed the connector and adapter, so the evidence hashes changed. `guardSha256` is unchanged; `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture, no new recording. SR-30.6 runs both arms against the ADR-0073 loopback sink on the recorded `s1-referrer` fixture (10 received, 10 served, 0 refused; see `sink-ledger-071-102.json`). The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from the previous commit unchanged.
- Tested at commit `2eb518f8e5c380ef7bab261b54ef1f6b9103e19c` (the last non-docs change, the checker constants for the 97 accepted rows, is inside it); this record and the regenerated evidence are the only later changes.

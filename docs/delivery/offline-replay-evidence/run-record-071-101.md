# 071-101 guarded offline run record

- Guarded run executed at commit `2e3cf608d43f6d48c63c100bdb715ded51c7daf7` (on vendor-adobe base `62871967f81d84b717641bee23fde9ae6c5397e3`), tree `f1e9592f866ad1a96b1057675964b29cc9a10acb` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`. `AIRLOCK_MARTECH_DIR` was unset for the run.
- Totals: 368 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by (file, test name) id; the passed set differs only by the five new 071-101 tests.
- Why rerun: 071-101 registered a replay test in the hashed rig runner and changed the bridge, adapter and chamber worker, so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture, no new recording. Both arms run against the ADR-0073 loopback sink (10 received, 10 served, 0 refused; see `sink-ledger-071-101.json`). The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from the base unchanged, so the directory is add/modify only against the base.
- SR-04.4 is test-only: the product already satisfied it through the page bridge, so it has no RED. Only SR-12.4 has a product change.
- Tested at commit `2e3cf608d43f6d48c63c100bdb715ded51c7daf7` (the last non-docs change); this record, the regenerated evidence commit and the docs are the only later changes.

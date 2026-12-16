# 071-102 guarded offline run record

- Guarded run executed at commit `fb9c5a6ba059f35128d5eef37fc50200531811f9` (on vendor-adobe base `46cbac7e209a5e1e7b8ef06b9309a9bb84b132e7`), tree `c89fd5fdbf4e93814c77271ad525de253d3ed480` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 328 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs only by the 3 new 071-102 tests.
- Why rerun: 071-102 registered a replay test in the hashed rig runner and changed the connector and adapter, so the evidence hashes changed. `guardSha256` is unchanged; `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture, no new recording. SR-30.6 runs both arms against the ADR-0073 loopback sink on the recorded `s1-referrer` fixture (10 received, 10 served, 0 refused; see `sink-ledger-071-102.json`). The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from the base commit unchanged.
- Tested at commit `fb9c5a6ba059f35128d5eef37fc50200531811f9`; this record and the regenerated evidence are the only later changes.

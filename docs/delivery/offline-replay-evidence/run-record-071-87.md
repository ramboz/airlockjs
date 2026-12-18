# 071-87 guarded offline run record

- Guarded run executed at commit `ea63c4b983c088a3554e0b36e18044c4988bb749` (on origin/vendor-adobe `c60c26ad0eca1af8bbc87cef4aca01632c374c2c`), tree `82892602d7881b1eb8aa3c9e405194cec7e464c7` (committed tree, no tracked changes at run time), 2026-12-15.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 325 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs only by the new 071-87 tests.
- Why rerun: 071-87 added a replay test to the registered list (the hashed rig runner) and a new local recording, so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture. SR-35.3 runs both arms against the ADR-0073 loopback sink (2 received, 2 served, 0 refused; see `sink-ledger-071-87.json`). SR-25.2 serves no response: the custom-path interact is held and recorded as a request only, on stock and on the chamber arm. The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.
- Tested at commit `ea63c4b983c088a3554e0b36e18044c4988bb749`; this record and the regenerated evidence are the only later changes.

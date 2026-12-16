# 071-98 guarded offline run record

- Guarded run executed at commit `4ec11b534ddc68f10230cc456b9c6225564b6874`, tree `5ed9bd05f77bed8074ed98bc2bd4a11cdde69ecc` (committed tree, no tracked changes at run time), rebased onto e33387b6 (071-97).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 336 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs only by the five new 071-98 tests.
- Why rerun: 071-98 added a replay test to the registered list (the hashed rig runner), so the evidence hashes changed. `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture. SR-28.1 and SR-28.2 run both arms against the ADR-0073 loopback sink (12 received, 12 served, 0 refused; see `sink-ledger-071-98.json`). The runner wipes the evidence directory; the earlier `run-record-*.md` files and ledgers were restored from git afterwards.
- Environment: `AIRLOCK_MARTECH_DIR` was unset.
- Tested at commit `4ec11b534ddc68f10230cc456b9c6225564b6874`; this record and the regenerated evidence are the only later non-docs changes.

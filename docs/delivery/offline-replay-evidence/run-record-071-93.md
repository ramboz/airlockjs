# 071-93 guarded offline run record

- Guarded run executed at commit `c6f6c9bb2936bf57a834a4ef0ec232486453f07e` (on vendor-adobe `90f1dde73a1d1706bfc954b478ff86cfe8c0c167`), tree `746a51dcf1c914a8ee68efc6531cebfb62f4aa24` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 257 passed, 103 failed, 42 skipped (base 253 passed). The failure set is identical to the base's by test id; the passed set differs only by the 4 new 071-93 tests (SR-12.5, SR-12.6 pin, SR-27.2 pin, E-19.4) and the 071-73 E-19.4 pin, renamed to follow the 071-93 fixture.
- Why rerun: 071-93 added a replay test to the registered list (the hashed rig runner) and new fixtures.
- Outbound 0; no network, no downloads, no live capture. The fixtures are redacted and derived offline from the preserved 071-92 capture (source sha256 values in each fixture's `capture.derivation`). The runner wipes the evidence directory; the earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.
- Tested at commit `c6f6c9bb`; this record and the regenerated evidence are the only later changes.

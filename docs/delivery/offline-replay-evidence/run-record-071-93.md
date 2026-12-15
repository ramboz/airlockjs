# 071-93 guarded offline run record

- Guarded run executed at commit `8d18e35d68c015881b153450d703b7dc8c9a694f` (on vendor-adobe `0fec6efe2454c7de2bb4354ddeb5760f1dd50304`), tree `0c55e1c2e27a56845a81d48fe608b9c3d5234c0e` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 263 passed, 103 failed, 42 skipped (base 259 passed). The failure set is identical to the base's by test id; the passed set differs only by the 4 new 071-93 tests (SR-12.5, SR-12.6 pin, SR-27.2 pin, E-19.4) and the 071-73 E-19.4 pin, renamed to follow the 071-93 fixture.
- Why rerun: 071-93 added a replay test to the registered list (the hashed rig runner) and new fixtures.
- Outbound 0; no network, no downloads, no live capture. The fixtures are redacted and derived offline from the preserved 071-92 capture (source sha256 values in each fixture's `capture.derivation`). The runner wipes the evidence directory; the earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.
- Tested at commit `8d18e35d`; this record and the regenerated evidence are the only later changes.

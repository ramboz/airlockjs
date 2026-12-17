# 071-111 guarded offline run record

- Guarded run executed at commit `182e05b09a8ff8bbd59c3cd5280b21278829e9f8` (on vendor-adobe base `86f10e54a26d00e5634c3230564a7eb4538e9a4f`), tree `4913159dfe7e87528f1fe525a994816acdec0dcd` (committed tree, no tracked changes at run time), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`. `AIRLOCK_MARTECH_DIR` was unset for the run.
- Totals: 372 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by (file, test name) id; the passed set differs only by the four new 071-111 tests.
- Why rerun: 071-111 registered a replay test in the hashed rig runner and added a local recording, so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched. No product change.
- Outbound 0; no network, no downloads, no live capture. The throwing-filter click is held and recorded as a request count only (owner decisions OD-3 = (b) and OD-4 = (a)), on stock and on the chamber arm. The 071-111 ledger has 0 synthetic fulfils and no violations. The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from the base unchanged, so the directory is add/modify only against the base.
- E-35 stays open: the arms disagree on the failure channel (stock: unhandled page rejection; chamber: diagnostic). Pinned, not accepted.
- Tested at commit `182e05b09a8ff8bbd59c3cd5280b21278829e9f8` (the last non-docs change); this record, the regenerated evidence commit and the docs are the only later changes.

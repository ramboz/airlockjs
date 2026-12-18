# 071-95 guarded offline run record

- Guarded run executed at commit `ea00f12e`, tree `5bc9a03fec225d98c5efd85b959d96b2b45794e0` (committed tree, no tracked changes at run time), 2026-12-15, on `vendor-adobe` d227da12 (071-96 published).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`. `guardSha256` equals the base's.
- Totals: 282 passed, 103 failed, 44 skipped. The failure set is identical to the base's 103 by test id (0 extra, 0 missing).
- The `suspend(){}` mutant negative is skipped in this guarded run (a patched bundle is a synthetic fulfil); it runs and passes in the plain real-Chromium run.
- Outbound 0; no network. The runner wipes the evidence directory; earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards (blob-identical).
- Tested at commit `ea00f12e`; this record and the regenerated evidence are the only later changes.
- History: an earlier run at `ebb3d938` on the 071-83 base (tree `297308ce`) was superseded by this one after the 071-96 rebase.

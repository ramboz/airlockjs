# 071-109 guarded offline run record

- Guarded run executed at commit `70fb67a1aa4634bece8f6aa2d014fd0fceaf8e32`, tree `889e61d6d8b96e96a6a03603b48adf1c2b724fa6`, on base `b52fa23c8d01fc02f10e11f5b2a29b312f3f584f` (071-100, 79 of 304), 2026-12-16.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, `AIRLOCK_MARTECH_DIR` unset.
- Totals: 329 passed, 103 failed, 44 skipped. The failure set is identical to the base's 103 by test id; the added passes are the two 071-109 pins.
- No outbound traffic, downloads, live capture or new recording. Both 071-109 tests run both arms through the ADR-0073 loopback sink on the recorded `s8-blocked` answer (recorded-failure only, 0 refused; see `sink-ledger-071-109.json`). Both are pins; E-11 stays open and E-12 is not claimed. 071-109 accepts nothing; the count stays 79 of 304.
- Later changes: this record, the regenerated evidence files (committed directly after the run) and docs edits (CHANGELOG, slice spec). No test, rig or runtime file changed after the run.

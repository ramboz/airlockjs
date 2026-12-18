# 071-90 guarded offline run record

- Guarded run executed at commit `d864bd7cd87905e7fdeabbdb3d88f1e6a21f6401` (rebased onto vendor-adobe `6a65399d59bff8b5f9004bfc5900d84df4c2743d`), tree `334de1dfe627f8d8216d82780fb200919c9a6513` (committed tree, no tracked changes at run time), 2026-12-14.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 253 passed, 103 failed, 42 skipped (base 249 passed). The failure set is identical to the base's by test id; the passed set differs only by the new and renamed 071-90 tests (E-17.1, E-17.2, the control, the sink-binding test, S-12.4 in the 071-66 recorded-204 replay, and the 071-73 rows renamed to point at 071-90).
- Why rerun: 071-90 changed the hashed product files (E-17 `{}` resolve in the EDS adapter, S-12.4 beacon response drop in the wrapped SDK host).
- Outbound 0; no network, no downloads, no new recording. The runner wipes the evidence directory; the earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.
- Tested at commit `d864bd7c`; the review record and the done stamp are later commits that change only docs (not the hashed product or guard files).

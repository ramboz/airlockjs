# 071-83 guarded offline run record

- Guarded run executed on the committed tree `0286fd53d08f9bf7a708f8977e00a45b2b3c6fe5` (no tracked changes at run time), on `vendor-adobe` 522b2eef plus the 071-83 commits, 2026-12-17.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, with the gitignored `rig/out/b5` third-party assets absent (as in the earlier runs).
- Totals: 273 passed, 103 failed, 41 skipped. The failed set is identical to 522b2eef's by test id (103 and 103, none added, none removed). Passed rose by 10: the 10 new `test/adobe-071-83-chamber-hook.test.js` tests, each passed with 0 non-fixture requests and 0 synthetic fulfils. Skipped is unchanged (the b5 AC4g chamber-file case skips without `rig/out/b5`, as the case it replaced did).
- Why rerun: 071-83 added a test file and a rig option (`chamberConfigFile`). No product code changed. Rows E-15, E-16 and SR-21.1 to SR-21.4 are accepted on this evidence, review commit pending.
- Outbound 0; no network, no downloads. The runner wipes the evidence directory; earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.

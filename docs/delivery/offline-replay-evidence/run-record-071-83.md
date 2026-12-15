# 071-83 guarded offline run record

- Guarded run executed on the committed tree `f215beafef7cae1111733e6c71fe6363114e4b60` (no tracked changes at run time), on `vendor-adobe` 2eb81b7d plus the 071-83 commits, 2026-12-17.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, with the gitignored `rig/out/b5` third-party assets absent (as in the earlier runs).
- Totals: 277 passed, 103 failed, 43 skipped. The failed set is identical to 2eb81b7d's by test id (103 and 103, none added, none removed). Passed rose by 10 on the 3bbc2f26 base (and the totals include 071-94's own additions) (the Q6 initMartech pair is two further skips here): the 10 new `test/adobe-071-83-chamber-hook.test.js` tests, each passed with 0 non-fixture requests and 0 synthetic fulfils. Skipped rose by 2 (the two b5 Q6 initMartech cases, with the b5 AC4g chamber-file case, skip without `rig/out/b5`, as the case it replaced did).
- Why rerun: 071-83 added a test file and a rig option (`chamberConfigFile`). No product code changed. Rows E-15, E-16 and SR-21.1 to SR-21.4 are accepted on this evidence, review commit pending.
- Outbound 0; no network, no downloads. The runner wipes the evidence directory; earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.

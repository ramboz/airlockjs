# 071-96 guarded offline run record

- Guarded run executed on the committed tree `e43f492d3be06f74ea4270e1c78cecd83f2acbfe` (no tracked changes at run time), on `vendor-adobe` 11a02623 plus the 071-96 commits, 2026-12-15.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, with the gitignored `rig/out/b5` third-party assets absent (as in the earlier runs).
- Totals: 277 passed, 103 failed, 43 skipped. The failed set is identical to 11a02623's by test id (103 and 103, none added, none removed).
- Why rerun: 071-96 changed `rig/adobe-path-budget.mjs` and added `test/adobe-071-96-path-budget-hook.test.js` (gated on the pinned martech assets, so it does not run here); the rig now counts the stock hook calls per chamber sample and hashes rig/adapter-entry.js. No product code changed, and no row is accepted.
- Outbound 0; no network, no downloads. The runner wipes the evidence directory; earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.
- The Adobe-path record itself was measured separately on a clean tree with `node rig/adobe-path-budget.mjs` (offline, hash-verified pinned code, no live traffic).

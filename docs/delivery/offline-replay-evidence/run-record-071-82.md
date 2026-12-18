# 071-82 guarded offline run record

- Guarded run executed on the committed tree `fc8d7bce8b9ba5d0a3552e9fb399b2d2a1251c92` (no tracked changes at run time), rebased onto vendor-adobe `2eec65a9`, 2026-12-15.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, with the gitignored `rig/out/b5` third-party assets absent (as in the earlier runs, where the SYNTHETIC real-Chromium b5 cases skip).
- Totals: 263 passed, 103 failed, 41 skipped. The failed set is identical to the base's by test id. Skipped went from 42 to 41: 5 stock arms became 2 rejection pins, and the two recorded-S10 library-arm tests restored for rows R-11/R-23 skip without `rig/out/b5`. The 064-21 rejection check was skipped in this run (no `rig/out/b5`) and passes when those files are present.
- Differences in the passed and skipped sets are only the 071-82 test changes: three hermetic tests replaced by their hard-error forms (page callbacks, a configure callback and the grouped link filter), and one skipped `shouldProcessEvent` case reworded.
- Why rerun: 071-82 changed hashed product files (adapters, the chamber worker, the rig entry). No acceptance row moves.
- Outbound 0; no network, no downloads. The runner wipes the evidence directory; earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.

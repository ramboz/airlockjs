# 071-82 guarded offline run record

- Guarded run executed on the committed tree `39605d18047769f294cee6d2dd3bcaa25eb9b1eb` (no tracked changes at run time), rebased onto vendor-adobe `0fec6efe`, 2026-12-14.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, with the gitignored `rig/out/b5` third-party assets absent (as in the earlier runs, where the SYNTHETIC real-Chromium b5 cases skip).
- Totals: 259 passed, 103 failed, 42 skipped; identical to the 071-86 record. The failure set is identical to the base's by test id.
- Differences in the passed and skipped sets are only the 071-82 test changes: three hermetic tests replaced by their hard-error forms (page callbacks, a configure callback and the grouped link filter), and one skipped `shouldProcessEvent` case reworded.
- Why rerun: 071-82 changed hashed product files (adapters, the chamber worker, the rig entry). No acceptance row moves.
- Outbound 0; no network, no downloads. The runner wipes the evidence directory; earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.

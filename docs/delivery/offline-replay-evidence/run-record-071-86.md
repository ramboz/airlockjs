# 071-86 guarded offline run record

- Guarded run executed at commit `bcab9390dd9225196093371b34f7a748e392153d` (on vendor-adobe `7a2f754285714c91d5a31e9495d10c77d9677961`), tree `e8bc06d4d50a309153ffa8144c53576dec76f0c1` (committed tree, no tracked changes at run time).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 258 passed, 103 failed, 42 skipped (base 253 passed). The failure set is identical to the base's by test id; the passed set differs only by the new 071-86 tests (E-18, E-19.3, merge, rejection and refusal tests).
- Why rerun: 071-86 changed the hashed product files (`adapters/eds/index.js`, `connectors/alloy/consent.js`, `connectors/alloy/alloy-chamber.worker.js`).
- Outbound 0; no network, no downloads. The E-18 and E-19.3 stock arm is served from the existing local recording through the ADR-0073 sink. The runner wipes the evidence directory; the earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.
- Tested at commit `bcab9390`; this record is a later docs-only commit.

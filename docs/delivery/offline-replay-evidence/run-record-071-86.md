# 071-86 guarded offline run record

- Guarded run executed at commit `30e7f20c85370c85f26c8f6dc1278afa16cdac4b` (on vendor-adobe `90f1dde73a1d1706bfc954b478ff86cfe8c0c167`), tree `835c8ed87f7d19953776d74d688e4550ee228d13` (committed tree, no tracked changes at run time).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 259 passed, 103 failed, 42 skipped (base 253 passed, 103 failed). The failure set is identical to the base's by test id; the passed set differs only by the new 071-86 tests (E-18, E-19.3, merge, rejection and refusal tests, including the refused out-without-consent boot).
- Why rerun: 071-86 changed the hashed product files after review (the refused out-without-consent boot) (`adapters/eds/index.js`, `connectors/alloy/consent.js`, `connectors/alloy/alloy-chamber.worker.js`).
- Outbound 0; no network, no downloads. The E-18 and E-19.3 stock arm is served from the existing local recording through the ADR-0073 sink. The runner wipes the evidence directory; the earlier `run-record-*.md` and `sink-ledger-*.json` files were restored from git afterwards.
- Tested at commit `30e7f20c`; this record is a later docs-only commit.

# 071-99 guarded offline run record

- Guarded run executed at commit `686afbda`, tree `2719ed9f2af5d98a9c4372c7e48de87cc17608e5` (committed tree, no tracked changes at run time), base `2bf989d4665422158eae0b0e004dfcb161a606eb` (the 071-104 head), 2026-12-16. That commit is docs-only on top of the last non-docs commit, the 071-99 checker binding (`7ecc9ff3`).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs` (`AIRLOCK_MARTECH_DIR` unset, as at the base).
- Totals: 355 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id; the passed set differs only by the 2 new 071-99 tests (353 to 355).
- `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture, no new recording. SR-41.6 and S-06 run both arms against the ADR-0073 loopback sink (4 received, 4 served, 0 refused; see `sink-ledger-071-99.json`). The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards. Evidence changes are additions and modifications only.
- There are no non-docs commits after the run. The 071-56 checker test and its helper (`7ecc9ff3`) are an ancestor of the run commit. The only later commits are the evidence commit and the docs commits.
- Tested at commit `686afbda`; this record and the regenerated evidence are the only later changes.

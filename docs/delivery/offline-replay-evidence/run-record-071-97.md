# 071-97 guarded offline run record

- Guarded run executed at commit `415cda81bf2057ec8db04ef2323a7dda8078d5cb`, tree `2df6ae987165b853df0126d0aca83f3754a3beb8` (committed tree, no tracked changes at run time).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 331 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id (rebased onto 8839eac8, 071-109); the passed set differs only by the two new 071-97 tests.
- Why rerun: 071-97 added a replay test to the registered list (the hashed rig runner), so the evidence hashes changed. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched.
- Outbound 0; no network, no downloads, no live capture. SR-35.1 and the SR-35.2 pin run both arms against the ADR-0073 loopback sink (10 received, 10 served, 0 refused; see `sink-ledger-071-97.json`). The runner wipes the evidence directory; the earlier `run-record-*.md` files were restored from git afterwards.
- Environment: `AIRLOCK_MARTECH_DIR` unset and the gitignored `rig/out/b5` martech cache absent, as in the base run.
- Tested at commit `415cda81bf2057ec8db04ef2323a7dda8078d5cb`; this record, the regenerated evidence and the docs commit are the only later changes. The docs commit adds the acceptance map, the review record and counts. No later non-docs change exists: the acceptance-checker bookkeeping files (`test/helpers/acceptance-map-check.js`, `test/adobe-071-56-acceptance-checker.test.js`) were committed before the run and are not part of the replay command.

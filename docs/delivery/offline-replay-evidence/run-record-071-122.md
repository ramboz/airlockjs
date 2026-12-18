# 071-122 guarded offline run record

- Guarded run executed at commit `d67053cc8b1b9a46bf965e36255b0f7a115a30dc`, tree `7fa0d4ef454206e1afb0318b1828067c11411bb6` (committed tree, no tracked changes at run time), rebased onto the published 071-121 tip `2e34927e`, with `AIRLOCK_MARTECH_DIR` unset, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 413 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id (base 410 passed); the three added passes are the 071-122 tests.
- `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched (blob `cead6249`).
- Outbound 0; no network, no downloads, no live capture. Each new test entry shows 0 violations and 0 synthetic fulfils; the sink served 4 requests (the E-39 identity/acquire pair), all recorded `s5-fresh` bytes, 0 refused (`sink-ledger-071-122.json`).
- Test config: both arms of the E-39 tests set `edgeDomain: "adobedc.demdex.net"` under owner decision OD-13 (`owner-decision-c55-batch5-approval.md`, sha256 `e620e6494dbafe31ab2340b7334a1aa64599a3e5a4fea8ffb54f54af5670deef`), so the one recorded identity/acquire answers. This is a test config, not a product change.
- Test-side only: no Tier A change, no product change, no new ceiling entry.
- Tested at commit `d67053cc8b1b9a46bf965e36255b0f7a115a30dc`; this record and the regenerated evidence are the only later changes. The runner wipes the evidence directory; earlier `run-record-*.md` files were restored from git afterwards.

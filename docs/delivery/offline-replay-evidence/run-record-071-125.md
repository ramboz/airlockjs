# 071-125 guarded offline run record

- Guarded run executed at commit `87cede083d68977bfdf656219b2fb93774ed18fe`, tree `79f342e618c78cd7c2307f098f86834edca3f2aa` (committed tree, no tracked changes at run time), rebased on vendor-adobe `3723b935` (spec 072 published first).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`, with `AIRLOCK_MARTECH_DIR` unset. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`.
- Totals: 436 passed, 138 failed, 1 skipped. The failure set is identical to the rebased base's (138); the only difference from base (435 passed) is the one new returning-visitor test.
- `guardSha256` is unchanged (`c2cbc20a…`); no guard or helper change. Tier A product changes only: the OD-C57-7 grant line and the OD-C57-8 boot seeding of the adapter's hash mirror (TCF stays ungranted).
- Outbound 0; no network, no downloads, no live capture. The 071-125 sink ledger shows 4 received, 4 served, 0 refused, 0 recorded failures (stock and chamber, 2 requests each, host `edge.adobedc.net` only).
- S-04.4 is flipped (113/304) under OD-C57-7 and OD-C57-8 (both Tier A): the grant lists `Adobe.1.0` beside `Adobe.2.0`, both arms write {Adobe.2.0} then {Adobe.1.0, Adobe.2.0}, and a returning visitor repeating the same Adobe 1.0 `setConsent` stays released. Review commit is PENDING-REVIEW-COMMIT in the map.
- The runner wipes the evidence directory; earlier `run-record-*.md` files were restored from git afterwards.

# 072-08 guarded offline run record

- One guarded run, after the 072-08 E2 changes to `adapters/eds/index.js` and `adapters/eds/prestart.snippet.js` changed `productSha256`, at commit `aff5e5c7891c2b72e30ebb5c8ed6f14940581c54`, tree `fbb90ba26601cbcadf5f61802ebcfe5db8bd5f98` (committed tree, no tracked changes at run time).
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned bundle read in place> node rig/offline-replay-run.mjs`. Bundle sha256 `7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8`, verified before the run; not copied or downloaded.
- UTC start 2026-12-19T03:31:33Z, end 2026-12-19T04:12:33Z (approximate, from the shell clock).
- Totals: 442 passed, 138 failed, 1 skipped (same as the previous run, 071-57 pattern / bug-013 B1). Runner output only; no hash was edited by hand.
- No other guarded run occurred. No network, no downloads, no live capture. No acceptance claim changes.
- Base check: `adobe-b3-commands` (stale-cookie hold) and `adobe-b5-martech` (AC7 declared placement) also fail on base 14a4d907 in the same environment (2 failed, 65 passed), so they are environmental, not a 072-08 regression.
- Disclosure (Opus review): `adobe-071-121-identity-cookie-not-found.test.js` changed from passed to failed at file level versus the previous run. All 3 of its tests still pass and the failure has an empty message, so it is a hook/teardown failure. Per-test statuses are otherwise unchanged (0 changes across 581 tests); suites failed 44 → 46. Not investigated further in this slice; the file is not an accepted-row dependency (the checker passes).
- The evidence head `aff5e5c7` is pre-rebase; the evidence bindings recompute equal at the rebased HEAD.
- 14a4d907 (the base used for the b3/b5 comparison) is on the 072-07-perf-comparison branch; this branch's merge-base with it is bc1667d5.

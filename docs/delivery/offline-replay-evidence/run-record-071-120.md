# 071-120 guarded offline run record

- Guarded run executed at commit `15bbc822003c59e0a194c084a0d79beb29ae7314`, tree `61b9a716f303fe2ee000aaff181b847601f94537` (committed tree, no tracked changes at run time), with `AIRLOCK_MARTECH_DIR` unset and the gitignored rig/out martech cache absent, as in the base run.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy> node rig/offline-replay-run.mjs`.
- Totals: 407 passed, 103 failed, 44 skipped. The failure set is identical to the base's (103) by test id.
- Why rerun: 071-120 registered a new replay test in the hashed runner. `guardSha256` is unchanged (`d52f060c…`); `test/helpers/offline-guard.js` is untouched (blob `cead6249`). No product code changed.
- Outbound 0; no network, no downloads, no live capture. The 071-120 sink ledger records received 4, relayed 4, served 4, refused 0 (all from committed fixtures s2-base and s1-base); the new test has 0 violations and 0 synthetic fulfils. The runner wipes the evidence directory; earlier `run-record-*.md` files were restored from git afterwards.
- An earlier run with `AIRLOCK_MARTECH_DIR` pointing at a built martech cache produced 138 failures (extra synthetic fulfils in b5-martech and 069-02) and was discarded; the rerun without it matches the base set.
- Tested at commit `15bbc822`, which carries the map flip, checker pins, every count site and the draft review in one commit before this run; this record and the regenerated evidence are the only later changes.

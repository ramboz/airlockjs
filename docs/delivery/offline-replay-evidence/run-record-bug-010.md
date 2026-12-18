# Bug 010 guarded offline rerun record

- Why: the fix to `core/wrapped-sdk-host.js` and `adapters/eds/index.js` (bug 010, S-01, owner decision A) changes the evidence product hash, so the offline evidence was re-run and restamped. No accepted row changed; the count stays 26 of 304 and S-01 stays open.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy, sha256 7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8, verified> node rig/offline-replay-run.mjs`, run at the committed fix tree, no network.
- Totals: 177 passed, 103 failed, 42 skipped, identical to the 071-62 run, at commit 6c981c87 (the evidence head, an ancestor of the branch tip). The bug 010 test lives in its own file and is not an evidence-bound row.
- The runner wipes the evidence directory; the earlier run records were restored from git afterwards.

# Bug 009 guarded offline rerun record

- Why: the fix to `adapters/eds/{index,alloy-bridge,martech,before-event-send}.js` (bug 009, SR-14.2) and `rig/adobe-b1-replay.mjs` (`bootExpr`) changes the evidence product and guard hashes, so the offline evidence was re-run and restamped. No accepted row changed; the count stays 26 of 304 and SR-14.2 stays open.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy, sha256 7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8, verified> node rig/offline-replay-run.mjs`, run at the committed fix tree, no network.
- Totals: 177 passed, 103 failed, 42 skipped, identical to the 071-62 run; rerun after the review v1 and v2 changes, at commit 37d90321 (the evidence head, an ancestor of the branch tip) (the 103 failures are the same synthetic and b5 tests). The new bug 009 test lives in its own file and is not an evidence-bound row.
- The runner wipes the evidence directory; the earlier run records were restored from git afterwards.

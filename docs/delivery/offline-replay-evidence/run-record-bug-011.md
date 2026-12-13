# Bug 011 guarded offline rerun record

- Why: the fix to `adapters/eds/index.js`, `adapters/eds/alloy-bridge.js` and `connectors/alloy/connector.js` (bug 011, SR-04.5, owner decision B, ADR-0071) changes the evidence product hash, so the offline evidence was re-run and restamped. No accepted row changed; the count stays 26 of 304 and SR-04.5 stays open.
- Command: `AIRLOCK_REAL_CHROMIUM=1 AIRLOCK_OFFLINE=1 AIRLOCK_ALLOY_BUNDLE=<pinned copy, sha256 7dd09409bb07d47b1b2289eec4ca15d67084a85a3d832bef6c73180889da32e8, verified> node rig/offline-replay-run.mjs`, run at commit c1f06b66 (an ancestor of the branch tip), no network.
- Runs: two. The first (at the rebased fix tree) gave 175 passed, 105 failed, 42 skipped: two `adobe-b5-martech` bridge tests asserted the old bridge-level drop ("reports the dropped edgeConfigOverrides…", "diagnoses a callback it cannot carry and per-event config overrides…"). They were flipped to the ADR-0071 split (the bridge hands the overrides to the handle; the host policy decides) and the first run's evidence was discarded. The second run is the committed evidence.
- Totals: 177 passed, 103 failed, 42 skipped, identical to the bug 010 run. The bug 011 tests live in their own file and are not evidence-bound rows.
- The runner wipes the evidence directory; the earlier run records were restored from git afterwards.
